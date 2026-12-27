import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server=process.env.REELCIPE_TEST_ORIGIN?null:await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false}});
await server?.listen();
const origin=process.env.REELCIPE_TEST_ORIGIN||`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({channel:process.env.REELCIPE_TEST_BROWSER||'chrome',headless:true,args:['--no-sandbox']});
try {
  const context=await browser.newContext({viewport:{width:320,height:760}});
  await context.addInitScript(()=>{
    window.androidBridge={};
    window.calls=[];window.listeners={};window.nano='unavailable';
    window.qwen={status:'downloadable',phase:'idle',totalBytes:1117320736,downloadedBytes:0,device:'S24 Ultra (test double)',model:'Qwen2.5'};
    window.answer={title:'Egg toast',servings:'1',time:'2 minutes',ingredients:['1 egg','1 slice bread'],steps:['Cook the egg for 2 minutes.','Put the egg on the bread.']};
    window.Capacitor={PluginHeaders:[
      {name:'LocalCookbook',methods:['list','readSyncChanges','fccStatus','readSharedText','aiStatus','qwenStatus','downloadQwen','cancelQwen','removeQwen','analyzeQwenRecipe','analyzeRecipe','cancelAi','speechStatus','removeListener'].map(name=>({name,rtype:'promise'})).concat([{name:'addListener',rtype:'callback'}])},
      {name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}
    ],nativeCallback:(plugin,method,options,callback)=>{window.listeners[options?.eventName]=callback;return Promise.resolve('listener');},nativePromise:async(plugin,method,options)=>{
      window.calls.push({method,options});
      if(method==='list')return {recipes:[]};
      if(method==='readSyncChanges')return {changes:[]};
      if(method==='fccStatus')return {configured:false,connected:false};
      if(method==='readSharedText')return {text:''};
      if(method==='aiStatus')return {status:window.nano,device:'S24 Ultra (test double)',model:'Gemini Nano'};
      if(method==='qwenStatus')return window.qwen;
      if(method==='speechStatus')return {status:'unavailable'};
      if(method==='downloadQwen')return new Promise((resolve,reject)=>{window.transfer={resolve:()=>{window.qwen.status='available';window.qwen.downloadedBytes=window.qwen.totalBytes;resolve({...window.qwen});},reject};});
      if(method==='cancelQwen'){window.transfer?.reject(new Error('Qwen was interrupted.'));window.transfer=null;return {};}
      if(method==='removeQwen'){window.qwen.status='downloadable';window.qwen.downloadedBytes=0;return {...window.qwen};}
      if(method==='analyzeQwenRecipe'||method==='analyzeRecipe')return {json:JSON.stringify(window.answer)};
      return {};
    }};
  });
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  const region=page.getByRole('region',{name:'Qwen fallback',exact:true});
  const toggle=page.getByRole('switch',{name:'Automatic analysis'});
  await region.getByText('Qwen model download needed',{exact:true}).waitFor();
  assert.equal(await toggle.isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='downloadQwen').length),0);
  await region.getByRole('button',{name:'Download Qwen (1.12 GB)',exact:true}).click();
  await page.waitForFunction(()=>!!window.transfer);
  await page.evaluate(()=>{window.qwen.downloadedBytes=500000000;window.listeners.qwenDownload({totalBytes:1117320736,downloadedBytes:500000000,complete:false,phase:'downloading'});});
  await region.getByRole('progressbar',{name:'Qwen model download'}).waitFor();
  assert.equal(await toggle.isChecked(),false);
  await region.getByRole('button',{name:'Cancel Qwen',exact:true}).click();
  await region.getByRole('alert').getByText('Qwen was interrupted.',{exact:true}).waitFor();
  await region.getByRole('button',{name:'Resume Qwen download',exact:true}).click();
  await page.waitForFunction(()=>!!window.transfer);
  await page.evaluate(()=>window.listeners.qwenDownload({totalBytes:1117320736,downloadedBytes:1117320736,complete:false,phase:'verifying'}));
  await region.getByText('Verifying Qwen download…',{exact:true}).waitFor();
  assert.equal(await toggle.isDisabled(),true);
  await page.evaluate(()=>window.transfer.resolve());
  await region.getByText('Qwen installed and ready',{exact:true}).waitFor();
  assert.equal(await toggle.isChecked(),false);
  await region.getByRole('button',{name:'Test Qwen',exact:true}).click();
  await region.getByText('Qwen recipe test passed on this phone. No recipe was saved.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='analyzeRecipe').length),0);
  await toggle.check();
  assert.equal(await page.evaluate(()=>localStorage.getItem('reelcipe-phone-ai')),'enabled');
  assert.equal(await page.getByRole('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  // Exercise the actual shared dispatcher and grounding; these are native doubles, not inference.
  const result=await page.evaluate(async()=>{
    const {analyzeOnDevice}=await import('/src/lib/on-device-ai.ts');
    const sourceText='Egg toast\nIngredients\n1 egg\n1 slice bread\nInstructions\nCook the egg for 2 minutes.\nPut the egg on the bread.';
    window.draft={title:'Untitled recipe',servings:'',time:'',ingredients:[],steps:[],sourceText,platform:'Text',sourceUrl:'',creator:'',image:''};
    return analyzeOnDevice(window.draft);
  });
  assert.match(result.method,/on-device Qwen2.5/);assert.equal(result.ingredients.length,2);assert.equal(result.servings,'');
  await page.evaluate(()=>{window.answer.ingredients=['500 grams imaginary flour'];});
  await region.getByRole('button',{name:'Test Qwen',exact:true}).click();
  await region.getByRole('alert').getByText(/weren't in the source/).waitFor();
  await region.getByRole('button',{name:'Remove Qwen model',exact:true}).click();
  await region.getByText('Qwen model download needed',{exact:true}).waitFor();
  await toggle.uncheck();assert.equal(await toggle.isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='save').length),0);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Phone AI settings',exact:true}).click();
  await region.getByRole('button',{name:'Download Qwen (1.12 GB)',exact:true}).click();
  await page.waitForFunction(()=>!!window.transfer);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.calls.filter(c=>c.method==='cancelQwen').length===2);
  assert.deepEqual(errors,[]);
  console.log('PASS: Qwen explicit download/progress/verification/cancel/resume, local test, automatic opt-in, fallback provenance, hallucination rejection, removal, 320px layout and close cleanup. Native doubles do not prove inference.');
  await context.close();
} finally {await browser.close();await server?.close();}
