import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipeWarnings, missingIngredientsWarning, missingStepsWarning, groupedIngredientsWarning } from '../src/lib/recipe-warnings.ts';

test('filled ingredient and instruction fields remove only obsolete missing-field warnings', () => {
  assert.deepEqual(recipeWarnings([missingIngredientsWarning,missingStepsWarning,'OCR may misread amounts.'],['1 egg'],['Cook the egg.']),['OCR may misread amounts.']);
});

test('partial and manually emptied fields still receive the correct warnings', () => {
  assert.deepEqual(recipeWarnings([],['1 egg'],['  ']),[missingStepsWarning]);
  assert.deepEqual(recipeWarnings([],[''],['Cook the egg.']),[missingIngredientsWarning]);
  assert.deepEqual(recipeWarnings([],[],[]),[missingIngredientsWarning,missingStepsWarning]);
});

test('uncertainty warnings stay visible without duplicate copies or mutation', () => {
  const warnings=['OCR may misread amounts.','OCR may misread amounts.',missingStepsWarning];
  assert.deepEqual(recipeWarnings(warnings,['1 egg'],['Cook.']),['OCR may misread amounts.']);
  assert.equal(warnings.length,3);
});

test('separated ingredient lines remove the stale request to split them manually',()=>{
  const grouped='3 burrito size flour tortillas cooking oil cinnamon sugar cream cheese frosting';
  assert.ok(recipeWarnings([groupedIngredientsWarning],[grouped],['Cook.']).includes(groupedIngredientsWarning));
  assert.equal(recipeWarnings([groupedIngredientsWarning],['3 burrito size flour tortillas','cooking oil','cinnamon sugar','cream cheese frosting'],['Cook.']).includes(groupedIngredientsWarning),false);
});
