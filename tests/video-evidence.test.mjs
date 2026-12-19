import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeVideoEvidence, withCookingTime } from '../src/lib/video-evidence.ts';
import { recipeSchema } from '../src/lib/recipe.ts';

const blank={title:'Untitled recipe',ingredients:[],steps:[],servings:'',time:'',sourceUrl:'https://www.tiktok.com/@cook/video/7690383268289481997',platform:'TikTok',creator:'cook',image:'',sourceText:''};
const frame=(startMs,text)=>({startMs,text});
const ingredients='Pancakes\nIngredients\n2 eggs\n1 cup milk';
const method='Instructions\nMix the ingredients.\nCook for 5 minutes.';

test('opening title, later ingredients and later directions become a usable recipe without typed input',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(0,'Pancakes'),frame(2000,ingredients),frame(5000,method)]});
  assert.equal(result.title,'Pancakes');
  assert.deepEqual(result.ingredients,['2 eggs','1 cup milk']);
  assert.deepEqual(result.steps,['Mix the ingredients.','Cook for 5 minutes.']);
  assert.equal(result.time,'Cook: 5 minutes');
  assert.equal(result.creator,'cook');
  assert.equal(result.sourceUrl,blank.sourceUrl);
  assert.equal(recipeSchema.safeParse(result).success,true);
  assert.match(result.sourceText,/On-screen video text/);
});

test('repeated ingredient frames after directions keep their own headings and do not become steps',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(0,ingredients),frame(4000,method),frame(8000,ingredients)]});
  assert.deepEqual(result.ingredients,['2 eggs','1 cup milk']);
  assert.equal(result.steps.length,2);
  assert.doesNotMatch(result.steps.join(' '),/2 eggs/);
});

test('existing caption ingredients and instructions are protected from OCR differences',()=>{
  const existing={...blank,title:'My pancakes',ingredients:['3 eggs'],steps:['Cook the caption recipe.'],time:'20 minutes'};
  const result=mergeVideoEvidence(existing,{videoFrames:[frame(0,ingredients),frame(4000,method)]});
  assert.deepEqual(result.ingredients,existing.ingredients);
  assert.deepEqual(result.steps,existing.steps);
  assert.equal(result.title,existing.title);
  assert.equal(result.time,'20 minutes');
});

test('a chosen window and spoken recipe sections use only frames within their own absolute times',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(0,'Chicken soup\nIngredients\n8 cups broth'),frame(12000,ingredients),frame(16000,method),frame(20000,'Brownies\nIngredients\n4 cups sugar')]},{startMs:10000,endMs:20000});
  assert.equal(result.title,'Pancakes');
  assert.deepEqual(result.ingredients,['2 eggs','1 cup milk']);
  assert.doesNotMatch(result.sourceText,/broth|sugar/);
});

test('unbounded video recipe titles do not mix different dishes into one ingredient list',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(0,ingredients),frame(5000,'Chicken soup\nIngredients\n8 cups broth\nInstructions\nBoil for 20 minutes.')]});
  assert.deepEqual(result.ingredients,[]);
  assert.deepEqual(result.steps,[]);
  assert.equal(result.extractionStatus,'partial');
  assert.match(result.extractionWarnings.join(' '),/Several recipe titles/);
});

test('an interrupted OCR read keeps recognized evidence with a persistent partial warning',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(0,ingredients),frame(5000,method)],videoTextIncomplete:true});
  assert.equal(result.extractionStatus,'partial');
  assert.deepEqual(result.ingredients,['2 eggs','1 cup milk']);
  assert.ok(recipeSchema.parse(result).extractionWarnings.length);
});

test('OCR output and source storage limits are explicit, and invalid frame timestamps are ignored',()=>{
  const result=mergeVideoEvidence({...blank,sourceText:'caption '.repeat(2990)},{videoFrames:[frame(-1,'Wrong chicken\nIngredients\n9 eggs'),frame(0,ingredients),frame(5000,method)]});
  assert.equal(result.title,'Pancakes');
  assert.equal(result.extractionStatus,'partial');
  assert.ok(result.sourceText.length<=24000);
  const oversized=mergeVideoEvidence(blank,{videoFrames:[frame(0,'x'.repeat(8001))]});
  assert.equal(oversized.extractionStatus,'partial');
  assert.deepEqual(oversized.ingredients,[]);
});

test('silent cooking actions yield no invented ingredients and spoken steps supply a real cooking time',()=>{
  const noText=mergeVideoEvidence(blank,{videoFrames:[]});
  assert.deepEqual(noText,blank);
  const timed=withCookingTime({...blank,steps:['Bake for 25 minutes.']});
  assert.equal(timed.time,'Bake: 25 minutes');
  assert.deepEqual(timed.ingredients,[]);
});
