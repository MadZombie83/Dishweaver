import { installNativeJournalMock } from "./helpers/native-journal.mjs";
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.REELCIPE_TEST_ORIGIN || 'http://127.0.0.1:5174';
const output = process.env.REELCIPE_TEST_OUTPUT || 'test-results';
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true,channel:process.env.REELCIPE_TEST_BROWSER || 'chrome'});
const source='https://www.tiktok.com/@cook/video/7690383268289481997';
const recipe={title:'Milk pudding',ingredients:['2 eggs','1 cup milk'],steps:['Stir and cook for 2 minutes.'],servings:'2',time:'2 minutes',sourceUrl:'',platform:'Text',creator:'',image:'',sourceText:''};
const recoveryKey='reelcipe-unfinished-recipe-v1';
const tortillaExample=JSON.parse(await readFile(new URL('./fixtures/tiktok-examples.json',import.meta.url),'utf8')).find(example=>example.groupedIngredients);
const errors=[];
let page;
async function ready(target) { await target.getByText('Opening your cookbook...').waitFor({state:'hidden'}); }
async function storedRecovery(target) { return target.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),recoveryKey); }
async function nativeContext(speech, setup={}) {
  const context=await browser.newContext({viewport:{width:412,height:915}});
  await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await context.addInitScript(installNativeJournalMock);
  await context.addInitScript(({speech,setup,source})=>{
    window.androidBridge={};
    window.testCalls=[];
    if(setup.aiEnabled)localStorage.setItem('reelcipe-phone-ai','enabled');
    window.testAiJson=setup.aiJson||'';window.testAiFailure=setup.aiFailure||'';
    const post={id:'7690383268289481997',desc:setup.caption??'Milk pudding',author:{uniqueId:'cook'},video:{duration:60,downloadAddr:'https://v16.tiktokcdn.com/test.mp4?signed=temporary'}};
    const html='<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'+JSON.stringify({__DEFAULT_SCOPE__:{'webapp.video-detail':{itemInfo:{itemStruct:post}}}})+'</script>';
    window.Capacitor={
      PluginHeaders:[
        {name:'LocalCookbook',methods:['readSyncChanges','trackSyncChanges','acknowledgeSyncChanges','list','save','readSharedText','fetchSource','fetchCoverImage','scanVideo','readPublicPost','readPostImages','transcribeMedia','exportBackup','requestSpeechPermission','aiStatus','analyzeRecipe','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
        {name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]},
      ],
      nativeCallback:()=>Promise.resolve('test-listener'),
      nativePromise:async(plugin,method,options)=>{
        window.testCalls.push({method,options});
        const journal = window.testJournalCall(method, options, JSON.parse(localStorage.getItem("test-native-recipes") || "[]"));
        if (journal.handled) return journal.value;
        if(method==='list')return {recipes:JSON.parse(localStorage.getItem('test-native-recipes')||'[]')};
        if(method==='save'){
          const rows=JSON.parse(localStorage.getItem('test-native-recipes')||'[]');
          const at=rows.findIndex(row=>row.id===options.recipe.id);
          if(at>=0)rows[at]=options.recipe;else rows.push(options.recipe);
          localStorage.setItem('test-native-recipes',JSON.stringify(rows));
          return {recipe:options.recipe};
        }
        if(method==='readSharedText')return {text:setup.sharedText||''};
        if(method==='fetchSource'){
          if(setup.holdFetch)await new Promise(()=>{});
          return {html,finalUrl:source};
        }
        if(method==='fetchCoverImage')return {cover:''};
        if(method==='readPublicPost')return {text:setup.publicCaption??setup.caption??'Milk pudding',method:'caption',sourceUrl:source};
        if(method==='aiStatus')return {status:'available'};
        if(method==='analyzeRecipe'){if(window.testAiFailure)throw new Error(window.testAiFailure);return {json:window.testAiJson};}
        if(method==='transcribeMedia')return speech;
        if(method==='requestSpeechPermission')return {granted:true};
        if(method==='exportBackup'){window.testBackup=options.content;return {};}
        return {};
      },
    };
  },{speech,setup,source});
  return context;
}
try {
  const context=await browser.newContext({viewport:{width:412,height:915}});
  await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.evaluate(async recipe=>{await (await import('/src/lib/local-store.ts')).saveRecipe(recipe);},recipe);
  await page.reload();await ready(page);
  await page.getByRole('button',{name:/Milk pudding/}).click();
  let dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'2×',exact:true}).click();
  await dialog.getByRole('button',{name:'Shopping list',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('reelcipe-shopping-list')).map(item=>item.text)),['4 eggs','2 cup milk']);
  await dialog.getByRole('button',{name:'Edit recipe',exact:true}).click();
  await page.getByLabel('Recipe name',{exact:true}).fill('My unfinished pudding');
  await page.getByLabel('Ingredients (one per line)').fill('4 eggs\n2 cups milk\n');
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'null')?.draft.title==='My unfinished pudding',recoveryKey);
  await page.reload();await ready(page);
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'My unfinished pudding');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'4 eggs\n2 cups milk\n');
  assert.equal(await page.evaluate(async()=> (await (await import('/src/lib/local-store.ts')).listLibrary()).recipes[0].title),'Milk pudding');
  await page.screenshot({path:join(output,'recovered-edit.png'),animations:'disabled'});
  await page.getByRole('button',{name:'Save recipe',exact:true}).click();
  await page.waitForFunction(key=>localStorage.getItem(key)===null,recoveryKey);
  await page.reload();await ready(page);
  assert.equal(await page.getByRole('dialog').count(),0);
  await page.getByRole('button',{name:/My unfinished pudding/}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Edit recipe',exact:true}).click();
  await page.getByLabel('Recipe name',{exact:true}).fill('Discard this edit');
  await page.keyboard.press('Escape');
  await page.reload();await ready(page);
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await storedRecovery(page),null);
  console.log('PASS: displayed 2x portions reach shopping; unfinished edits recover automatically; cookbook is untouched until Save; Save and Cancel clear recovery.');

  for(const [name,speech,partial] of [
    ['limit',{transcript:'Use one cup of milk. Stir and cook for twenty minutes.',completed:true,status:'complete',truncated:true,mode:'advanced'},true],
    ['timeout',{transcript:'Use one cup of milk. Stir and cook for twenty minutes.',completed:false,status:'timeout',mode:'advanced'},true],
    ['complete',{transcript:'Use one cup of milk. Stir and cook for twenty minutes.',completed:true,status:'complete',mode:'advanced'},false],
  ]) {
    const testContext=await nativeContext(speech);
    page=await testContext.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await ready(page);
    await page.getByLabel('Recipe link',{exact:true}).fill(source);
    await page.getByRole('button',{name:'Import recipe',exact:true}).click();
    await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
    assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/one cup/);
    assert.match(await page.getByLabel('Instructions (one step per line)').inputValue(),/Stir/);
    if(partial)assert.match(await page.getByRole('dialog').innerText(),/partial transcript|ended before completion/);
    await page.waitForFunction(key=>!!localStorage.getItem(key),recoveryKey);
    assert.doesNotMatch(await page.evaluate(key=>localStorage.getItem(key),recoveryKey),/signed=temporary|audioUrl/);
    await page.getByRole('button',{name:'Save recipe',exact:true}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('test-native-recipes'))[0]);
    assert.equal(saved.extractionStatus,partial?'partial':undefined);
    if(partial) {
      assert.match(await page.getByRole('dialog').innerText(),/Partial extraction/);
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Back up cookbook',exact:true}).click();
      const restored=await page.evaluate(async()=> (await import('/src/lib/local-store.ts')).parseBackup(window.testBackup));
      assert.equal(restored[0].extractionStatus,'partial');
      assert.ok(restored[0].extractionWarnings.length);
    }
    await testContext.close();
    console.log(`PASS: ${name} speech result is labelled and saved ${partial?'partial':'without a false partial warning'}; partial warnings survive backup.`);
  }

  const restartContext=await nativeContext({transcript:'Use one cup of milk. Stir and cook for twenty minutes.',completed:true,status:'complete',mode:'advanced'});
  // Seed process-death state before React mounts. Injecting into a live app and
  // then reloading would correctly flush that app's own current (empty) state.
  await restartContext.addInitScript(({source,key})=>{
    const empty={title:'',ingredients:[],steps:[],servings:'',time:'',sourceUrl:'',platform:'Text',creator:'',image:'',sourceText:''};
    localStorage.setItem(key,JSON.stringify({version:1,savedAt:Date.now(),mode:'import',link:source,caption:'',incoming:'',draft:empty,ingredients:'',steps:'',audioStart:'',audioEnd:'',resumeAudio:false,pendingDrafts:[],pickDrafts:[],batchCount:0,batchIndex:0,saveCopy:false}));
  },{source,key:recoveryKey});
  page=await restartContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await page.getByLabel('Ingredients (one per line)').inputValue(),/one cup/);
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='transcribeMedia').length),1);
  console.log('PASS: an interrupted shared-link import restarts automatically and reaches recipe review without another import tap.');

  const windowContext=await nativeContext({transcript:'',completed:true,status:'complete'});
  await windowContext.addInitScript(({source,key,recipe})=>{
    const draft={...recipe,title:'Keep my edited title',sourceUrl:source,platform:'TikTok',audioPermission:true,audioDurationMs:60000};
    localStorage.setItem(key,JSON.stringify({version:1,savedAt:Date.now(),mode:'review',link:source,caption:'',incoming:'',draft,ingredients:'My edited ingredient\n',steps:'Keep my edited method.\n',audioStart:'0:10',audioEnd:'0:30',resumeAudio:true,pendingDrafts:[{...recipe,title:'Next recipe'}],pickDrafts:[],batchCount:3,batchIndex:2,saveCopy:false}));
  },{source,key:recoveryKey,recipe});
  page=await windowContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.getByRole('group',{name:'Audio time range',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Keep my edited title');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'My edited ingredient\n');
  assert.equal(await page.getByLabel('Instructions (one step per line)').inputValue(),'Keep my edited method.\n');
  assert.equal(await page.getByLabel('Recipe start',{exact:true}).inputValue(),'0:10');
  assert.equal(await page.getByLabel('Recipe end',{exact:true}).inputValue(),'0:30');
  await page.getByText('Recipe 2 of 3',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='fetchSource').length),1);
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='transcribeMedia').length),0,'restoring a window refreshes access without discarding edits or transcribing the wrong range');
  await page.getByRole('button',{name:'Skip recipe',exact:true}).click();
  await page.getByText('Recipe 3 of 3',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Next recipe');
  console.log('PASS: recovery refreshes expired source access, preserves edited text and the chosen audio window, and resumes the remaining recipe batch.');

  const videoFrames=[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\n1 cup milk'},{startMs:5000,text:'Instructions\nMix the ingredients.\nCook for 5 minutes.'}];
  for(const [name,result,partial] of [
    ['no speech permission',{needsPermission:true,videoFrames},false],
    ['no speech model',{needsSetup:true,videoFrames},false],
    ['silent video',{noSpeech:true,completed:true,status:'complete',videoFrames},false],
    ['speech failure',{completed:false,status:'error',message:'Speech failed.',videoFrames},false],
    ['interrupted OCR',{noSpeech:true,completed:true,status:'complete',videoFrames,videoTextIncomplete:true},true],
  ]) {
    const videoContext=await nativeContext(result,{sharedText:source,caption:''});
    page=await videoContext.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await ready(page);
    await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Pancakes');
    assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'2 eggs\n1 cup milk');
    assert.match(await page.getByLabel('Instructions (one step per line)').inputValue(),/Cook for 5 minutes/);
    assert.equal(await page.getByLabel('Time',{exact:true}).inputValue(),'Cook: 5 minutes');
    assert.equal(await page.getByRole('button',{name:'Allow audio access',exact:true}).count(),0,'a complete printed recipe does not require speech permission');
    const calls=await page.evaluate(()=>window.testCalls);
    assert.equal(calls.filter(call=>call.method==='transcribeMedia').length,1);
    assert.equal(calls.find(call=>call.method==='transcribeMedia').options.readVideoText,true);
    assert.equal(calls.some(call=>['scanVideo','scanImages','requestSpeechPermission'].includes(call.method)),false);
    await page.getByRole('button',{name:'Save recipe',exact:true}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('test-native-recipes'))[0]);
    assert.equal(saved.extractionStatus,partial?'partial':undefined);
    await videoContext.close();
    console.log(`PASS: a shared video with ${name} opens a populated printed recipe automatically, with no file choice or typed input.`);
  }
  const partialContext=await nativeContext({needsPermission:true,videoFrames:videoFrames.slice(0,1)},{sharedText:source,caption:''});
  page=await partialContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.getByRole('button',{name:'Allow audio access',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'2 eggs\n1 cup milk');
  assert.equal(await page.getByLabel('Instructions (one step per line)').inputValue(),'');
  console.log('PASS: an incomplete printed recipe keeps its ingredients while speech permission is still needed; no directions are invented.');

  const segments=['Pancakes are first.','Use two eggs.','Mix and cook for five minutes.','Next recipe is chicken soup.','Use eight cups of broth.','Boil and simmer for twenty minutes.'];
  const sectionContext=await nativeContext({completed:true,status:'complete',transcript:segments.join(' '),segments,segmentStartMs:[0,10000,20000,30000,40000,50000],videoFrames:[...videoFrames,{startMs:35000,text:'Chicken soup\nIngredients\n8 cups broth'},{startMs:45000,text:'Instructions\nBoil for 20 minutes.'}]},{sharedText:source,caption:''});
  page=await sectionContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.getByText('Recipe 1 of 2',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Pancakes');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'2 eggs\n1 cup milk');
  assert.doesNotMatch(await page.getByLabel('Instructions (one step per line)').inputValue(),/broth|20 minutes/);
  await page.getByRole('button',{name:'Skip recipe',exact:true}).click();
  await page.getByText('Recipe 2 of 2',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Chicken soup');
  assert.equal(await page.getByLabel('Ingredients (one per line)').inputValue(),'8 cups broth');
  assert.doesNotMatch(await page.getByLabel('Instructions (one step per line)').inputValue(),/Mix|5 minutes/);
  console.log('PASS: detected spoken recipe boundaries assign printed frames to their own dish instead of mixing the two recipes.');

  const groupedIngredients=['3 burrito size flour tortillas','cooking oil','cinnamon sugar','cream cheese frosting'];
  const splitJson=JSON.stringify({title:'',servings:'',time:'',ingredients:groupedIngredients,steps:[]});
  for(const [name,enabled,proposed,count] of [
    ['automatic source-complete split',true,splitJson,4],
    ['omitted last ingredient',true,JSON.stringify({title:'',servings:'',time:'',ingredients:groupedIngredients.slice(0,3),steps:[]}),1],
    ['automatic analysis disabled',false,splitJson,1],
  ]) {
    // The player path also passes through final preparation. An unresolved list
    // must not cause a second automatic inference on the same evidence.
    const groupedContext=await nativeContext({}, {sharedText:source,caption:'',publicCaption:tortillaExample.caption,aiEnabled:enabled,aiJson:proposed});
    page=await groupedContext.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await ready(page);
    await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
    const ingredientText=await page.getByLabel('Ingredients (one per line)').inputValue();
    assert.equal(ingredientText.split('\n').length,count);
    assert.equal(ingredientText.split('\n').join(' '),groupedIngredients.join(' '));
    assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='analyzeRecipe').length),enabled?1:0);
    if(enabled)assert.equal(await page.evaluate(()=>window.testCalls.find(call=>call.method==='analyzeRecipe').options.ingredientText),groupedIngredients.join(' '));
    if(count===4) {
      assert.doesNotMatch(await page.getByRole('dialog').innerText(),/Separate them into individual lines/);
      assert.match(await page.getByRole('dialog').innerText(),/amounts are not specified/);
    }
    await page.getByRole('button',{name:'Save recipe',exact:true}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('test-native-recipes'))[0]);
    assert.equal(saved.ingredients.length,count);
    assert.equal(saved.aiAttemptedFor,undefined,'the transient analysis marker is not a cookbook field');
    await groupedContext.close();
    console.log(`PASS: ${name} preserves the complete real tortilla ingredient text and respects automatic phone-AI preferences.`);
  }
  const retryContext=await nativeContext({}, {sharedText:source,caption:'',publicCaption:tortillaExample.caption,aiEnabled:true,aiFailure:'The phone model is busy.'});
  page=await retryContext.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await ready(page);
  await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
  assert.match(await page.getByRole('dialog').innerText(),/phone model is busy/);
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='analyzeRecipe').length),1);
  await page.waitForFunction(key=>!!JSON.parse(localStorage.getItem(key)||'null')?.draft.aiAttemptedFor,recoveryKey);
  const failedDraft=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).draft,recoveryKey);
  await page.getByLabel('Recipe name',{exact:true}).fill('Reviewed tortilla chips');
  await page.getByLabel('Instructions (one step per line)').fill('Keep my reviewed cooking directions.');
  await page.evaluate(json=>{window.testAiFailure='';window.testAiJson=json;},splitJson);
  await page.getByRole('button',{name:'Analyze recipe on phone',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#recipe-ingredients')?.value.split('\n').length===4);
  assert.equal(await page.getByLabel('Recipe name',{exact:true}).inputValue(),'Reviewed tortilla chips');
  assert.equal(await page.getByLabel('Instructions (one step per line)').inputValue(),'Keep my reviewed cooking directions.');
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='analyzeRecipe').length),2);
  console.log('PASS: a busy phone model is attempted once automatically; explicit retry still works and keeps reviewed title/directions.');
  const newEvidence=await page.evaluate(async draft=>(await import('/src/lib/on-device-ai.ts')).analyzeIncompleteDraft({...draft,sourceText:draft.sourceText+'\nNotes\nServe warm.'}),failedDraft);
  assert.equal(newEvidence.ingredients.length,4);
  assert.notEqual(newEvidence.aiAttemptedFor,failedDraft.aiAttemptedFor);
  assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='analyzeRecipe').length),3);
  console.log('PASS: newly read source evidence permits a fresh automatic analysis after an earlier failure.');

  for(const check of [
    {name:'video supplements a partial ingredient list',caption:'Pancakes\nIngredients\n2 eggs',result:{noSpeech:true,completed:true,status:'complete',videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\n1 cup milk\nInstructions\nMix the ingredients.'}]},ingredients:['2 eggs','1 cup milk'],steps:['Mix the ingredients.']},
    {name:'speech supplements ingredients after OCR filled the method',caption:'Milk pudding\nIngredients\none cup milk',result:{completed:true,status:'complete',mode:'advanced',transcript:'Use one cup flour.',videoFrames:[{startMs:0,text:'Milk pudding\nInstructions\nMix the ingredients.'}]},ingredients:['one cup milk','one cup flour'],steps:['Mix the ingredients.']},
    {name:'a conflicting quantity stays reviewable while new foods are kept',caption:'Pancakes\nIngredients\n3 eggs',result:{noSpeech:true,completed:true,status:'complete',videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\n1 cup milk\nInstructions\nMix the ingredients.'}]},ingredients:['3 eggs','1 cup milk'],steps:['Mix the ingredients.'],partial:true},
    {name:'an anchored method gap is inserted before baking',caption:'Pancakes\nInstructions\nBake for 20 minutes.',result:{noSpeech:true,completed:true,status:'complete',videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\nInstructions\nMix the filling.\nBake for 20 minutes.'}]},ingredients:['2 eggs'],steps:['Mix the filling.','Bake for 20 minutes.']},
    {name:'unplaced directions are retained as evidence without reordering cooking',caption:'Pancakes\nInstructions\nBake for 20 minutes.\nServe warm.',result:{noSpeech:true,completed:true,status:'complete',videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\nInstructions\nMix the filling.'}]},ingredients:['2 eggs'],steps:['Bake for 20 minutes.','Serve warm.'],partial:true},
  ]) {
    const supplementContext=await nativeContext(check.result,{sharedText:source,caption:check.caption});
    page=await supplementContext.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);await ready(page);
    await page.getByRole('heading',{name:'Review your recipe',exact:true}).waitFor();
    assert.deepEqual((await page.getByLabel('Ingredients (one per line)').inputValue()).split('\n'),check.ingredients);
    assert.deepEqual((await page.getByLabel('Instructions (one step per line)').inputValue()).split('\n'),check.steps);
    assert.equal(await page.evaluate(()=>window.testCalls.filter(call=>call.method==='transcribeMedia').length),1);
    await page.getByRole('button',{name:'Save recipe',exact:true}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('test-native-recipes'))[0]);
    assert.equal(saved.extractionStatus,check.partial?'partial':undefined);
    if(check.partial)assert.ok(saved.extractionWarnings.length);
    await supplementContext.close();
    console.log(`PASS: ${check.name}; no recipe text is typed and saved evidence warnings survive.`);
  }
  assert.deepEqual(errors,[]);
} catch(error) {
  if(page&&!page.isClosed())await page.screenshot({path:join(output,'reliability-failure.png'),fullPage:true});
  throw error;
} finally {await browser.close();}
