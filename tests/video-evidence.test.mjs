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

test('plain and contrast frame reads restore the full Nutella title and clean amounts',()=>{
  // Captured from the real Bread with Nutella video with VideoFrameReader on the phone.
  const frames=[
    {startMs:1000,text:'Led Bread with Nutella',enhanced:'Lated Beeãd with Nutella'},
    {startMs:2000,text:'ked Bread with Nutella',enhanced:'ked Breha with Nutella'},
    {startMs:5000,text:'Ingredients\n2 cups bread flour\n1 tsp yeast\n3/4cp milk\n1egg\n8g sugar\n2g5alt\n306 butter\n3-5 tbsp nutella',enhanced:'Ingredients\n2 cups bread flour\n1 tsp yeast\n3/4 cup milk\n1egg\n8g sugar\n2g sált\n30g butter\n3-5 tbsp nutella:'},
    {startMs:5409,text:'Ingredients\n2 cups bread flour\n1 tsp yeast\n3/4Cip milk\n1egg\n8g sugar\n2g Salt\n306 butter\n3-5 tbsp nutella',enhanced:'Ingredients\n2 cups bread flour\n1 tsp yeast\n3/4 cup milk\n1 egg,\n8g sugar\n2g salt\n30g butter\n3-5 tbsp nutella'},
    {startMs:10819,text:'Please watch my other video, baked break with Nutella,\non how to make the dough'},
    {startMs:16229,text:'cut the dough into six pieces',enhanced:'Cut the dough into six pieces'},
    {startMs:27049,text:'then roll out each piece into a larger pancake'},
    {startMs:32459,text:'put 1/2 tbsp nutella on the center of the pancake'},
    {startMs:43278,text:'then begin pinching the edges of the pancake'},
    {startMs:48688,text:'roll out dough into an oval shaped pancake'},
    {startMs:59508,text:'make a series of small cuts on the pancake'},
    {startMs:70328,text:'roll it, then put two sides together',enhanced:'roll it,then put two sides together'},
    {startMs:75737,text:'let the bread dough rest for about 30 minutes'},
    {startMs:86557,text:'brush egg on the top of each bread dough\nthen bake for about 18-20 minutes at 350F'},
  ];
  const result=mergeVideoEvidence(blank,{videoFrames:frames});
  assert.equal(result.title,'Baked Bread with Nutella');
  assert.deepEqual(result.ingredients,['2 cups bread flour','1 tsp yeast','3/4 cup milk','1 egg','8g sugar','2g salt','30g butter','3-5 tbsp nutella']);
  assert.deepEqual(result.steps,['cut the dough into six pieces','then roll out each piece into a larger pancake','put 1/2 tbsp nutella on the center of the pancake','then begin pinching the edges of the pancake','roll out dough into an oval shaped pancake','make a series of small cuts on the pancake','roll it, then put two sides together','let the bread dough rest for about 30 minutes','brush egg on the top of each bread dough','then bake for about 18-20 minutes at 350F']);
  assert.equal(result.time,'Steps: 30 minutes; 18-20 minutes');
  assert.equal(result.extractionStatus,undefined);
  assert.equal(recipeSchema.safeParse(result).success,true);
});

test('a title word cut by low contrast is completed from other text in the same video',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(1000,'ed Bread with Nutella'),
    frame(2000,'ked Bread with Nutella'),
    frame(9000,'Please watch my other video, baked break with Nutella, on how to make the dough'),
    frame(12000,'Ingredients\n2 cups bread flour\nInstructions\nBake for 20 minutes.'),
  ]});
  assert.equal(result.title,'Baked Bread with Nutella');
  assert.deepEqual(result.ingredients,['2 cups bread flour']);
  assert.deepEqual(result.steps,['Bake for 20 minutes.']);
  assert.equal(result.extractionStatus,undefined);
});

test('contrast reads clear amount and spacing errors while repeated captions stay single',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(0,'Pancakes\nIngredients\n2cups flour\n1egg\n20 Salt\n306 butter\n8g sugar\nInstructions\nMix well.'),
    {startMs:4000,text:'Pancakes',enhanced:'Ingredients\n2 cups flour\n1 egg\n2g salt\n30g butter\n8g sugar\nInstructions\nMix well.'},
  ]});
  assert.equal(result.title,'Pancakes');
  assert.deepEqual(result.ingredients,['2 cups flour','1 egg','2g salt','30g butter','8g sugar']);
  assert.deepEqual(result.steps,['Mix well.']);
});

test('two complete video readings with different amounts stay reviewable',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(0,'Pancakes\nIngredients\n2 eggs\nInstructions\nMix well.'),
    frame(4000,'Ingredients\n3 eggs'),
  ]});
  assert.deepEqual(result.ingredients,['2 eggs']);
  assert.equal(result.extractionStatus,'partial');
  assert.match(result.extractionWarnings.join(' '),/2 eggs.*3 eggs/);
});

test('a clean contrast reading beats repeated noisy plain readings',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(0,'Bread with Nutella\nIngredients\n20 Salt\n306 butter'),
    frame(1000,'Ingredients\n20 Salt\n306 butter'),
    {startMs:2000,text:'Ingredients\n20 Salt\n306 butter',enhanced:'Ingredients\n2g salt\n30g butter'},
  ]});
  assert.deepEqual(result.ingredients,['2g salt','30g butter']);
});

test('distinct ingredients that share one word stay separate',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(0,'Stir fry\nIngredients\n1 tbsp soy sauce\n1 tbsp hot sauce\n1 cup cream\n1 cup ice cream\nInstructions\nMix well.'),
  ]});
  assert.deepEqual(result.ingredients,['1 tbsp soy sauce','1 tbsp hot sauce','1 cup cream','1 cup ice cream']);
  assert.equal(result.extractionStatus,undefined);
});

test('steps that differ only by a number stay separate',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(0,'Pancakes\nIngredients\n2 eggs\nInstructions\nBake for 20 minutes.\nBake for 25 minutes.\nAdd 2 eggs and mix.\nAdd 3 eggs and mix.'),
  ]});
  assert.deepEqual(result.steps,['Bake for 20 minutes.','Bake for 25 minutes.','Add 2 eggs and mix.','Add 3 eggs and mix.']);
});

test('invalid or oversized contrast text keeps the plain frame reading',()=>{
  const plain=mergeVideoEvidence(blank,{videoFrames:[
    {startMs:0,text:'Pancakes\nIngredients\n2 eggs',enhanced:42},
    frame(1000,'Instructions\nMix well.'),
  ]});
  assert.deepEqual(plain.ingredients,['2 eggs']);
  assert.deepEqual(plain.steps,['Mix well.']);
  assert.equal(plain.extractionStatus,undefined);
  const cut=mergeVideoEvidence(blank,{videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs',enhanced:'x'.repeat(9000)}]});
  assert.deepEqual(cut.ingredients,['2 eggs']);
  assert.equal(cut.extractionStatus,'partial');
});

test('near-identical title variants still cannot mix two different dishes',()=>{
  const result=mergeVideoEvidence(blank,{videoFrames:[
    frame(1000,'ed Bread with Nutella'),
    frame(2000,'ked Bread with Nutella'),
    frame(9000,'Chicken soup\nIngredients\n8 cups broth\nInstructions\nBoil for 20 minutes.'),
  ]});
  assert.deepEqual(result.ingredients,[]);
  assert.deepEqual(result.steps,[]);
  assert.equal(result.extractionStatus,'partial');
  assert.match(result.extractionWarnings.join(' '),/Several recipe titles/);
});
