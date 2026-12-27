import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftFromAiResponse } from '../src/lib/ai-recipe.ts';
import { missingIngredientsWarning, missingStepsWarning } from '../src/lib/recipe-warnings.ts';

const sourceText = 'Bean brownies\nBlend one can black beans, two eggs, three tablespoons cocoa powder, a quarter cup raw honey and a teaspoon vanilla.\nPour into a baking pan. Bake for twenty minutes until the top cracks.';
const original = { title:'Untitled recipe',ingredients:[],steps:[],time:'',servings:'',sourceText,sourceUrl:'https://www.facebook.com/reel/1086847237377266',platform:'Facebook',creator:'Creator',image:'',warnings:['Only video text was read.'] };
const response = { title:'Bean brownies',servings:'',time:'twenty minutes',ingredients:['one can black beans','two eggs','three tablespoons cocoa powder','a quarter cup raw honey','a teaspoon vanilla'],steps:['Blend one can black beans, two eggs, three tablespoons cocoa powder, a quarter cup raw honey and a teaspoon vanilla.','Pour into a baking pan.','Bake for twenty minutes until the top cracks.'] };

test('phone AI accepts only bounded source excerpts and keeps provenance', () => {
  const result = draftFromAiResponse(JSON.stringify(response),original);
  assert.equal(result.title,'Bean brownies');
  assert.equal(result.time,'twenty minutes');
  assert.equal(result.servings,'');
  assert.deepEqual(result.ingredients,response.ingredients);
  assert.deepEqual(result.steps,response.steps);
  for (const key of ['sourceText','sourceUrl','platform','creator']) assert.equal(result[key],original[key]);
  assert.equal(original.ingredients.length,0);
  assert.match(result.warnings.join(' '),/Recognition errors/);
});

test('Qwen uses the same source grounding and reports its actual provider', () => {
  const result = draftFromAiResponse(JSON.stringify(response),original,'qwen');
  assert.match(result.method,/on-device Qwen2.5/);
  assert.doesNotMatch(result.method,/Gemini Nano/);
  assert.throws(()=>draftFromAiResponse(JSON.stringify({...response,ingredients:['a cup of imaginary sugar']}),original,'qwen'),/weren't in the source/);
});

test('an ingredient quantity is not a serving count, even when it is a literal source excerpt', () => {
  const sourceText='Egg toast\nIngredients\n1 egg\n1 slice bread\nInstructions\nCook the egg for 2 minutes.\nPut the egg on the bread.';
  const json=JSON.stringify({title:'Egg toast',servings:'1',time:'2 minutes',ingredients:['1 egg','1 slice bread'],steps:['Cook the egg for 2 minutes.','Put the egg on the bread.']});
  for(const engine of ['qwen','nano']) {
    const result=draftFromAiResponse(json,{...original,sourceText},engine);
    assert.equal(result.servings,''); assert.equal(result.ingredients.length,2);
    assert.equal(draftFromAiResponse(json,{...original,sourceText,servings:'My reviewed portion'},engine).servings,'My reviewed portion');
  }
  const explicit=sourceText+'\nServings: 1';
  assert.equal(draftFromAiResponse(json,{...original,sourceText:explicit},'qwen').servings,'1');
});

test('invented amounts, temperatures, servings and names are rejected', () => {
  for (const change of [{ingredients:['2 cans black beans']},{steps:['Bake at 350 degrees for twenty minutes.']},{servings:'8'},{title:'Healthy chocolate fudge'},{time:'25 minutes'}]) assert.throws(()=>draftFromAiResponse(JSON.stringify({...response,...change}),original),/weren't in the source/);
});

test('existing complete fields and manual edits are not replaced', () => {
  const edited = {...original,title:'My reviewed brownies',time:'Reviewed time',servings:'My serving note',ingredients:['Reviewed amount'],steps:['Reviewed step']};
  const result = draftFromAiResponse(JSON.stringify(response),edited);
  for (const key of ['title','time','servings','ingredients','steps']) assert.deepEqual(result[key],edited[key]);
});

test('cooking alternatives remain exact and no total is calculated', () => {
  const text = 'Pierogi casserole\nIngredients\n1 package pierogi\nInstructions\nCook for 4-5 hrs on high, 2-3 hrs on low.';
  const result = draftFromAiResponse(JSON.stringify({title:'Pierogi casserole',servings:'',time:'4-5 hrs on high, 2-3 hrs on low',ingredients:['1 package pierogi'],steps:['Cook for 4-5 hrs on high, 2-3 hrs on low.']}),{...original,sourceText:text});
  assert.equal(result.time,'4-5 hrs on high, 2-3 hrs on low');
});

test('whitespace normalization and deduplication do not alter quantities', () => {
  const result = draftFromAiResponse('```json\n'+JSON.stringify({...response,ingredients:['one can\nblack beans','one can black beans']})+'\n```',original);
  assert.deepEqual(result.ingredients,['one can black beans']);
});

test('bad JSON, wrong types, extra keys, oversized and empty results are rejected', () => {
  for (const value of ['not JSON','{}',JSON.stringify({...response,sourceUrl:'https://evil.test'}),JSON.stringify({...response,ingredients:[1]}),JSON.stringify({...response,steps:['']}),JSON.stringify({...response,ingredients:Array(81).fill('two eggs')}),'x'.repeat(24001),JSON.stringify({...response,ingredients:[],steps:[]})]) assert.throws(()=>draftFromAiResponse(value,original));
  assert.throws(()=>draftFromAiResponse(JSON.stringify(response),{...original,sourceText:''}));
  assert.throws(()=>draftFromAiResponse(JSON.stringify(response),{...original,sourceText:'x'.repeat(12001)}));
});

test('partial results leave missing steps blank and source is never mutated', () => {
  const result = draftFromAiResponse(JSON.stringify({...response,steps:[],time:''}),original);
  assert.deepEqual(result.steps,[]);
  assert.equal(result.time,'');
  assert.equal(result.sourceText,sourceText);
});

test('successful AI extraction clears stale missing-field warnings shown in phone screenshots', () => {
  const before={...original,warnings:[missingIngredientsWarning,missingStepsWarning,'Slide text recognition may misread amounts.']};
  const result=draftFromAiResponse(JSON.stringify(response),before);
  assert.equal(result.warnings.includes(missingIngredientsWarning),false);
  assert.equal(result.warnings.includes(missingStepsWarning),false);
  assert.equal(result.warnings.includes('Slide text recognition may misread amounts.'),true);
  const repeated=draftFromAiResponse(JSON.stringify(response),result);
  assert.equal(repeated.warnings.filter(warning=>warning.startsWith('Phone AI selected')).length,1);
  assert.equal(before.warnings.includes(missingIngredientsWarning),true);
});
