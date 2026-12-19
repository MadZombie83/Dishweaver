import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortRecipes } from '../src/lib/sort-recipes.ts';
import { recipeSchema, sampleCaption } from '../src/lib/recipe.ts';
import { extractCaption } from '../src/lib/extract.ts';

const recipes = [
  { title: 'banana bread', createdAt: 300, updatedAt: 100, favourite: false },
  { title: 'Apple crumble', createdAt: 100, updatedAt: 300, favourite: true },
  { title: 'carrot cake', createdAt: 200, updatedAt: 200, favourite: false },
];

test('every sort keeps all recipes and orders them as labelled', () => {
  assert.deepEqual(sortRecipes(recipes, 'recent').map(item => item.title), ['Apple crumble', 'carrot cake', 'banana bread']);
  assert.deepEqual(sortRecipes(recipes, 'added').map(item => item.title), ['banana bread', 'carrot cake', 'Apple crumble']);
  assert.deepEqual(sortRecipes(recipes, 'title').map(item => item.title), ['Apple crumble', 'banana bread', 'carrot cake']);
  assert.deepEqual(sortRecipes(recipes, 'favourite').map(item => item.title), ['Apple crumble', 'carrot cake', 'banana bread']);
  assert.equal(sortRecipes(recipes, 'title').length, recipes.length);
  assert.equal(recipes[0].title, 'banana bread', 'the input array is not reordered');
});

test('recipes and old backups without the new fields still parse', () => {
  const recipe = extractCaption(sampleCaption);
  assert.equal(recipeSchema.safeParse(recipe).success, true);
  assert.equal(recipeSchema.safeParse({ ...recipe, favourite: true, rating: 4, cookCount: 2, lastCooked: 1700000000000, notes: 'Less salt' }).success, true);
});

test('out-of-range or wrongly typed cookbook fields are refused', () => {
  const recipe = extractCaption(sampleCaption);
  for (const invalid of [
    { ...recipe, rating: 6 },
    { ...recipe, rating: 2.5 },
    { ...recipe, rating: -1 },
    { ...recipe, favourite: 'yes' },
    { ...recipe, cookCount: -1 },
    { ...recipe, notes: 'x'.repeat(4001) },
  ]) assert.equal(recipeSchema.safeParse(invalid).success, false);
});
