import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipeShareText } from '../src/lib/share.ts';
import { addToShopping, shoppingText } from '../src/lib/shopping-list.ts';
import { extractCaption } from '../src/lib/extract.ts';
import { sampleCaption } from '../src/lib/recipe.ts';

test('a shared recipe is readable and keeps its source credit', () => {
  const recipe = { ...extractCaption(sampleCaption), creator: 'paisleystokes', platform: 'TikTok', sourceUrl: 'https://www.tiktok.com/@paisleystokes/video/7692139058302045470' };
  const text = recipeShareText(recipe);
  assert.match(text, /^Lemon & garlic pasta\nServes 2 · 15 minutes\nTikTok · @paisleystokes\nhttps:\/\/www\.tiktok\.com/);
  assert.match(text, /\n\nIngredients\n- 200 g spaghetti/);
  assert.match(text, /\n\nMethod\n1\. Cook spaghetti/);
});

test('empty metadata leaves no blank lines behind', () => {
  const text = recipeShareText({ title: 'Toast', servings: '', time: '', creator: '', platform: 'Text', sourceUrl: '', ingredients: ['2 slices bread'], steps: ['Toast the bread.'] });
  assert.equal(text, 'Toast\n\nIngredients\n- 2 slices bread\n\nMethod\n1. Toast the bread.');
});
test('sharing a partial audio recipe keeps its warning visible', () => {
  const text=recipeShareText({...extractCaption(sampleCaption),extractionStatus:'partial',extractionWarnings:['The last part of the audio was not read.']});
  assert.match(text,/Partial extraction/);
  assert.match(text,/last part of the audio was not read/);
});

test('adding a recipe twice does not repeat its ingredients', () => {
  const once = addToShopping([], 'Omelette', ['2 eggs', 'Salt', '']);
  assert.equal(once.length, 2);
  assert.deepEqual(addToShopping(once, 'Omelette', ['2 eggs', 'Salt']).length, 2);
  const other = addToShopping(once, 'Pancakes', ['2 eggs', '1 cup milk']);
  assert.deepEqual(other.map(item => item.text), ['2 eggs', 'Salt', '1 cup milk']);
  assert.equal(other[0].recipe, 'Omelette');
  assert.equal(other[2].recipe, 'Pancakes');
});

test('the shopping list text groups open items by recipe and skips ticked ones', () => {
  const items = addToShopping([], 'Omelette', ['2 eggs', 'Salt']);
  const ticked = items.map((item, index) => index === 1 ? { ...item, done: true } : item);
  const text = shoppingText(ticked);
  assert.equal(text, 'Shopping list\n\nOmelette\n- 2 eggs');
  assert.equal(shoppingText(ticked.map(item => ({ ...item, done: true }))), '');
});
