import { installNativeJournalMock } from "./helpers/native-journal.mjs";
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,channel:process.env.REELCIPE_TEST_BROWSER || 'chrome'});
const origin = process.env.REELCIPE_TEST_ORIGIN || 'http://127.0.0.1:5174';
const output = process.env.REELCIPE_TEST_OUTPUT || 'test-results';
const examples = JSON.parse(await readFile(new URL('./fixtures/tiktok-examples.json', import.meta.url), 'utf8'));
const postScript = await readFile(new URL('../android/app/src/main/assets/recipe-post.js', import.meta.url),'utf8');
await mkdir(output, {recursive:true});
let page;
try {
  const context = await browser.newContext({viewport:{width:412,height:915},acceptDownloads:true});
  page = await context.newPage(); const errors=[]; const external=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(!request.url().startsWith(origin))external.push(request.url());});
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({state:'hidden'});
  assert.equal(await page.getByText('Sign in with ChatGPT').count(),0);
  // Wait for the bundled photo to decode instead of racing its first load on a cold run.
  await page.waitForFunction(()=>{const image=document.querySelector('.sample-photo');return !!image&&image.complete&&image.naturalWidth>0;},null,{timeout:15000});
  assert.equal(await page.locator('.sample-photo').evaluate(image=>image.naturalWidth>0),true);
  await page.screenshot({path:join(output,'android-mobile.png'),fullPage:true,animations:'disabled'});
  const importChecks = await page.evaluate(async () => {
    const { draftFromHtml, draftFromVideoText, draftFromImageText, sharedInput } = await import('/src/lib/import-recipe.ts');
    const { parseBackup } = await import('/src/lib/local-store.ts');
    const source = 'https://www.facebook.com/reel/1391181503208596';
    const explicit = draftFromHtml(`<script type="application/ld+json">{"@type":"Recipe","name":"Egg","recipeIngredient":["1 egg"],"recipeInstructions":[{"text":"Cook the egg."}]}</script><script>window.untrustedScriptRan = true</script><img src="https://evil.test/photo.jpg">`, 'https://www.allrecipes.com/recipe/123/chili/');
    const empty = draftFromHtml('<meta property="og:description" content="Write EAT to get the recipe!">', source);
    const escaped = draftFromHtml('<meta property="og:title" content="Egg &amp; toast"><meta property="og:description" content="Ingredients&#10;1 egg&#10;Instructions&#10;Cook the egg.">', source);
    const video = draftFromVideoText('Egg\nIngredients\n1 egg\nInstructions\nCook the egg.', source);
    const videoEnhanced = draftFromVideoText('', '', [], { videoFrames: [
      { startMs: 1000, text: 'ed Bread with Nutella' },
      { startMs: 2000, text: 'ked Bread with Nutella' },
      { startMs: 3000, text: 'Please watch my other video, baked break with Nutella, on how to make the dough' },
      { startMs: 5000, text: 'Ingredients\n20 Salt\n306 butter', enhanced: 'Ingredients\n2g salt\n30g butter' },
      { startMs: 9000, text: 'Instructions\nBake for 20 minutes.', enhanced: 7 },
    ] });
    const photoSource = 'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439';
    const photo = draftFromImageText('Chicken casserole\nIngredients\n3 cups cooked chicken\n1 cup sour cream\nInstructions\nMix the filling.\nBake at 350 degrees for 20-25 minutes.', photoSource);
    const slideshow = draftFromHtml('<title>Fall casserole dishes</title>', photoSource);
    const slideshowCaption = draftFromHtml('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:{id:'7688501992087473439',desc:'Some yummy casserole dishes for fall.',author:{uniqueId:'cozy_coup'}}}}}}) + '</script>', photoSource);
    const tiktok = draftFromHtml('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:{id:'7690383268289481997',desc:'Egg\nIngredients: 1 egg\nInstructions: Cook the egg.',author:{uniqueId:'ashleymarkletreats'}}}}}}) + '</script>', 'https://www.tiktok.com/@ashleymarkletreats/video/7690383268289481997');
    const saved = {...explicit, id:'11111111-1111-4111-8111-111111111111',createdAt:1,updatedAt:2,image:'https://evil.test/photo.jpg'};
    const valid = {format:'reelcipe-backup',version:1,recipes:[saved]};
    const clean = parseBackup(JSON.stringify(valid));
    let failures = 0;
    for (const bad of [{...valid,version:2},{...valid,recipes:[saved,saved]},{...valid,recipes:[saved,{...saved,id:'22222222-2222-4222-8222-222222222222',ingredients:[]}]},{...valid,recipes:[{...saved,sourceUrl:'javascript:alert(1)'}]},{...valid,recipes:[{...saved,id:'not-a-uuid'}]}]) {
      try { parseBackup(JSON.stringify(bad)); } catch { failures++; }
    }
    let rejectedShare = false; try { sharedInput('https://localhost/recipe'); } catch { rejectedShare = true; }
    let privateShare = false; try { sharedInput('https://192.168.1.5/recipe'); } catch { privateShare = true; }
    return { explicit, empty, escaped, video, videoEnhanced, photo, slideshow, slideshowCaption, tiktok, clean, failures, rejectedShare, privateShare, webShare:sharedInput('https://www.allrecipes.com/recipe/123/chili/'), scriptRan:!!window.untrustedScriptRan, shared:sharedInput('Egg\nIngredients\n1 egg\n' + source), genericShare:sharedInput('Watch this TikTok! https://www.tiktok.com/t/ZTyxLe2d4/') };
  });
  assert.deepEqual(importChecks.explicit.ingredients,['1 egg']);
  assert.deepEqual(importChecks.explicit.steps,['Cook the egg.']);
  assert.deepEqual(importChecks.empty.ingredients,[]); assert.deepEqual(importChecks.empty.steps,[]);
  assert.deepEqual(importChecks.escaped.ingredients,['1 egg']);
  assert.match(importChecks.video.warnings.join(' '),/Speech and briefly shown details may be missing/);
  assert.equal(importChecks.videoEnhanced.title,'Baked Bread with Nutella');
  assert.deepEqual(importChecks.videoEnhanced.ingredients,['2g salt','30g butter']);
  assert.deepEqual(importChecks.videoEnhanced.steps,['Bake for 20 minutes.']);
  assert.equal(importChecks.photo.method,'on-device image text recognition');
  assert.deepEqual(importChecks.photo.ingredients,['3 cups cooked chicken','1 cup sour cream']);
  assert.match(importChecks.photo.warnings.join(' '),/Multi-column layouts and amounts may be misread/);
  assert.match(importChecks.slideshow.warnings.join(' '),/photo slideshow/);
  assert.match(importChecks.slideshowCaption.warnings.join(' '),/photo slideshow/);
  assert.deepEqual(importChecks.slideshow.ingredients,[]);
  assert.equal(importChecks.tiktok.creator,'ashleymarkletreats');
  assert.deepEqual(importChecks.tiktok.steps,['Cook the egg.']);
  assert.equal(importChecks.genericShare.caption,'');
  assert.equal(importChecks.clean[0].image,''); assert.equal(importChecks.failures,5);
  assert.equal(importChecks.rejectedShare,true); assert.equal(importChecks.privateShare,true); assert.equal(importChecks.scriptRan,false);
  assert.equal(importChecks.webShare.link,'https://www.allrecipes.com/recipe/123/chili/');
  assert.equal(importChecks.shared.link,'https://www.facebook.com/reel/1391181503208596');
  assert.match(importChecks.shared.caption,/1 egg/);
  const fixtureChecks = await page.evaluate(async examples => {
    const {draftFromHtml, draftFromPublicPostText, canReadPublicPost} = await import('/src/lib/import-recipe.ts');
    return examples.map(example => {
      const html = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:{id:new URL(example.canonical).pathname.split('/').pop(),desc:example.caption,author:{uniqueId:new URL(example.canonical).pathname.split('/')[1].slice(1)}}}}}}) + '</script>';
      const draft = example.kind === 'player-caption' ? draftFromPublicPostText(example.caption, example.canonical, 'caption') : draftFromHtml(html, example.canonical);
      return {draft, supported:canReadPublicPost(example.canonical), shortSupported:canReadPublicPost(example.url)};
    });
  }, examples);
  for (let i=0;i<examples.length;i++) {
    const {draft,supported,shortSupported}=fixtureChecks[i]; const example=examples[i];
    assert.equal(supported,true); assert.equal(shortSupported,false);
    assert.equal(draft.sourceUrl,example.canonical);
    assert.equal(draft.ingredients.length,example.ingredients);
    assert.equal(draft.steps.length,example.steps);
    if(example.title) assert.equal(draft.title,example.title);
    if(example.kind==='player-caption') assert.equal(draft.method,'public post caption');
    if(example.kind==='accidental-non-recipe') assert.equal(draft.sourceText,example.caption);
  }
  const scriptChecks = await context.newPage();
  await scriptChecks.setContent('<img alt="img" width="320" height="480" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII="><div><div class="desc">Ingredients: 1 egg Instructions: Cook for 2 minutes.</div><button aria-expanded="false">more</button></div><button id="unrelated">Like</button>');
  await scriptChecks.locator('img').evaluate(image => image.decode());
  await scriptChecks.evaluate(()=>{
    window.unrelatedClicked=false;
    document.querySelector('#unrelated').onclick=()=>{window.unrelatedClicked=true;};
    const button=document.querySelector('button[aria-expanded]');
    button.onclick=()=>{button.setAttribute('aria-expanded','true');button.textContent='less';document.querySelector('.desc').classList.add('desc-expanded');};
  });
  const snapshot = JSON.parse(await scriptChecks.evaluate(postScript.replace('__REELCIPE_MODE__','snapshot')));
  assert.equal(snapshot.caption,true); assert.ok(snapshot.image.area>0);
  assert.equal(await scriptChecks.evaluate(postScript.replace('__REELCIPE_MODE__','caption')),'');
  assert.equal(await scriptChecks.evaluate(postScript.replace('__REELCIPE_MODE__','caption')),'Ingredients: 1 egg Instructions: Cook for 2 minutes.');
  assert.equal(await scriptChecks.evaluate(()=>window.unrelatedClicked),false);
  await scriptChecks.close();
  const carouselChecks = await context.newPage();
  await carouselChecks.setContent('<div class="desc">A slideshow caption</div><button aria-label="Next image">next</button><button id="unrelated">Like</button>');
  await carouselChecks.evaluate(()=>{
    window.carouselIndex=0; window.unrelatedClicked=false;
    document.querySelector('#unrelated').onclick=()=>{window.unrelatedClicked=true;};
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=480;
    for(let index=0;index<6;index++) {
      const image=document.createElement('img');image.alt='img';image.src=canvas.toDataURL();
      image.style.cssText=`position:absolute;left:${index*100}vw;top:0;width:100vw;height:100vh;object-fit:contain`;
      document.body.appendChild(image);
    }
    document.querySelector('[aria-label="Next image"]').onclick=()=>{
      window.carouselIndex++;
      document.querySelectorAll('img').forEach((image,index)=>{image.style.left=`${(index-window.carouselIndex)*100}vw`;});
      if(window.carouselIndex===5)document.querySelector('[aria-label="Next image"]').remove();
    };
  });
  await carouselChecks.locator('img').evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
  for(let index=1;index<=6;index++) {
    const state=JSON.parse(await carouselChecks.evaluate(postScript.replace('__REELCIPE_MODE__','prepare')));
    assert.equal(state.count,6);assert.equal(state.image.index,index);assert.equal(state.image.ready,true);assert.equal(state.next,index<6);
    if(index<6)assert.equal(await carouselChecks.evaluate(postScript.replace('__REELCIPE_MODE__','next')),true);
  }
  assert.equal(await carouselChecks.evaluate(()=>window.unrelatedClicked),false);
  assert.equal(await carouselChecks.evaluate(postScript.replace('__REELCIPE_MODE__','caption')),'A slideshow caption');
  assert.equal(await carouselChecks.locator('#reelcipe-slide-cleanup').count(),0);
  await carouselChecks.close();
  await page.getByRole('button',{name:'Read recipe image',exact:true}).click();
  await page.getByRole('dialog').getByRole('heading',{name:'Read recipe image',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Choose images',exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Take photo',exact:true}).count(),0);
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.screenshot({path:join(output,'android-mobile-image-picker.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  if (process.env.REELCIPE_LIVE_TIKTOK === '1') {
    for (const example of examples) {
      const source = example.url;
      const response = await fetch(source,{signal:AbortSignal.timeout(20000)});
      assert.equal(response.ok,true);
      const html = await response.text(); assert.ok(html.length < 2000000);
      const draft = await page.evaluate(async ({html,url}) => (await import('/src/lib/import-recipe.ts')).draftFromHtml(html,url),{html,url:response.url});
      assert.equal(new URL(draft.sourceUrl).pathname,new URL(example.canonical).pathname);
      if (example.kind === 'caption' && example.title) {
        assert.equal(draft.title,example.title);
        assert.equal(draft.ingredients.length,12); assert.equal(draft.steps.length,14);
        assert.match(draft.ingredients.join(' '),/1\u00bd cups/);
      } else if (example.kind === 'caption') {
        assert.equal(draft.creator,'ashleymarkletreats');
        assert.match(draft.ingredients.join(' '),/3 burrito size flour tortillas/);
        assert.match(draft.steps.join(' '),/6-8 minutes/);
        assert.ok(draft.steps.length >= 4);
      } else if (example.kind === 'slide-image' || example.kind === 'player-caption') {
        assert.deepEqual(draft.ingredients,[]); assert.deepEqual(draft.steps,[]);
        assert.match(draft.warnings.join(' '),/photo slideshow/);
      } else {
        assert.deepEqual(draft.ingredients,[]); assert.deepEqual(draft.steps,[]);
      }
      console.log('Public TikTok page test:',draft.sourceUrl,'ingredients:',draft.ingredients.length,'steps:',draft.steps.length);
    }
  }
  await context.setOffline(true);
  await page.getByRole('button',{name:'Try this recipe',exact:true}).click();
  await page.getByRole('button',{name:'Create recipe draft',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/200 g spaghetti/);
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Lemon & garlic pasta',exact:true}).waitFor();
  await page.getByRole('button',{name:'Check 200 g spaghetti',exact:true}).click();
  assert.equal(await page.locator('.ingredient-list .checked').count(),1);
  await page.getByRole('button',{name:'Edit recipe',exact:true}).click();
  await page.getByLabel('Recipe name').fill('Offline lemon & garlic pasta');
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Offline lemon & garlic pasta',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await context.setOffline(false); await page.reload();
  await page.locator('.recipe-card').first().waitFor();
  await context.setOffline(true);
  await page.getByLabel('Search recipes').fill('no-match-123');
  await page.getByRole('heading',{name:'No recipes found'}).waitFor();
  await page.getByRole('button',{name:'Clear filters'}).click();
  const downloadPromise=page.waitForEvent('download');
  await page.getByRole('button',{name:'Back up cookbook',exact:true}).click();
  const download=await downloadPromise; const backup=await readFile(await download.path(),'utf8');
  assert.equal(JSON.parse(backup).recipes.length,1);
  await writeFile(join(output,'android-test-backup.json'),backup);
  await page.getByLabel('Restore backup file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{bad')});
  await page.getByText("That file isn't a valid Dishweaver or Reelcipe backup.",{exact:true}).waitFor();
  assert.equal(await page.locator('.recipe-card').count(),1);
  await page.locator('.recipe-card').first().click();
  await page.getByRole('button',{name:'Delete recipe',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Delete recipe',exact:true}).click();
  await page.getByText('Your next favorite starts here.',{exact:true}).waitFor();
  await page.getByLabel('Restore backup file').setInputFiles({name:'reelcipe-backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
  await page.locator('.recipe-card').first().waitFor();
  await page.getByLabel('Restore backup file').setInputFiles({name:'reelcipe-backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
  await page.getByText('0 recipes restored. Existing recipes were kept.',{exact:true}).waitFor();
  assert.equal(await page.locator('.recipe-card').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.mouse.move(0,0);
  await page.getByRole('alertdialog').waitFor({state:'hidden'});
  await page.locator('[data-sonner-toast]').last().waitFor({state:'hidden',timeout:20000});
  await page.locator('.recipe-card').first().click();
  await page.getByRole('dialog').getByRole('heading',{name:'Offline lemon & garlic pasta',exact:true}).waitFor();
  await page.locator('[data-sonner-toast]').last().waitFor({state:'hidden',timeout:20000});
  await page.screenshot({path:join(output,'android-mobile-recipe.png'),animations:'disabled'});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.getByRole('button',{name:'Edit recipe',exact:true}).click();
  await page.getByLabel('Recipe name').fill('Newer version kept');
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByRole('dialog').getByRole('heading',{name:'Newer version kept',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByLabel('Restore backup file').setInputFiles({name:'old-backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
  await page.getByText('0 recipes restored. Existing recipes were kept.',{exact:true}).waitFor();
  assert.equal(await page.locator('.recipe-card h3').textContent(),'Newer version kept');
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:join(output,'android-desktop.png'),fullPage:true,animations:'disabled'});
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  const nativeContext = await browser.newContext({viewport:{width:412,height:915}});
  await nativeContext.addInitScript(installNativeJournalMock);
  await nativeContext.addInitScript(() => {
    window.androidBridge = {};
    window.mockNativeCalls = [];
    window.mockRecipes = [];
    window.mockScanResult = {text:'Chicken casserole\nIngredients\n3 cups cooked chicken\n1 cup sour cream\nInstructions\nMix the filling.\nBake at 350 degrees for 20-25 minutes.'};
    window.mockScanFailure = '';
    window.mockPhotoResult = null;
    window.mockPhotoFailure = '';
    window.mockPostResult = {text:'',method:'caption',cancelled:true};
    window.mockPostFailure = '';
    window.mockAiStatus = {status:'downloadable',device:'Samsung Galaxy S26+ (test double)',model:'Gemini Nano'};
    window.mockSpeechStatus = {advanced:'unavailable',basic:'downloadable'};
    window.mockAiFailure = '';
    window.mockAiJson = JSON.stringify({title:'Egg toast',servings:'',time:'2 minutes',ingredients:['1 egg','1 slice bread'],steps:['Cook the egg for 2 minutes.','Put the egg on the bread.']});
    window.mockAiDownloadFailure = '';
    window.mockAiDeferProgress = false;
    window.mockHoldAiListener = false;
    window.mockListeners = {};
    window.mockFccStatus = {configured:false,connected:false};
    window.mockFccUploads = [];
    window.mockSyncToken = '';
    window.mockSyncTokenFailure = '';
    window.mockSource = {html:'<title>Fall casserole dishes</title>',finalUrl:'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439'};
    window.Capacitor = {
      PluginHeaders:[
        {name:'LocalCookbook',methods:['readSyncChanges','trackSyncChanges','acknowledgeSyncChanges','list','save','readSharedText','fetchSource','fetchCoverImage','scanImages','captureImage','scanVideo','remove','removeUnreadable','readPublicPost','readPostImages','qwenStatus','downloadQwen','cancelQwen','removeQwen','analyzeQwenRecipe','analyzeQwenSections','aiStatus','downloadAi','analyzeRecipe','cancelAi','speechStatus','downloadSpeech','fccStatus','fccConnect','fccSignOut','fccUpload','getSyncToken','setSyncToken','clearSyncToken','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
        {name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}
      ],
      nativeCallback:(plugin,method,options,callback)=>{
        if(options?.eventName)window.mockListeners[options.eventName]=callback;
        if(options?.eventName==='aiDownload' && window.mockHoldAiListener)return new Promise(resolve=>{window.mockResumeAiListener=()=>resolve('mock-listener');});
        return Promise.resolve('mock-listener');
      },
      nativePromise:async (plugin,method,options) => {
        window.mockNativeCalls.push({plugin,method,options});
        const journal = window.testJournalCall(method, options, window.mockRecipes);
        if (journal.handled) return journal.value;
        if (method === 'fccStatus') return window.mockFccStatus;
        if (method === 'fccConnect') {window.mockFccStatus={configured:true,connected:true,baseUrl:options.baseUrl,profileName:'Ada',householdName:'Test House',canEdit:true};return window.mockFccStatus;}
        if (method === 'fccSignOut') {window.mockFccStatus={configured:true,connected:false,baseUrl:window.mockFccStatus.baseUrl};return window.mockFccStatus;}
        if (method === 'fccUpload') {window.mockFccUploads.push(JSON.parse(options.recipe));return {ok:true,status:201,id:`fcc-${window.mockFccUploads.length}`};}
        if (method === 'getSyncToken') {if(window.mockSyncTokenFailure==='read')return {status:'error'};return window.mockSyncToken?{status:'ok',token:window.mockSyncToken}:{status:'missing'};}
        if (method === 'setSyncToken') {if(window.mockSyncTokenFailure==='write')throw new Error('Keystore unavailable');window.mockSyncToken=options.token;return {stored:true};}
        if (method === 'clearSyncToken') {window.mockSyncToken='';return {cleared:true};}
        if (method === 'qwenStatus') return window.mockQwenStatus || {status:'downloadable',model:'Qwen2.5',device:'test',phase:'idle',totalBytes:1117320736,downloadedBytes:0};
        if (method === 'aiStatus') {if(window.mockAiFailure)throw new Error(window.mockAiFailure);return window.mockAiStatus;}
        if (method === 'speechStatus') {const mode=options.mode===0?'advanced':'basic';return {mode,status:window.mockSpeechStatus[mode]};}
        if (method === 'downloadSpeech') {const mode=options.mode===0?'advanced':'basic';window.mockSpeechStatus[mode]='available';return {mode,status:'available'};}
        if (method === 'analyzeRecipe') {if(window.mockAiFailure)throw new Error(window.mockAiFailure);return {json:window.mockAiJson};}
        if (method === 'downloadAi') {
          if(window.mockAiDownloadFailure)throw new Error(window.mockAiDownloadFailure);
          if(!window.mockAiDeferProgress)window.mockListeners.aiDownload?.({totalBytes:1000000000,downloadedBytes:500000000,complete:false});
          return new Promise((resolve,reject)=>{window.mockPendingAi={resolve:()=>{window.mockAiStatus.status='available';resolve(window.mockAiStatus);},reject};});
        }
        if (method === 'cancelAi') {if(window.mockPendingAi){window.mockPendingAi.reject(new Error('Phone AI was interrupted. Keep Dishweaver open and try again.'));window.mockPendingAi=null;}return {};}
        if (method === 'list') return {recipes:window.mockRecipes};
        if (method === 'save') {const at=window.mockRecipes.findIndex(recipe=>recipe.id===options.recipe.id);if(at>=0)window.mockRecipes[at]=options.recipe;else window.mockRecipes.push(options.recipe);return {recipe:options.recipe};}
        if (method === 'remove') {window.mockRecipes = window.mockRecipes.filter(recipe => recipe.id !== options.id);return {};}
        if (method === 'removeUnreadable') {const ids = options.ids || [];window.mockRecipes = window.mockRecipes.filter(recipe => !ids.includes(recipe.id));return {count:ids.length};}
        if (method === 'readSharedText') return {text:window.mockInitialShare?.url || ''};
        if (method === 'fetchSource' && window.mockInitialShare) return {html:'<title>TikTok - Make Your Day</title>',finalUrl:window.mockInitialShare.canonical};
        if (method === 'readPublicPost' && window.mockInitialShare) return {text:window.mockInitialShare.caption,slideText:'Crockpot Pierogi Casserole',method:'caption',sourceUrl:options.sourceUrl};
        if (method === 'fetchSource') return window.mockSource;
        if (method === 'fetchCoverImage') return {cover:window.mockCover || ''};
        if (method === 'readPostImages') return window.mockPostImagesResult || {slides:[],totalSlides:0,slidesComplete:false};
        if (method === 'readPublicPost') {
          if (window.mockPostFailure) throw new Error(window.mockPostFailure);
          return {...window.mockPostResult,sourceUrl:options.sourceUrl};
        }
        if (method === 'scanImages') {
          if (window.mockScanFailure) throw new Error(window.mockScanFailure);
          if (window.mockScanResult.cancelled) return {cancelled:true};
          return {texts:[window.mockScanResult.text],covers:['']};
        }
        if (method === 'captureImage') {
          if (window.mockPhotoFailure) throw new Error(window.mockPhotoFailure);
          if (window.mockPhotoResult?.cancelled) return {cancelled:true};
          return {texts:[window.mockPhotoResult?.text ?? window.mockScanResult.text],covers:[window.mockPhotoResult?.cover ?? '']};
        }
        if (method === 'scanVideo') {
          if (window.mockScanFailure) throw new Error(window.mockScanFailure);
          if (window.mockVideoResult?.cancelled) return {cancelled:true};
          return {
            text:window.mockVideoResult?.text || '',
            videoFrames:window.mockVideoResult?.videoFrames || [],
            videoTextIncomplete:window.mockVideoResult?.videoTextIncomplete === true,
            videoTextMessage:window.mockVideoResult?.videoTextMessage || '',
            covers:window.mockVideoResult?.covers || []
          };
        }
        return {};
      }
    };
  });
  page = await nativeContext.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(!request.url().startsWith(origin))external.push(request.url());});
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({state:'hidden'});
  await page.getByLabel('Recipe link',{exact:true}).fill('https://www.tiktok.com/t/ZTyxLe2d4/');
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  await page.getByRole('button',{name:'Open TikTok post',exact:true}).click();
  await page.getByRole('button',{name:'Open TikTok post',exact:true}).waitFor({state:'visible'});
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'');
  assert.equal(await page.locator('.recipe-card').count(),0);
  await page.evaluate(()=>{window.mockPostFailure='Post unavailable. Try a saved recipe image.';});
  await page.getByRole('button',{name:'Open TikTok post',exact:true}).click();
  await page.getByRole('alert').getByText('Post unavailable. Try a saved recipe image.',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.screenshot({path:join(output,'android-native-mock-post-fallback.png'),animations:'disabled'});
  await page.setViewportSize({width:412,height:915});
  await page.evaluate(()=>{window.mockPostFailure='';window.mockPostResult={...window.mockScanResult,method:'image'};});
  await page.getByRole('button',{name:'Open TikTok post',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/3 cups cooked chicken/);
  assert.equal(await page.getByLabel('Creator').inputValue(),'cozy_coup');
  assert.equal(await page.getByRole('button',{name:'Open TikTok post',exact:true}).count(),0);
  await page.keyboard.press('Escape');
  const pierogi = examples.find(example=>example.kind==='player-caption');
  await page.evaluate(example=>{
    window.mockSource={html:'<title>TikTok - Make Your Day</title>',finalUrl:example.canonical};
    window.mockPostResult={text:example.caption,slideText:'Crockpot Pierogi Casserole',method:'caption'};
  },pierogi);
  await page.getByLabel('Recipe link',{exact:true}).fill(pierogi.url);
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Open TikTok post',exact:true}).count(),0);
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Crockpot Pierogi Casserole');
  assert.equal(await page.getByLabel('Time',{exact:true}).inputValue(),'LOW: 4\u20135 hours or HIGH: 2\u20133 hours');
  assert.equal((await page.getByLabel('Ingredients (one per line)').inputValue()).split('\n').length,11);
  assert.equal((await page.getByLabel('Instructions (one step per line)').inputValue()).split('\n').length,8);
  assert.equal(await page.getByLabel('Creator').inputValue(),'cnatiff2011');
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').at(-1).options.sourceUrl),pierogi.canonical);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').at(-1).options.automatic),true);
  assert.equal(await page.locator('.recipe-card').count(),0);
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.getByLabel('Time',{exact:true}).evaluate(input=>input.scrollHeight<=input.clientHeight),true);
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.getByRole('dialog').evaluate(dialog=>dialog.scrollTo({top:0}));
  await page.screenshot({path:join(output,'android-native-mock-post-caption.png'),animations:'disabled'});
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole('dialog').evaluate(dialog=>dialog.scrollTo({top:0}));
  assert.equal(await page.getByLabel('Time',{exact:true}).evaluate(input=>input.scrollHeight<=input.clientHeight),true);
  await page.screenshot({path:join(output,'android-native-mock-post-caption-desktop.png'),animations:'disabled'});
  await page.setViewportSize({width:412,height:915});
  await page.keyboard.press('Escape');
  const photoSlidesHtml = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({__DEFAULT_SCOPE__:{'webapp.reflow.video.detail':{itemInfo:{itemStruct:{id:'7678427812369304862',desc:'Looking for a recipe ideas to cook at home? Check these out',author:{uniqueId:'macro_cravings'},imagePost:{images:Array.from({length:7},(_,index)=>({imageURL:{urlList:[`https://p19-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide-${index+1}~tplv-photomode-image.jpeg?x=${index+1}`]}}))}}}}}}) + '</script>';
  await page.evaluate(html=>{
    window.mockSource={html,finalUrl:'https://www.tiktok.com/@macro_cravings/photo/7678427812369304862?_r=1&_t=ZT-9CMthIt6wKD'};
    window.mockPostResult={text:'',method:'caption',cancelled:true};
    window.mockPostImagesResult={totalSlides:7,slidesComplete:true,slides:[
      {index:1,text:'Dinner ideas'},{index:2,text:'MUSHROOM SWISS PATTY MELT'},
      {index:3,text:'MUSHROOM SWISS PATTY MELT\nIngredients\n1 lb ground beef\n4 slices Swiss cheese\nSalt to taste\nInstructions\nSeason ground beef and shape into patties.\nCook the patties until browned.\nServe hot.'},
      {index:4,text:'Cheesy Beef & Rotini Bake'},{index:5,text:'Cheesy Beef & Rotini Bake\nIngredients\n1 lb ground beef\n12 oz rotini pasta\nSalt & black pepper to taste\nInstructions\nCook rotini until al dente.\nTop with mozzarella and bake for 15-20 minutes.'},
      {index:6,text:'Bacon Fried Potatoes & Onions'},{index:7,text:'Bacon Fried Potatoes & Onions\nIngredients\n6 slices bacon, chopped\n2 tbsp olive oil\nSalt to taste\nInstructions\nCook bacon until crispy.\nAdd potatoes and cook until golden.'},
    ]};
  },photoSlidesHtml);
  const callsBeforeDirect = await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').length);
  await page.getByLabel('Recipe link',{exact:true}).fill('https://www.tiktok.com/t/ZT5p3AYDj/');
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByText('Recipe 1 of 3',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'MUSHROOM SWISS PATTY MELT');
  assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/1 lb ground beef/);
  assert.equal((await page.getByLabel('Ingredients (one per line)').inputValue()).split('\n').length,3);
  assert.equal((await page.getByLabel('Instructions (one step per line)').inputValue()).split('\n').length,3);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').length),callsBeforeDirect);
  const directCall = await page.evaluate(()=>window.mockNativeCalls.find(value=>value.method==='readPostImages'));
  assert.equal(directCall.options.urls.length,7);
  assert.match(directCall.options.urls[0],/^https:\/\/p19-common-sign\.tiktokcdn-us\.com\//);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    window.mockPostImagesResult={totalSlides:7,slidesComplete:false,slides:[{index:1,text:'Dinner ideas'}]};
    window.mockPostResult={text:'Cheesy Beef & Rotini Bake\nIngredients\n1 lb ground beef\nInstructions\nCook the beef.',method:'caption',cancelled:false};
  });
  await page.getByLabel('Recipe link',{exact:true}).fill('https://www.tiktok.com/t/ZT5p3AYDj/');
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Cheesy Beef & Rotini Bake');
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').length),callsBeforeDirect+1);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{window.mockPostImagesResult={slides:[],totalSlides:0,slidesComplete:false};window.mockSource={html:'<title>Fall casserole dishes</title>',finalUrl:'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439'};window.mockPostResult={text:'',method:'caption',cancelled:true};});
  await page.getByLabel('Recipe link',{exact:true}).fill('https://www.tiktok.com/t/ZTyxLe2d4/');
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  await page.getByRole('button',{name:'Choose recipe image',exact:true}).click();
  const photoSource = 'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439';
  assert.equal(await page.getByLabel('Original post link (optional)').inputValue(),photoSource);
  await page.screenshot({path:join(output,'android-native-mock-image-picker.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Choose images',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/3 cups cooked chicken/);
  assert.match(await page.getByLabel('Instructions (one step per line)').inputValue(),/350 degrees/);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='scanImages').length),1);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Read recipe image',exact:true}).click();
  await page.evaluate(()=>{window.mockScanResult={text:'',cancelled:true};});
  await page.getByRole('button',{name:'Choose images',exact:true}).click();
  await page.getByRole('button',{name:'Choose images',exact:true}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('heading',{name:'Read recipe image',exact:true}).count(),1);
  assert.equal(await page.locator('.recipe-card').count(),0);
  await page.evaluate(()=>{window.mockScanFailure="The image couldn't be read. Choose a supported recipe image under 10 MB, or paste the caption.";});
  await page.getByRole('button',{name:'Choose images',exact:true}).click();
  await page.getByRole('alert').getByText(/The image couldn't be read/).waitFor();
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.keyboard.press('Escape');
  // Take photo opens the phone camera, reads the printed recipe on this phone and keeps the photo as the cover.
  await page.evaluate(()=>{window.mockScanFailure='';window.mockScanResult={text:'Chicken casserole\nIngredients\n3 cups cooked chicken\n1 cup sour cream\nInstructions\nMix the filling.\nBake at 350 degrees for 20-25 minutes.'};});
  await page.getByRole('button',{name:'Read recipe image',exact:true}).click();
  const photoCover='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  await page.evaluate(cover=>{window.mockPhotoResult={text:'Photo Pancakes\nIngredients\n2 eggs\n1 cup milk\nInstructions\nCook for 5 minutes.',cover};},photoCover);
  await page.setViewportSize({width:412,height:915});
  await page.getByRole('button',{name:'Take photo',exact:true}).waitFor();
  await page.getByRole('dialog').evaluate(dialog=>dialog.scrollTo({top:0}));
  await page.screenshot({path:join(output,'android-native-mock-take-photo.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Take photo',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='captureImage').length),1);
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Photo Pancakes');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'2 eggs\n1 cup milk');
  assert.equal(await page.getByLabel('Instructions (one step per line)').inputValue(),'Cook for 5 minutes.');
  await page.waitForFunction(cover=>JSON.parse(localStorage.getItem('reelcipe-unfinished-recipe-v1')||'{}')?.draft?.image===cover,photoCover);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Read recipe image',exact:true}).click();
  await page.evaluate(()=>{window.mockPhotoResult={cancelled:true};});
  await page.getByRole('button',{name:'Take photo',exact:true}).click();
  await page.getByRole('heading',{name:'Read recipe image',exact:true}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('alert').count(),0);
  await page.evaluate(()=>{window.mockPhotoResult={};window.mockPhotoFailure='Camera access is off. Allow camera access for Dishweaver, or choose an image instead.';});
  await page.getByRole('button',{name:'Take photo',exact:true}).click();
  await page.getByRole('alert').getByText(/Camera access is off/).waitFor();
  await page.evaluate(()=>{window.mockPhotoFailure='';window.mockPhotoResult=null;});
  await page.screenshot({path:join(output,'android-native-mock-take-photo-error.png'),animations:'disabled'});
  // A photo with no readable text keeps the dialog open and says so.
  await page.evaluate(()=>{window.mockPhotoResult={text:'   ',cover:''};});
  await page.getByRole('button',{name:'Take photo',exact:true}).click();
  await page.getByRole('alert').getByText('No readable text was found in that photo. Try again in good light, or choose an image instead.').waitFor();
  assert.equal(await page.getByRole('heading',{name:'Read recipe image',exact:true}).count(),1);
  assert.equal(await page.getByRole('heading',{name:'Review your recipe',exact:true}).count(),0);
  await page.evaluate(()=>{window.mockPhotoResult=null;});
  await page.keyboard.press('Escape');
  // Saved videos keep three sampled frames so the cook can avoid text cards and title screens.
  await page.evaluate(()=>{
    window.mockScanFailure='';
    const draw=(label,color)=>{
      const canvas=document.createElement('canvas'); canvas.width=160; canvas.height=120;
      const context=canvas.getContext('2d'); context.fillStyle=color; context.fillRect(0,0,160,120);
      context.fillStyle='#fff'; context.font='bold 20px sans-serif'; context.fillText(label,14,66);
      return canvas.toDataURL('image/jpeg',0.85);
    };
    window.mockVideoCovers=[draw('Frame 1','#8c4725'),draw('Frame 2','#3E5F4A'),draw('Frame 3','#B86A3C')];
    window.mockVideoResult={
      text:'Skillet cornbread\nIngredients\n1 cup cornmeal\n1 cup flour\nInstructions\nBake for 25 minutes.',
      videoFrames:[
        {startMs:1000,text:'Skillet cornbread'},
        {startMs:3000,text:'Ingredients\n1 cup cornmeal\n1 cup flour'},
        {startMs:6000,text:'pour the batter into the skillet'},
        {startMs:9000,text:'bake for 25 minutes'},
        {startMs:12000,text:'Hope you enjoy it Thank you for watching'},
      ],
      covers:window.mockVideoCovers
    };
  });
  await page.setViewportSize({width:412,height:915});
  await page.getByRole('button',{name:'Read video text',exact:true}).click();
  await page.getByLabel('Original post link (optional)',{exact:true}).fill('');
  await page.getByRole('button',{name:'Choose video',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='scanVideo').length),1);
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Skillet cornbread');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'1 cup cornmeal\n1 cup flour');
  assert.equal(await page.getByLabel('Instructions (one step per line)').inputValue(),'pour the batter into the skillet\nbake for 25 minutes');
  assert.equal(await page.getByRole('button',{name:/^Use video frame \d$/}).count(),3);
  assert.equal(await page.locator('.cover-choice img').count(),3);
  assert.equal(await page.getByRole('button',{name:'Use video frame 1',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Use video frame 2',exact:true}).getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'Use video frame 2',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Use video frame 2',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Use video frame 1',exact:true}).getAttribute('aria-pressed'),'false');
  const videoCovers=await page.evaluate(()=>window.mockVideoCovers);
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.getByRole('dialog').evaluate(dialog=>dialog.scrollTo({top:0}));
  await page.screenshot({path:join(output,'android-native-mock-video-cover.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByRole('dialog').getByRole('heading',{name:'Skillet cornbread',exact:true}).waitFor();
  const savedVideo=await page.evaluate(()=>window.mockRecipes.at(-1));
  assert.equal(savedVideo.title,'Skillet cornbread');
  assert.deepEqual(savedVideo.ingredients,['1 cup cornmeal','1 cup flour']);
  assert.deepEqual(savedVideo.steps,['pour the batter into the skillet','bake for 25 minutes']);
  assert.equal(savedVideo.image,videoCovers[1]);
  assert.equal(savedVideo.coverChoices,undefined);
  assert.equal(savedVideo.coverIndex,undefined);
  assert.equal(await page.locator('.detail-photo').getAttribute('src'),videoCovers[1]);
  await page.getByRole('button',{name:'Delete recipe',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Delete recipe',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('.recipe-card').count(),0);
  const savesBeforeSlideshow=await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='save').length);
  await page.setViewportSize({width:360,height:800});
  // Finish the image-picker scenario before launching a fresh share. Both pages
  // share device storage, so an open draft now correctly recovers in the new page.
  await nativeContext.addInitScript(example=>{window.mockInitialShare=example;},pierogi);
  const sharedPage=await nativeContext.newPage();
  sharedPage.on('pageerror',error=>errors.push(error.message));
  sharedPage.on('request',request=>{if(!request.url().startsWith(origin))external.push(request.url());});
  await sharedPage.goto(origin);
  await sharedPage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sharedPage.getByLabel('Recipe name').inputValue(),'Crockpot Pierogi Casserole');
  assert.equal(await sharedPage.getByLabel('Time',{exact:true}).inputValue(),'LOW: 4\u20135 hours or HIGH: 2\u20133 hours');
  assert.equal(await sharedPage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='readPublicPost').length),1);
  assert.equal(await sharedPage.evaluate(()=>window.mockNativeCalls.find(value=>value.method==='readPublicPost').options.automatic),true);
  await sharedPage.close();
  await page.evaluate(()=>{
    window.mockPostFailure='';
    window.mockSource={html:'<title>Fall casserole dishes</title>',finalUrl:'https://www.tiktok.com/@cozy_coup/photo/7688501992087473439'};
    window.mockPostResult={text:'Some yummy casserole dishes for fall.',method:'caption',totalSlides:6,slidesComplete:true,slides:[
      {index:1,text:'Fall Casseroles'},
      ...['Doritos Chicken Casserole','Tater Tot Casserole','Ritz Cracker Casserole','Philly Cheesesteak Pasta Casserole','Meatball Casserole'].map((title,index)=>({index:index+2,text:`${title}\nIngredients\n${index+1} cups filling ${index+1}\nInstructions\nBake for ${20+index*5}-${25+index*5} minutes.`})),
    ]};
  });
  await page.getByLabel('Recipe link',{exact:true}).fill('https://www.tiktok.com/t/ZTyxLe2d4/');
  await page.getByRole('button',{name:'Import recipe',exact:true}).click();
  await page.getByText('Recipe 1 of 5',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Doritos Chicken Casserole');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'1 cups filling 1');
  assert.equal(await page.locator('.recipe-card').count(),0);
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.getByRole('dialog').evaluate(dialog=>dialog.scrollTo({top:0}));
  await page.screenshot({path:join(output,'android-slideshow-review-mobile.png'),animations:'disabled'});
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.screenshot({path:join(output,'android-slideshow-review-desktop.png'),animations:'disabled'});
  await page.setViewportSize({width:360,height:800});
  await page.getByLabel('Ingredients (one per line)').fill(' ');
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByRole('alert').getByText(/Add a recipe name/).waitFor();
  assert.equal(await page.getByText('Recipe 1 of 5',{exact:true}).count(),1);
  await page.getByLabel('Ingredients (one per line)').fill('1 cups filling 1');
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByText('Recipe 2 of 5',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Tater Tot Casserole');
  await page.getByRole('button',{name:'Skip recipe',exact:true}).click();
  await page.getByText('Recipe 3 of 5',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name').inputValue(),'Ritz Cracker Casserole');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'3 cups filling 3');
  await page.getByLabel('Recipe name').fill('Reviewed Ritz Cracker Casserole');
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.getByText('Recipe 4 of 5',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('.recipe-card').count(),2);
  assert.deepEqual(await page.locator('.recipe-card h3').allTextContents(),['Reviewed Ritz Cracker Casserole','Doritos Chicken Casserole']);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='save').length),savesBeforeSlideshow+2);
  await page.getByRole('button',{name:'Add recipe text',exact:true}).click();
  await page.getByLabel('Recipe text',{exact:true}).fill('Egg casserole\nIngredients\n1 egg\nInstructions\nCook for 2 minutes.');
  await page.getByRole('button',{name:'Create recipe draft',exact:true}).click();
  assert.equal(await page.getByText(/Recipe \d of \d/).count(),0);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='analyzeRecipe').length),0);
  await page.getByRole('button',{name:'Help and about',exact:true}).click();
  const helpSetup=await page.locator('.phone-ai-setup-steps').innerText();
  assert.match(helpSetup,/Installing Dishweaver does not install Gemini Nano/);
  assert.equal(await page.locator('.phone-ai-setup-steps ol li').count(),5);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await page.getByRole('status').getByText('Model download needed',{exact:true}).waitFor();
  await page.getByText('Step-by-step: set up phone AI',{exact:true}).click();
  assert.equal(await page.locator('.phone-ai-setup-steps').innerText(),helpSetup);
  await page.setViewportSize({width:320,height:700});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  assert.equal(await page.locator('.topbar').evaluate(header=>header.scrollWidth<=header.clientWidth),true);
  await page.screenshot({path:join(output,'android-ai-setup-guide-mobile.png'),animations:'disabled'});
  await page.getByText('Step-by-step: set up phone AI',{exact:true}).click();
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),false);
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length),0);
  // A Basic speech download does not download Nano or enable its analysis preference.
  await page.getByRole('button',{name:'Download basic speech model',exact:true}).click();
  await page.getByText('Advanced: unavailable / Basic: available',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadSpeech').at(-1).options.mode),1);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length),0);
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isDisabled(),true);
  await page.evaluate(()=>{window.mockAiStatus.status='unavailable';});
  await page.getByRole('button',{name:'Check again',exact:true}).click();
  await page.getByText('Not available on this device',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Download model',exact:true}).count(),0);
  await page.evaluate(()=>{window.mockAiFailure='Update Android and Google AICore, then check phone AI again.';});
  await page.getByRole('button',{name:'Check again',exact:true}).click();
  await page.getByRole('alert').getByText(/Update Android/).waitFor();
  await page.evaluate(()=>{window.mockAiFailure='';window.mockAiStatus.status='downloadable';window.mockAiDownloadFailure='Free some phone storage before downloading the AI model.';});
  await page.getByRole('button',{name:'Check again',exact:true}).click();
  await page.getByRole('status').getByText('Model download needed',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Download model',exact:true}).click();
  await page.getByRole('alert').getByText(/Free some phone storage/).waitFor();
  await page.getByText('Download failed',{exact:true}).waitFor();
  await page.evaluate(()=>{window.mockAiDownloadFailure='';window.mockAiDeferProgress=true;});
  await page.getByRole('button',{name:'Retry download',exact:true}).click();
  await page.getByText('Waiting for Android...',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Model download'}).getAttribute('value'),null);
  await page.evaluate(()=>{window.mockListeners.aiDownload({totalBytes:0,downloadedBytes:150000000,complete:false});});
  await page.getByText('150 MB downloaded; total size unavailable',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Model download'}).getAttribute('value'),null);
  await page.evaluate(()=>{window.mockListeners.aiDownload({totalBytes:1000000000,downloadedBytes:500000000,complete:false});});
  await page.getByText('50%',{exact:true}).waitFor();
  await page.getByText('500 MB of 1 GB',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Model download'}).getAttribute('value'),'50');
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.screenshot({path:join(output,'android-ai-download-mobile.png'),animations:'disabled'});
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:join(output,'android-ai-download-desktop.png'),animations:'disabled'});
  await page.setViewportSize({width:320,height:700});
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.setViewportSize({width:360,height:800});
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('alert').getByText(/Phone AI was interrupted/).waitFor();
  await page.getByText('Download request interrupted',{exact:true}).waitFor();
  await page.getByText('500 MB of 1 GB',{exact:true}).waitFor();
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),false);
  await page.evaluate(()=>{window.mockAiDeferProgress=false;});
  await page.getByRole('button',{name:'Retry download',exact:true}).click();
  await page.getByText('50%',{exact:true}).waitFor();
  await page.evaluate(()=>{window.mockListeners.aiDownload({totalBytes:1000000000,downloadedBytes:1000000000,complete:true});});
  await page.getByText('Download complete; preparing model...',{exact:true}).waitFor();
  await page.getByText('100%',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Run device test',exact:true}).count(),0);
  await page.evaluate(()=>{window.mockPendingAi.resolve();window.mockPendingAi=null;});
  await page.getByText('Ready',{exact:true}).waitFor();
  await page.getByRole('region',{name:'Gemini Nano download',exact:true}).getByText('Installed and ready',{exact:true}).waitFor();
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),false);
  assert.equal(await page.getByRole('button',{name:'Download model',exact:true}).count(),0);
  // Nano is ready even while Advanced speech still needs its own download.
  await page.evaluate(()=>{window.mockSpeechStatus={advanced:'downloadable',basic:'unavailable'};});
  await page.getByRole('button',{name:'Check speech',exact:true}).click();
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isDisabled(),false);
  await page.getByRole('button',{name:'Download advanced speech model',exact:true}).click();
  await page.getByText('Advanced: available / Basic: unavailable',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadSpeech').at(-1).options.mode),0);
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),false);
  await page.getByRole('button',{name:'Run device test',exact:true}).click();
  await page.getByText('Device test passed',{exact:true}).waitFor();
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),false);
  await page.getByRole('switch',{name:'Automatic analysis'}).check();
  assert.equal(await page.evaluate(()=>localStorage.getItem('reelcipe-phone-ai')),'enabled');
  assert.equal(await page.getByRole('dialog').evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth),true);
  await page.screenshot({path:join(output,'android-ai-settings-mobile.png'),animations:'disabled'});
  await page.setViewportSize({width:1440,height:1000});
  await page.screenshot({path:join(output,'android-ai-settings-desktop.png'),animations:'disabled'});
  await page.setViewportSize({width:360,height:800});
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    window.mockAiJson=JSON.stringify({title:'Bean brownies',servings:'',time:'twenty minutes',ingredients:['one can black beans','two eggs'],steps:['Blend one can black beans and two eggs.','Pour into a baking pan.','Bake for twenty minutes until the top cracks.']});
  });
  await page.getByRole('button',{name:'Add recipe text',exact:true}).click();
  await page.getByLabel('Recipe text',{exact:true}).fill('Bean brownies\nBlend one can black beans and two eggs. Pour into a baking pan. Bake for twenty minutes until the top cracks.');
  await page.getByRole('button',{name:'Create recipe draft',exact:true}).click();
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'one can black beans\ntwo eggs');
  assert.equal(await page.getByLabel('Time',{exact:true}).inputValue(),'twenty minutes');
  assert.doesNotMatch(await page.locator('.review-notice').innerText(),/No ingredient list was found|No cooking steps were found/);
  assert.equal(await page.locator('.recipe-card').count(),2);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{window.mockAiJson=JSON.stringify({title:'Bean brownies',servings:'',time:'twenty minutes',ingredients:['2 cans black beans'],steps:['Pour into a baking pan.']});});
  await page.getByRole('button',{name:'Add recipe text',exact:true}).click();
  await page.getByLabel('Recipe text',{exact:true}).fill('Bean brownies\nBlend one can black beans and two eggs. Pour into a baking pan. Bake for twenty minutes until the top cracks.');
  await page.getByRole('button',{name:'Create recipe draft',exact:true}).click();
  await page.getByText(/Phone AI added details that weren't in the source/).waitFor();
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'');
  assert.equal(await page.locator('.recipe-card').count(),2);
  await page.getByLabel('Ingredients (one per line)').fill('one can black beans\ntwo eggs');
  assert.doesNotMatch(await page.locator('.review-notice').innerText(),/No ingredient list was found/);
  await page.getByLabel('Instructions (one step per line)').fill('Pour into a baking pan.');
  assert.doesNotMatch(await page.locator('.review-notice').innerText(),/No cooking steps were found/);
  await page.getByLabel('Ingredients (one per line)').fill(' ');
  assert.match(await page.locator('.review-notice').innerText(),/No ingredient list was found/);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await page.getByText('Ready',{exact:true}).waitFor();
  assert.equal(await page.getByRole('switch',{name:'Automatic analysis'}).isChecked(),true);
  await page.getByRole('switch',{name:'Automatic analysis'}).uncheck();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('reelcipe-phone-ai')),'disabled');
  await page.evaluate(()=>{window.mockAiStatus.status='downloadable';window.mockHoldAiListener=true;});
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await page.getByText('Not downloaded',{exact:true}).waitFor();
  const beforeListener=await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length);
  await page.getByRole('button',{name:'Download model',exact:true}).click();
  await page.getByText('Waiting for Android...',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length),beforeListener);
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.evaluate(()=>{window.mockResumeAiListener();window.mockHoldAiListener=false;});
  await page.getByText('Download request interrupted',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length),beforeListener);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{window.mockHoldAiListener=true;});
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await page.getByText('Not downloaded',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Download model',exact:true}).click();
  await page.getByRole('alert').getByText(/Download progress couldn't be connected/).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='downloadAi').length),beforeListener);
  await page.evaluate(()=>{window.mockResumeAiListener();window.mockHoldAiListener=false;});
  await page.keyboard.press('Escape');
  await page.clock.install();
  await page.evaluate(()=>{window.mockAiStatus.status='downloading';});
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await page.locator('.ai-download[data-phase="downloading"]').waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'Model download'}).getAttribute('value'),null);
  const beforePoll=await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='aiStatus').length);
  await page.evaluate(()=>{window.mockAiStatus.status='available';});
  await page.clock.fastForward(5100);
  await page.getByRole('region',{name:'Gemini Nano download',exact:true}).getByText('Installed and ready',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='aiStatus').length),beforePoll+1);
  await page.keyboard.press('Escape');
  const afterClose=await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='aiStatus').length);
  await page.clock.fastForward(15000);
  assert.equal(await page.evaluate(()=>window.mockNativeCalls.filter(call=>call.method==='aiStatus').length),afterClose);
  await nativeContext.addInitScript(()=>{window.mockInitialShare=undefined;window.mockRecipes=[
    {id:'77777777-7777-4777-8777-777777777771',title:'Readable toast',ingredients:['1 slice bread'],steps:['Toast it.'],servings:'1',time:'5 minutes',sourceUrl:'',platform:'Text',creator:'',sourceText:'',image:'',createdAt:1,updatedAt:2},
    {id:'77777777-7777-4777-8777-777777777772',title:'Damaged toast',ingredients:['1 slice bread'],steps:['Toast it.'],servings:'1',time:'5 minutes',sourceUrl:'',platform:'Text',creator:'',sourceText:'',image:'',createdAt:1,updatedAt:1,lastCooked:'yesterday'}];});
  const libraryPage=await nativeContext.newPage();
  libraryPage.on('pageerror',error=>errors.push(error.message));
  await libraryPage.goto(origin);
  await libraryPage.getByRole('heading',{name:'Your recipe collection',exact:true}).waitFor();
  assert.equal(await libraryPage.locator('.recipe-card').count(),1);
  assert.equal(await libraryPage.locator('.recipe-card h3').textContent(),'Readable toast');
  assert.match(await libraryPage.locator('.library-notice').innerText(),/One saved recipe couldn't be read/);
  await libraryPage.getByRole('button',{name:'Review and delete',exact:true}).click();
  await libraryPage.getByRole('heading',{name:"Recipes that couldn't be read",exact:true}).waitFor();
  assert.equal(await libraryPage.locator('.unreadable-list li').count(),1);
  assert.match(await libraryPage.locator('.unreadable-list li').innerText(),/Damaged toast/);
  await libraryPage.getByRole('button',{name:'Clear damaged entries',exact:true}).click();
  await libraryPage.locator('.library-notice').waitFor({state:'hidden'});
  await libraryPage.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await libraryPage.locator('.recipe-card').count(),1);
  assert.equal(await libraryPage.evaluate(()=>window.mockRecipes.length),1);
  await libraryPage.close();
  const siteHtml = '<html><head><title>Best Ever Chili | Allrecipes</title><meta property="og:image" content="https://images.example.com/chili.jpg"><meta property="og:site_name" content="Allrecipes"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Allrecipes"},{"@type":"Recipe","name":"Best Ever Chili","recipeYield":"6 servings","totalTime":"PT1H20M","author":{"@type":"Person","name":"Test Kitchen"},"image":["https://images.example.com/chili.jpg"],"recipeIngredient":["1 lb ground beef","2 cans kidney beans"],"recipeInstructions":[{"@type":"HowToStep","text":"Brown the beef."},{"@type":"HowToStep","text":"Add beans and simmer."}]}]}</script><script>window.siteScriptRan=true</script></head><body><h1>Best Ever Chili</h1></body></html>';
  await nativeContext.addInitScript(html => { window.mockRecipes=[]; window.mockSource={html,finalUrl:'https://www.allrecipes.com/recipe/123/best-chili/'}; }, siteHtml);
  const sitePage = await nativeContext.newPage();
  sitePage.on('pageerror',error=>errors.push(error.message));
  sitePage.on('request',request=>{if(!request.url().startsWith(origin))external.push(request.url());});
  await sitePage.goto(origin);
  await sitePage.getByText('Opening your cookbook...').waitFor({state:'hidden'});
  await sitePage.evaluate(()=>{window.mockCover='data:image/jpeg;base64,/9j/4AAQSkZJRg==';});
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://www.allrecipes.com/recipe/123/best-chili/');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sitePage.getByLabel('Recipe name').inputValue(),'Best Ever Chili');
  assert.equal(await sitePage.getByLabel('Servings').inputValue(),'6 servings');
  assert.equal(await sitePage.getByLabel('Time',{exact:true}).inputValue(),'1 hr 20 min');
  assert.equal(await sitePage.getByLabel('Creator').inputValue(),'Test Kitchen');
  assert.deepEqual((await sitePage.getByLabel('Ingredients (one per line)').inputValue()).split('\n'),['1 lb ground beef','2 cans kidney beans']);
  assert.deepEqual((await sitePage.getByLabel('Instructions (one step per line)').inputValue()).split('\n'),['Brown the beef.','Add beans and simmer.']);
  assert.match(await sitePage.locator('.review-notice').innerText(),/structured recipe data on this phone/);
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchSource').length),1);
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').at(-1)?.options.url),'https://images.example.com/chili.jpg');
  assert.equal(await sitePage.evaluate(()=>window.siteScriptRan),undefined);
  await sitePage.getByRole('button',{name:'Save recipe',exact:true}).click();
  await sitePage.getByRole('dialog').getByRole('heading',{name:'Best Ever Chili',exact:true}).waitFor();
  await sitePage.keyboard.press('Escape');
  assert.equal(await sitePage.locator('.recipe-card').count(),1);
  assert.equal(await sitePage.locator('.source-tag').innerText(),'allrecipes.com / Test Kitchen');
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes[0].image),'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  await sitePage.getByRole('tab',{name:'Websites',exact:true}).click();
  assert.equal(await sitePage.locator('.recipe-card').count(),1);
  await sitePage.getByRole('tab',{name:'Instagram',exact:true}).click();
  assert.equal(await sitePage.locator('.recipe-card').count(),0);
  await sitePage.getByRole('tab',{name:'All recipes',exact:true}).click();
  await sitePage.evaluate(()=>{window.mockSource={html:'<html><head><title>Weeknight Chili | Example Food</title><meta property="og:site_name" content="Example Food"><meta property="og:title" content="Weeknight Chili"><meta property="og:description" content="A rich chili for a cold night."></head><body><h1>Weeknight Chili</h1></body></html>',finalUrl:'https://example-food.test/chili'};});
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example-food.test/chili');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sitePage.getByLabel('Recipe name').inputValue(),'Weeknight Chili');
  assert.match(await sitePage.locator('.review-notice').innerText(),/didn't publish structured recipe data/);
  await sitePage.keyboard.press('Escape');
  assert.equal(await sitePage.locator('.recipe-card').count(),1);
  await sitePage.evaluate(()=>{window.mockSource={html:'<html><head><title>Skillet Pierogi | smitten kitchen</title><meta property="og:site_name" content="smitten kitchen"><meta property="og:image" content="https://i0.wp.com/example.com/pierogi.jpg"></head><body><h1>Skillet Pierogi with Mushrooms</h1><div class="jetpack-recipe"><ul><li itemprop="recipeIngredient">1 tablespoon butter</li><li itemprop="recipeIngredient">2 tablespoons olive oil</li></ul><p><time itemprop="totalTime" datetime="P0DT0H20M0S"></time></p><p itemprop="recipeYield">Servings: 3 to 4</p><div class="jetpack-recipe-directions e-instructions"><p>Heat the skillet and melt the butter.</p><p>Add the pierogi and brown them.</p></div></div></body></html>',finalUrl:'https://smittenkitchen.com/2026/10/skillet-pierogi-with-mushrooms/'};});
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://smittenkitchen.com/2026/10/skillet-pierogi-with-mushrooms/');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sitePage.getByLabel('Recipe name').inputValue(),'Skillet Pierogi with Mushrooms');
  assert.equal(await sitePage.getByLabel('Servings').inputValue(),'3 to 4');
  assert.equal(await sitePage.getByLabel('Time',{exact:true}).inputValue(),'20 min');
  assert.deepEqual((await sitePage.getByLabel('Ingredients (one per line)').inputValue()).split('\n'),['1 tablespoon butter','2 tablespoons olive oil']);
  assert.deepEqual((await sitePage.getByLabel('Instructions (one step per line)').inputValue()).split('\n'),['Heat the skillet and melt the butter.','Add the pierogi and brown them.']);
  assert.match(await sitePage.locator('.review-notice').innerText(),/page's own recipe markup/);
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').at(-1)?.options.url),'https://i0.wp.com/example.com/pierogi.jpg');
  await sitePage.keyboard.press('Escape');
  const savedId = await sitePage.evaluate(()=>window.mockRecipes[0].id);
  await sitePage.evaluate(html=>{window.mockCover='';window.mockSource={html,finalUrl:'https://www.allrecipes.com/recipe/123/best-chili/'};},siteHtml);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://www.allrecipes.com/recipe/123/best-chili/?utm_source=newsletter');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await sitePage.locator('.review-notice').last().innerText(),/Already saved as/);
  await sitePage.getByRole('button',{name:'Save recipe',exact:true}).click();
  await sitePage.getByRole('dialog').getByRole('heading',{name:'Best Ever Chili',exact:true}).waitFor();
  await sitePage.keyboard.press('Escape');
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),1);
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes[0].id),savedId);
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes[0].image),'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  assert.equal(await sitePage.locator('.recipe-card').count(),1);
  await sitePage.evaluate(html=>{window.mockSource={html,finalUrl:'https://www.allrecipes.com/recipe/123/best-chili/'};},siteHtml);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://www.allrecipes.com/recipe/123/best-chili/');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  await sitePage.getByRole('button',{name:'Save as a copy',exact:true}).click();
  assert.match(await sitePage.locator('.review-notice').last().innerText(),/second copy/);
  await sitePage.getByRole('button',{name:'Save recipe',exact:true}).click();
  await sitePage.getByRole('dialog').getByRole('heading',{name:'Best Ever Chili',exact:true}).waitFor();
  await sitePage.keyboard.press('Escape');
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),2);
  assert.equal(await sitePage.locator('.recipe-card').count(),2);
  await sitePage.evaluate(()=>{window.mockSource={html:'<html><head><title>WPRM Cake | Example</title><meta property="og:site_name" content="Example"></head><body><h1>WPRM Cake</h1><div class="wprm-recipe-container"><div class="wprm-recipe-ingredients-container"><h3>Ingredients</h3><ul><li class="wprm-recipe-ingredient"><span class="wprm-recipe-ingredient-amount">1</span><span class="wprm-recipe-ingredient-unit">cup</span><span class="wprm-recipe-ingredient-name">flour</span></li><li class="wprm-recipe-ingredient"><span class="wprm-recipe-ingredient-amount">2</span><span class="wprm-recipe-ingredient-unit"></span><span class="wprm-recipe-ingredient-name">eggs</span></li></ul></div><div class="wprm-recipe-instructions-container"><ol class="wprm-recipe-instructions"><li class="wprm-recipe-instruction">Mix the batter.</li><li class="wprm-recipe-instruction">Bake for 30 minutes.</li></ol></div></div></body></html>',finalUrl:'https://example.test/wprm-cake'};});
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example.test/wprm-cake');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sitePage.getByLabel('Recipe name').inputValue(),'WPRM Cake');
  assert.deepEqual((await sitePage.getByLabel('Ingredients (one per line)').inputValue()).split('\n'),['1 cup flour','2 eggs']);
  assert.deepEqual((await sitePage.getByLabel('Instructions (one step per line)').inputValue()).split('\n'),['Mix the batter.','Bake for 30 minutes.']);
  assert.match(await sitePage.locator('.review-notice').last().innerText(),/own recipe markup/);
  await sitePage.keyboard.press('Escape');
  const roundupHtml = `<html><head><title>30 Best Cookie Recipes | Example Food</title><meta property="og:image" content="https://images.example.com/roundup.jpg"><meta property="og:site_name" content="Example Food"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"CollectionPage","name":"30 Best Cookie Recipes"},{"@type":"Recipe","name":"Cookies (see each recipe)"},{"@type":"Recipe","name":"Brown Butter Cookies","recipeYield":"24 cookies","totalTime":"PT35M","image":["https://images.example.com/brown-butter.jpg"],"recipeIngredient":["1 cup butter","2 cups flour","1 cup sugar","1 egg"],"recipeInstructions":[{"@type":"HowToStep","text":"Brown the butter."},{"@type":"HowToStep","text":"Bake for 12 minutes."}]},{"@type":"Recipe","name":"Salted Oat Cookies","recipeYield":"18 cookies","image":["https://images.example.com/salted-oat.jpg"],"recipeIngredient":["1 cup oats","1 cup flour","1 pinch salt"],"recipeInstructions":[{"@type":"HowToStep","text":"Mix everything."},{"@type":"HowToStep","text":"Bake until golden."}]},{"@type":"Recipe","name":"Double Chocolate Cookies","image":["https://images.example.com/double-chocolate.jpg"],"recipeIngredient":["1 cup butter","2 cups flour","1 cup cocoa","1 cup sugar","2 eggs"],"recipeInstructions":[{"@type":"HowToStep","text":"Cream the butter and sugar."},{"@type":"HowToStep","text":"Add the cocoa."},{"@type":"HowToStep","text":"Bake for 10 minutes."}]}]}</script></head><body><h1>30 Best Cookie Recipes</h1></body></html>`;
  await sitePage.evaluate(html=>{window.mockSource={html,finalUrl:'https://example.test/30-best-cookie-recipes'};},roundupHtml);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example.test/30-best-cookie-recipes');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Several recipes on this page',exact:true}).waitFor();
  assert.match(await sitePage.getByRole('dialog').innerText(),/lists 3 recipes/);
  assert.equal(await sitePage.locator('.pick-list button').count(),3);
  // Nothing is saved until the cook chooses.
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),2);
  await sitePage.getByRole('button',{name:'Cancel',exact:true}).click();
  await sitePage.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),2);
  const coversBefore = await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').length);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example.test/30-best-cookie-recipes');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Several recipes on this page',exact:true}).waitFor();
  await sitePage.getByRole('button',{name:/^Brown Butter Cookies/}).click();
  await sitePage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await sitePage.getByLabel('Recipe name').inputValue(),'Brown Butter Cookies');
  assert.equal(await sitePage.getByLabel('Servings').inputValue(),'24 cookies');
  assert.equal(await sitePage.getByLabel('Time',{exact:true}).inputValue(),'35 min');
  assert.deepEqual((await sitePage.getByLabel('Ingredients (one per line)').inputValue()).split('\n'),['1 cup butter','2 cups flour','1 cup sugar','1 egg']);
  assert.deepEqual((await sitePage.getByLabel('Instructions (one step per line)').inputValue()).split('\n'),['Brown the butter.','Bake for 12 minutes.']);
  // Only the chosen recipe's cover is downloaded, and only after choosing.
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').length),coversBefore+1);
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').at(-1)?.options.url),'https://images.example.com/brown-butter.jpg');
  await sitePage.getByRole('button',{name:'Save recipe',exact:true}).click();
  await sitePage.getByRole('dialog').getByRole('heading',{name:'Brown Butter Cookies',exact:true}).waitFor();
  await sitePage.keyboard.press('Escape');
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),3);
  assert.equal(await sitePage.getByText('Salted Oat Cookies',{exact:true}).count(),0);
  // The cooking view keeps a small link back to the page the recipe came from.
  await sitePage.getByRole('dialog').waitFor({state:'hidden'});
  await sitePage.locator('.recipe-card').filter({hasText:'Brown Butter Cookies'}).click();
  await sitePage.getByRole('button',{name:'Start cooking',exact:true}).click();
  assert.equal(await sitePage.getByRole('link',{name:'Original post',exact:true}).getAttribute('href'),'https://example.test/30-best-cookie-recipes');
  assert.equal(await sitePage.getByRole('link',{name:'Original post',exact:true}).getAttribute('target'),'_blank');
  await sitePage.getByRole('button',{name:'Exit cook mode',exact:true}).click();
  assert.equal(await sitePage.locator('.cook-source').count(),0);
  await sitePage.keyboard.press('Escape');
  await sitePage.getByRole('dialog').waitFor({state:'hidden'});
  // A long roundup must not stretch the dialog: the list scrolls and Cancel stays on screen.
  const manyRecipes = { "@context":"https://schema.org", "@graph":Array.from({length:12},(_,index)=>({ "@type":"Recipe", name:`Roundup Cookie ${index+1}`, recipeYield:"12 cookies", recipeIngredient:["1 cup flour","1 egg"], recipeInstructions:[{ "@type":"HowToStep", text:"Mix everything." },{ "@type":"HowToStep", text:"Bake until golden." }] })) };
  const longRoundupHtml = `<html><head><title>Twelve Cookie Recipes | Example Food</title><meta property="og:site_name" content="Example Food"><script type="application/ld+json">${JSON.stringify(manyRecipes)}</script></head><body><h1>Twelve Cookie Recipes</h1></body></html>`;
  await sitePage.evaluate(html=>{window.mockSource={html,finalUrl:'https://example.test/twelve-cookie-recipes'};},longRoundupHtml);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example.test/twelve-cookie-recipes');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.getByRole('heading',{name:'Several recipes on this page',exact:true}).waitFor();
  assert.match(await sitePage.getByRole('dialog').innerText(),/lists 12 recipes/);
  assert.equal(await sitePage.locator('.pick-list button').count(),12);
  const chooserLayout = await sitePage.evaluate(() => {
    const modal = document.querySelector('[role=dialog]');
    const list = modal.querySelector('.pick-list');
    const actions = modal.querySelector('.modal-actions');
    const cancel = [...actions.querySelectorAll('button')].find(button => button.textContent.trim() === 'Cancel');
    const cancelBox = cancel.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    return {
      viewportHeight: window.innerHeight,
      listClientHeight: list.clientHeight,
      listScrollHeight: list.scrollHeight,
      listOverflow: getComputedStyle(list).overflowY,
      listBottom: listBox.bottom,
      cancelTop: cancelBox.top,
      cancelBottom: cancelBox.bottom,
    };
  });
  assert.equal(chooserLayout.listOverflow,'auto','the pick list scrolls on its own');
  assert.ok(chooserLayout.listScrollHeight>chooserLayout.listClientHeight+1,`twelve choices overflow the ${chooserLayout.listClientHeight}px list`);
  assert.ok(chooserLayout.cancelTop>=chooserLayout.listBottom-1,'Cancel sits below the list');
  assert.ok(chooserLayout.cancelTop>=0&&chooserLayout.cancelBottom<=chooserLayout.viewportHeight,`Cancel (${Math.round(chooserLayout.cancelTop)}-${Math.round(chooserLayout.cancelBottom)}px) stays inside the ${chooserLayout.viewportHeight}px viewport`);
  await sitePage.getByRole('button',{name:'Cancel',exact:true}).click();
  await sitePage.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),3);
  // A collection page publishes one page-level Recipe holding link titles as "ingredients" and no method.
  const collectionHtml = `<html><head><title>Cookie recipes | Example Food</title><meta property="og:description" content="Our favourite cookie recipes, from chewy chocolate chip to crisp shortbread."><meta property="og:site_name" content="Example Food"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"CollectionPage","name":"Cookie recipes"},{"@type":"Recipe","name":"Cookies and biscuits","image":["https://images.example.com/collection.jpg"],"recipeIngredient":["Chocolate chip cookies","Shortbread","Ginger snaps"]}]}</script></head><body><h1>Cookie recipes</h1></body></html>`;
  await sitePage.evaluate(html=>{window.mockSource={html,finalUrl:'https://example.test/cookie-recipes'};},collectionHtml);
  const collectionCovers = await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').length);
  await sitePage.getByLabel('Recipe link',{exact:true}).fill('https://example.test/cookie-recipes');
  await sitePage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await sitePage.locator('.import-band .error-message').waitFor();
  assert.match(await sitePage.locator('.import-band .error-message').innerText(),/doesn't publish a recipe/);
  assert.equal(await sitePage.getByRole('dialog').count(),0);
  assert.equal(await sitePage.evaluate(()=>window.mockRecipes.length),3);
  assert.equal(await sitePage.evaluate(()=>window.mockNativeCalls.filter(value=>value.method==='fetchCoverImage').length),collectionCovers);
  // A dish saved from a video and published on the creator's own page: the links differ, so the
  // dish is matched by its name and ingredients and offered the same update instead of a copy.
  const crossSourceHtml = `<html><head><title>Skillet Cornbread | Cornbread Test Kitchen</title><meta property="og:site_name" content="Cornbread Test Kitchen"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Skillet Cornbread","recipeYield":"8 wedges","totalTime":"PT25M","recipeIngredient":["200 g cornmeal","200 g all-purpose flour","240 ml buttermilk","2 eggs","1 tsp salt","4 tbsp butter"],"recipeInstructions":[{"@type":"HowToStep","text":"Heat the skillet."},{"@type":"HowToStep","text":"Bake 25 minutes."}]}</script></head><body><h1>Skillet Cornbread</h1></body></html>`;
  await nativeContext.addInitScript(({html}) => { window.mockCover=''; window.mockSource={html,finalUrl:'https://cornbread.example/skillet-cornbread'}; window.mockRecipes=[{id:'99999999-9999-4999-8999-999999999991',title:'Skillet Cornbread',ingredients:['1 cup cornmeal','1 cup all-purpose flour','1 cup buttermilk','2 large eggs','1 teaspoon salt'],steps:['Heat the skillet.','Bake until golden.'],servings:'8 wedges',time:'30 minutes',sourceUrl:'https://www.tiktok.com/@cornbread_cook/video/7400000000000000001',platform:'TikTok',creator:'cornbread_cook',sourceText:'',image:'',createdAt:5,updatedAt:5,favourite:true,notes:'Use the cast-iron pan.',cookCount:2}]; },{html:crossSourceHtml});
  const crossPage = await nativeContext.newPage();
  crossPage.on('pageerror',error=>errors.push(error.message));
  crossPage.on('request',request=>{if(!request.url().startsWith(origin))external.push(request.url());});
  await crossPage.goto(origin);
  await crossPage.getByText('Opening your cookbook...').waitFor({state:'hidden'});
  assert.equal(await crossPage.locator('.recipe-card').count(),1);
  await crossPage.getByLabel('Recipe link',{exact:true}).fill('https://cornbread.example/skillet-cornbread');
  await crossPage.getByRole('button',{name:'Import recipe',exact:true}).click();
  await crossPage.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.equal(await crossPage.getByLabel('Recipe name').inputValue(),'Skillet Cornbread');
  const crossNotice = await crossPage.locator('.review-notice').last().innerText();
  assert.match(crossNotice,/Looks like the same dish as/);
  assert.match(crossNotice,/Skillet Cornbread/);
  assert.match(crossNotice,/TikTok/);
  await crossPage.getByRole('button',{name:'Save recipe',exact:true}).click();
  await crossPage.getByRole('dialog').getByRole('heading',{name:'Skillet Cornbread',exact:true}).waitFor();
  await crossPage.keyboard.press('Escape');
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes.length),1,'the page updates the saved dish instead of adding a copy');
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].id),'99999999-9999-4999-8999-999999999991');
  assert.match(await crossPage.evaluate(()=>window.mockRecipes[0].sourceUrl),/cornbread\.example/);
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].platform),'cornbread.example');
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].notes),'Use the cast-iron pan.');
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].favourite),true);
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].createdAt),5);
  assert.equal(await crossPage.evaluate(()=>window.mockRecipes[0].cookCount),2);
  assert.equal(await crossPage.locator('.recipe-card').count(),1);
  await crossPage.close();
  // Current FCC flow: pair with a one-time code, then automatically sync saved recipes.
  assert.equal(await sitePage.locator('.topbar').evaluate(header=>header.scrollWidth<=header.clientWidth),true,'toolbar actions fit a 412px phone');
  await sitePage.evaluate(() => {
    localStorage.removeItem('reelcipe-fcc-sync');
    window.mockFccRequests=[];
    const originalFetch=window.fetch.bind(window);
    window.fetch=async(input,options={})=>{
      const url=String(input);
      if(!url.startsWith('https://fcc.test/'))return originalFetch(input,options);
      const path=new URL(url).pathname, body=options.body?JSON.parse(options.body):null;
      window.mockFccRequests.push({path,body});
      const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
      if(path.endsWith('/pair'))return json({token:'b'.repeat(32),householdName:'Test House',profileName:'Ada'});
      if(path.endsWith('/state'))return json({household:{name:'Test House'},profile:{displayName:'Ada'},canEdit:true});
      if(path.endsWith('/push'))return json({results:body.recipes.map((recipe,index)=>({externalId:recipe.externalId,status:'created',recipeId:`fcc-${index}`,version:1,message:''}))});
      if(path.endsWith('/pull'))return json({serverTime:'2026-12-07T22:00:00Z',cursor:'2026-12-07T22:00:00Z',recipes:[],deleted:[],meals:[],hasMore:false});
      throw new Error(`Unexpected FCC path: ${path}`);
    };
  });
  await sitePage.getByRole('button',{name:'Family Command Center',exact:true}).click();
  await sitePage.getByRole('button',{name:'Type a code instead',exact:true}).click();
  await sitePage.getByLabel('Server address',{exact:true}).fill('https://fcc.test');
  await sitePage.getByLabel('Pairing code',{exact:true}).fill('123456');
  await sitePage.getByRole('button',{name:'Pair',exact:true}).click();
  await sitePage.getByText('Test House · Ada',{exact:true}).waitFor();
  await sitePage.getByText('No changes are waiting.',{exact:false}).waitFor();
  await sitePage.waitForFunction(()=>{const state=JSON.parse(localStorage.getItem('reelcipe-fcc-sync')||'null');return !!state?.lastSyncAt&&Object.keys(state.pending).length===0;});
  const requests=await sitePage.evaluate(()=>window.mockFccRequests);
  assert.deepEqual(requests.find(value=>value.path.endsWith('/pair')).body,{code:'123456',name:'Dishweaver phone'});
  const sent=requests.filter(value=>value.path.endsWith('/push')).flatMap(value=>value.body.recipes);
  assert.equal(sent.length,3,'pairing sends all three saved recipes through the existing protocol');
  assert.ok(sent.every(value=>value.draft.ingredients.length>0&&value.draft.instructions.length>0));
  assert.deepEqual(Object.keys(sent[0].draft.ingredients[0]).sort(),['name','quantity','unit']);
  assert.equal(await sitePage.getByLabel('Password',{exact:true}).count(),0);
  await sitePage.keyboard.press('Escape');
  await sitePage.getByRole('dialog').waitFor({state:'hidden'});
  await sitePage.close();
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  console.log('PASS: no sign-in; offline draft/save/edit/search/delete; persistence after reload; backup/restore; invalid and duplicate backup protection; current edits preserved on restore; bundled image; mobile widths; HTML metadata and shared text; unsafe sources rejected; untrusted scripts not executed. No external browser requests.');
  console.log('PASS: five TikTok fixtures; automatic import combines title-slide text/caption and both cooking-time options; selected public-description expansion script; mocked native reader and picker cancellation/error states. This does not run Android WebView, OCR or SQLite.');
  console.log('PASS: all-slide script navigation, cover excluded, separate batch review, validation prevents advancing, save/skip/cancel, mobile/desktop layout, existing saved recipes retained.');
  console.log('PASS: mocked phone AI unavailable/downloadable/ready/error states, no automatic model download, explicit download progress and cancellation, device test, persistent opt-in, automatic source-only extraction, hallucination rejected with original draft retained. These tests do not run Gemini Nano inference.');
  console.log('PASS: Gemini Nano waiting/unknown-size/byte-count/percentage/finalizing/ready/failed/interrupted states, retry, 320px layout, external-download readiness polling and polling cleanup after closing.');
  console.log('PASS: a mocked malformed saved recipe leaves the readable recipes visible behind a notice that lists and deletes it.');
  console.log('PASS: a recipe page on any site is read from its own structured recipe data on the device, saved with the site as its platform, filtered under Websites, and a page without structured data falls back to its public summary.');
  console.log('PASS: a page with only plugin microdata (no JSON-LD) still yields ingredients, directions, yield and a duration held in a datetime attribute.');
  console.log('PASS: a page with class-marked plugin ingredients and instructions (no itemprops, no JSON-LD) still imports both.');
  console.log('PASS: re-importing a saved page offers an update that keeps the same recipe, and Save as a copy still adds a second one; a dish saved from a video is recognised on its creator\'s page and offered the same update.');
  console.log('PASS: current FCC one-time pairing sends the Dishweaver device name without a password, automatically pushes the saved cookbook through legacy endpoints, and clears its pending queue.');
  console.log('PASS: a roundup page lists only its usable recipes, nothing is saved before choosing or after cancelling, and the chosen recipe imports alone with its own cover. Twelve choices scroll inside the pick list with Cancel still inside the viewport. A collection page that publishes a lone step-less Recipe is refused instead of imported.');
} catch (error) {
  const failurePage=browser.contexts().flatMap(context=>context.pages()).filter(value=>!value.isClosed()).at(-1)||page;
  if (failurePage) { await failurePage.screenshot({path:join(output,'failure.png'),fullPage:true}); console.error(await failurePage.locator('body').innerText()); }
  throw error;
} finally { await browser.close(); }
