import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractCaption } from '../src/lib/extract.ts';
import { draftFromAiResponse } from '../src/lib/ai-recipe.ts';
import { hasSourceIngredientGroups, needsAutomaticAnalysis, separateSourceIngredients, analysisSourceKey } from '../src/lib/ingredient-separation.ts';
import { groupedIngredientsWarning, ingredientAmountsWarning } from '../src/lib/recipe-warnings.ts';

const examples=JSON.parse(readFileSync(new URL('./fixtures/tiktok-examples.json',import.meta.url),'utf8'));
const example=examples.find(value=>value.groupedIngredients);
const original=extractCaption(example.caption,{sourceUrl:example.canonical,platform:'TikTok'});
const proposed=['3 burrito size flour tortillas','cooking oil','cinnamon sugar','cream cheese frosting'];
const response={title:'',servings:'',time:'',ingredients:proposed,steps:original.steps};

test('the real tortilla caption needs automatic separation even with ingredients, steps and cooking time',()=>{
  assert.equal(original.ingredients.length,1);
  assert.ok(original.steps.length && original.time);
  assert.equal(hasSourceIngredientGroups(original),true);
  assert.equal(needsAutomaticAnalysis(original),true);
});
test('a valid source-complete partition yields all four ingredients without inventing missing amounts',()=>{
  const result=draftFromAiResponse(JSON.stringify(response),original);
  assert.deepEqual(result.ingredients,proposed);
  assert.equal(result.ingredients.join(' '),original.ingredients[0]);
  assert.deepEqual(result.steps,original.steps);
  for(const key of ['title','time','sourceText','sourceUrl','platform'])assert.equal(result[key],original[key]);
  assert.equal(result.warnings.includes(groupedIngredientsWarning),false);
  assert.equal(result.warnings.includes(ingredientAmountsWarning),true);
  assert.equal(original.ingredients.length,1);
  assert.equal(needsAutomaticAnalysis(result),false);
});
test('omissions, extra ingredients, duplicate words and reordered ingredients cannot replace the list',()=>{
  for(const parts of [proposed.slice(0,3),[...proposed,'salt'],[proposed[1],proposed[0],...proposed.slice(2)],[...proposed,proposed[3]],['3 flour tortillas',...proposed.slice(1)]])assert.equal(separateSourceIngredients(original,parts),null);
});
test('a shorter but source-valid AI selection still cannot drop the last ingredient',()=>{
  const result=draftFromAiResponse(JSON.stringify({...response,ingredients:proposed.slice(0,3)}),original);
  assert.deepEqual(result.ingredients,original.ingredients);
  assert.equal(result.warnings.includes(groupedIngredientsWarning),true);
});
test('amounts added to an unmeasured ingredient are rejected before replacing anything',()=>{
  assert.throws(()=>draftFromAiResponse(JSON.stringify({...response,ingredients:[proposed[0],'1 tbsp cooking oil',...proposed.slice(2)]}),original),/weren't in the source/);
  assert.deepEqual(original.ingredients,[proposed.join(' ')]);
});
test('each original ingredient line remains a boundary and short lines are kept whole',()=>{
  const draft=extractCaption(`Pancakes\nIngredients\n${proposed.join(' ')}\n1 cup milk\nInstructions\nCook for 5 minutes.`);
  assert.deepEqual(separateSourceIngredients(draft,[...proposed,'1 cup milk']),[...proposed,'1 cup milk']);
  assert.equal(separateSourceIngredients(draft,[...proposed.slice(0,3),'cream cheese frosting 1 cup milk']),null);
  assert.equal(separateSourceIngredients(draft,[...proposed,'1 cup','milk']),null);
});
test('manual ingredient changes and manual deletions remain protected even when they are source excerpts',()=>{
  const edited={...original,ingredients:[proposed.slice(0,3).join(' ')]};
  assert.equal(hasSourceIngredientGroups(edited),false);
  assert.deepEqual(draftFromAiResponse(JSON.stringify(response),edited).ingredients,edited.ingredients);
});
test('numeric and written amounts cannot be detached from their food',()=>{
  assert.equal(separateSourceIngredients(original,['3','burrito size flour tortillas',...proposed.slice(1)]),null);
  const text='Ingredients\none cup of chopped cooked chicken meat plus fresh green herbs for serving\nInstructions\nStir and cook for 5 minutes.';
  const draft=extractCaption(text);
  assert.equal(hasSourceIngredientGroups(draft),true);
  assert.equal(separateSourceIngredients(draft,['one cup','of chopped cooked chicken meat plus fresh green herbs for serving']),null);
});
test('whitespace can normalize while words, units and punctuation remain exact',()=>{
  assert.deepEqual(separateSourceIngredients(original,[proposed[0].replace('size flour','size\nflour'),...proposed.slice(1)]),proposed);
  assert.equal(separateSourceIngredients(original,[proposed[0].toUpperCase(),...proposed.slice(1)]),null);
});
test('a long ingredient description is preserved when the model does not propose a split',()=>{
  const draft=extractCaption('Ingredients\n1 large ripe avocado peeled pitted and cut into small cubes for serving\nInstructions\nServe in a bowl.');
  assert.equal(separateSourceIngredients(draft,draft.ingredients),null);
});
test('unchanged, empty and oversized proposals cannot make an accepted partition',()=>{
  for(const parts of [[],original.ingredients,Array(81).fill('cooking oil'),['x'.repeat(601),...proposed]])assert.equal(separateSourceIngredients(original,parts),null);
});

test('automatic-attempt identity changes with new source evidence, even for equal-length text',()=>{
  assert.equal(analysisSourceKey(example.caption),analysisSourceKey(example.caption));
  assert.notEqual(analysisSourceKey('1 cup milk'),analysisSourceKey('2 cup milk'));
  assert.notEqual(analysisSourceKey(example.caption),analysisSourceKey(example.caption+'\nOn-screen text\nCook for 5 minutes.'));
  assert.ok(analysisSourceKey(example.caption).length<80);
});

test('additional source evidence does not erase an unchanged grouped line, while capped lines cannot be repartitioned',()=>{
  const more={...original,sourceText:original.sourceText+'\nIngredients\n1 egg\nInstructions\nCook the egg.'};
  assert.equal(hasSourceIngredientGroups(more),true);
  assert.deepEqual(separateSourceIngredients(more,proposed),proposed);
  assert.equal(hasSourceIngredientGroups({...original,ingredients:['ingredient '.repeat(60).slice(0,600)]}),false);
});
