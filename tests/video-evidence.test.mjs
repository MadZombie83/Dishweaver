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

test('a saved-video title frame and separate caption frames keep the name and put captions in instructions',()=>{
  // Frame texts from the real Bread with Nutella Recipe video used for the saved-video test.
  const frames=[
    frame(1000,'Baked Bread with Nutella'),
    frame(5100,'Ingredients\n2 cups bread flour\n1 tsp yeast\n3/4 cup milk\n1 egg\n6g sugar\n2g salt\n30g butter\n3-5 tbsp nutella'),
    frame(15400,'Please watch my other video, baked break with Nutella, on how to make the dough'),
    frame(25700,'cut the dough into six pieces'),
    frame(36000,'put 1/2 tbsp nutella on the center of the pancake'),
    frame(46000,'then begin pinching the edges of the pancake'),
    frame(56000,'roll out dough into an oval shaped pancake'),
    frame(66000,'make a series of small cuts on the pancake'),
    frame(76000,'roll it, then put two sides together'),
    frame(87000,'let the bread dough rest for about 30 minutes'),
    frame(97000,'brush egg on the top of each bread dough then bake for about 18-20 minutes at 350F'),
    frame(103000,'This recipe is wonderful. I recommend it to everyone'),
    frame(108000,'Hope you enjoy it Thank you for watching'),
  ];
  const result=mergeVideoEvidence(blank,{videoFrames:frames});
  assert.equal(result.title,'Baked Bread with Nutella');
  assert.deepEqual(result.ingredients,['2 cups bread flour','1 tsp yeast','3/4 cup milk','1 egg','6g sugar','2g salt','30g butter','3-5 tbsp nutella']);
  assert.deepEqual(result.steps,['cut the dough into six pieces','put 1/2 tbsp nutella on the center of the pancake','then begin pinching the edges of the pancake','roll out dough into an oval shaped pancake','make a series of small cuts on the pancake','roll it, then put two sides together','let the bread dough rest for about 30 minutes','brush egg on the top of each bread dough then bake for about 18-20 minutes at 350F']);
  assert.doesNotMatch([...result.ingredients,...result.steps].join(' '),/watch my other|recommend it|Hope you enjoy/);
  assert.equal(result.extractionStatus,undefined);
  assert.equal(recipeSchema.safeParse(result).success,true);
});

test('a title-only card names a dish that is not in the built-in dish list',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[frame(1000,'Crispy Gnocchi'),frame(2500,'Ingredients\n8 oz gnocchi\n1 tbsp butter'),frame(5000,'Instructions\nPan fry the gnocchi.')]});
  assert.equal(result.title,'Crispy Gnocchi');
  assert.deepEqual(result.ingredients,['8 oz gnocchi','1 tbsp butter']);
  assert.deepEqual(result.steps,['Pan fry the gnocchi.']);
});
