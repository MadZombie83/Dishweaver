import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeIngredientEvidence, mergeStepEvidence } from '../src/lib/merge-evidence.ts';
import { mergeSpeechTranscript } from '../src/lib/transcript-merge.ts';
import { mergeVideoEvidence } from '../src/lib/video-evidence.ts';

const blank={title:'Pancakes',ingredients:[],steps:[],servings:'',time:'',sourceUrl:'',platform:'Text',creator:'',image:'',sourceText:''};

test('different foods sharing the same amount are retained',()=>{
  const result=mergeIngredientEvidence(['one cup milk'],['one cup flour','one cup sugar'],'audio');
  assert.deepEqual(result.lines,['one cup milk','one cup flour','one cup sugar']);
  assert.equal(result.added,2);
  assert.deepEqual(result.warnings,[]);
});
test('full food names keep sour cream and heavy cream distinct',()=>{
  const result=mergeIngredientEvidence(['1 cup sour cream'],['one cup heavy cream'],'audio');
  assert.equal(result.lines.length,2);
  assert.deepEqual(result.warnings,[]);
});
test('equivalent written amounts and unit aliases do not duplicate ingredients or invent conflicts',()=>{
  for(const [a,b] of [['2 tbsp sugar','two tablespoons of sugar'],['1½ cups milk','one and a half cups of milk'],['½ cup flour','a half cup of flour'],['2 eggs','two eggs'],['3/4 cup sugar','three quarters cup of sugar']]) {
    const result=mergeIngredientEvidence([a],[b],'audio');
    assert.deepEqual(result.lines,[a]);assert.deepEqual(result.warnings,[]);
  }
});
test('different amounts or dimensions preserve the first source and report the discrepancy',()=>{
  for(const line of ['three tablespoons of sugar','two teaspoons of sugar']){
    const result=mergeIngredientEvidence(['2 tbsp sugar'],[line],'audio');
    assert.deepEqual(result.lines,['2 tbsp sugar']);
    assert.match(result.warnings.join(' '),/Ingredient details differ/);
    assert.ok(result.warnings[0].includes(line));
  }
});
test('food names beginning with a number-word prefix do not lose their first letters',()=>{
  const result=mergeIngredientEvidence(['almond milk'],['one cup almond milk'],'audio');
  assert.deepEqual(result.lines,['almond milk']);
  assert.match(result.warnings.join(' '),/almond milk/);
});
test('supplementary ingredient bounds do not silently discard new facts',()=>{
  const existing=Array.from({length:80},(_,i)=>`1 cup food${i}`);
  const result=mergeIngredientEvidence(existing,['1 cup milk'],'video text');
  assert.equal(result.lines.length,80);assert.equal(result.limited,true);assert.equal(result.added,0);
  const unnamed=mergeIngredientEvidence([],['1 cup'],'video text');
  assert.deepEqual(unnamed.lines,[]);assert.match(unnamed.warnings.join(' '),/did not name an ingredient/);
});
test('unresolved grouped ingredients cannot collect duplicate individual foods',()=>{
  const original='3 burrito size flour tortillas cooking oil cinnamon sugar cream cheese frosting';
  const result=mergeIngredientEvidence([original],['cooking oil','cream cheese frosting'],'video text');
  assert.deepEqual(result.lines,[original]);assert.match(result.warnings.join(' '),/groups several foods/);
});
test('recognized steps can fill a gap in an existing method without moving its steps',()=>{
  const result=mergeStepEvidence(['Bake for 20 minutes.'],['Mix the filling.','Bake for 20 minutes.'],'video text');
  assert.deepEqual(result.lines,['Mix the filling.','Bake for 20 minutes.']);assert.equal(result.added,1);
  assert.deepEqual(result.warnings,[]);
});
test('ambiguous or contradictory step order is reported instead of appending preparation after cooking',()=>{
  for(const incoming of [['Mix the filling.'],['Serve warm.','Bake for 20 minutes.']]){
    const result=mergeStepEvidence(['Bake for 20 minutes.','Serve warm.'],incoming,'audio');
    assert.deepEqual(result.lines,['Bake for 20 minutes.','Serve warm.']);
    assert.match(result.warnings.join(' '),/could not be placed in order/);
  }
});
test('intentional repeated method steps are retained and shorter source sequences do not erase steps',()=>{
  const repeat=['Stir the filling.','Cook for 2 minutes.','Stir the filling.'];
  assert.deepEqual(mergeStepEvidence([],repeat,'audio').lines,repeat);
  assert.deepEqual(mergeStepEvidence(repeat,['Stir the filling.','Cook for 2 minutes.'],'audio').lines,repeat);
});
test('video text supplements a partial caption instead of treating one ingredient as a full list',()=>{
  const result=mergeVideoEvidence({...blank,ingredients:['2 eggs']},{videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\n1 cup milk\nInstructions\nMix the ingredients.'}]});
  assert.deepEqual(result.ingredients,['2 eggs','1 cup milk']);
  assert.deepEqual(result.steps,['Mix the ingredients.']);
  assert.equal(result.extractionStatus,undefined);
});
test('speech can add ingredients after video text filled the missing method',()=>{
  const printed={...blank,ingredients:['one cup milk'],steps:['Mix the ingredients.']};
  const supplemented=mergeSpeechTranscript(printed,'Use one cup flour. Mix the ingredients.','advanced',true);
  assert.deepEqual(supplemented.ingredients,['one cup milk','one cup flour']);
  assert.deepEqual(supplemented.steps,printed.steps);
  assert.equal(supplemented.extractionStatus,undefined);
  assert.deepEqual(mergeSpeechTranscript(printed,'Use one cup flour.','advanced').ingredients,printed.ingredients);
});
test('video amount conflicts remain attached to saved partial metadata',()=>{
  const result=mergeVideoEvidence({...blank,ingredients:['3 eggs']},{videoFrames:[{startMs:0,text:'Pancakes\nIngredients\n2 eggs\n1 cup milk\nInstructions\nMix the ingredients.'}]});
  assert.deepEqual(result.ingredients,['3 eggs','1 cup milk']);
  assert.equal(result.extractionStatus,'partial');
  assert.match(result.extractionWarnings.join(' '),/3 eggs.*2 eggs/);
});
