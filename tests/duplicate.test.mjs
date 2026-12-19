import test from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicate, ingredientKey, titleKey } from '../src/lib/duplicate.ts';

const saved = (over = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  createdAt: 10,
  title: 'Skillet Cornbread',
  ingredients: ['1 cup cornmeal', '1 cup all-purpose flour', '1 cup buttermilk', '2 large eggs', '1 teaspoon salt'],
  steps: ['Heat the skillet.', 'Bake until golden.'],
  servings: '8 wedges',
  time: '30 minutes',
  sourceUrl: 'https://www.tiktok.com/@cornbread_cook/video/7400000000000000001',
  platform: 'TikTok',
  creator: 'cornbread_cook',
  image: '',
  sourceText: '',
  ...over,
});

const page = (over = {}) => ({
  title: 'Skillet Cornbread',
  ingredients: ['200 g cornmeal', '200 g all-purpose flour', '240 ml buttermilk', '2 eggs', '1 tsp salt', '4 tbsp butter'],
  steps: ['Heat the skillet.', 'Bake 25 minutes.'],
  servings: '8',
  time: '25 minutes',
  sourceUrl: 'https://cornbread.example/skillet-cornbread',
  platform: 'cornbread.example',
  creator: 'Cornbread Test Kitchen',
  image: '',
  sourceText: '',
  ...over,
});

test('a page import recognises the dish saved from the creator\'s video', () => {
  const match = findDuplicate([saved()], page(), 1);
  assert.ok(match);
  assert.equal(match.reason, 'content');
  assert.equal(match.recipe.id, '11111111-1111-4111-8111-111111111111');
});

test('the same page, even with campaign tags, still matches by link first', () => {
  const savedPage = saved({ platform: 'cornbread.example', sourceUrl: 'https://cornbread.example/skillet-cornbread' });
  const match = findDuplicate([savedPage], page({ sourceUrl: 'https://cornbread.example/skillet-cornbread/?utm_source=instagram' }), 1);
  assert.equal(match?.reason, 'link');
});

test('a dish with the same name but different ingredients is not merged', () => {
  const match = findDuplicate([saved()], page({ ingredients: ['2 cups sugar', '1 cup cocoa', '1 cup milk', '3 eggs', '1 tsp vanilla'] }), 1);
  assert.equal(match, undefined);
});

test('a shared name and half the ingredients are not enough to overwrite a post', () => {
  const match = findDuplicate([saved()], page({ ingredients: ['1 cup cornmeal', '1 cup buttermilk', '2 tbsp honey', '1 cup pecans', '1 tsp cinnamon'] }), 1);
  assert.equal(match, undefined);
});

test('two different recipe sites are left alone', () => {
  const match = findDuplicate([saved({ platform: 'smittenkitchen.com', sourceUrl: 'https://smittenkitchen.com/cornbread/' })], page(), 1);
  assert.equal(match, undefined);
});

test('a video import never replaces a recipe saved from a page', () => {
  const match = findDuplicate([saved({ platform: 'cornbread.example', sourceUrl: 'https://cornbread.example/skillet-cornbread' })], saved({ id: undefined }), 1);
  assert.equal(match, undefined);
});

test('a recipe with no page yet cannot be matched by content alone', () => {
  assert.equal(findDuplicate([saved()], page({ sourceUrl: '' }), 1), undefined);
});

test('a multi-recipe import and an edit are never matched', () => {
  assert.equal(findDuplicate([saved()], page(), 2), undefined);
  assert.equal(findDuplicate([saved()], page({ id: '22222222-2222-4222-8222-222222222222' }), 1), undefined);
});

test('a typed recipe with the same dish is offered the update too', () => {
  const typed = saved({ platform: 'Text', sourceUrl: '', title: 'Skillet Cornbread ' });
  assert.equal(findDuplicate([typed], page(), 1)?.reason, 'content');
});

test('when several saved posts fit, the closest dish is offered whatever the list order', () => {
  const weak = saved({ id: '33333333-3333-4333-8333-333333333333', title: 'Skillet Cornbread', ingredients: ['1 cup cornmeal', '1 cup buttermilk', '1 tbsp honey', '1 cup pecans'] });
  const close = saved({ id: '44444444-4444-4444-8444-444444444444' });
  const draft = page({ ingredients: ['200 g cornmeal', '200 g all-purpose flour', '240 ml buttermilk', '2 large eggs', '1 tsp salt'] });
  assert.equal(findDuplicate([weak, close], draft, 1)?.recipe.id, '44444444-4444-4444-8444-444444444444');
  assert.equal(findDuplicate([close, weak], draft, 1)?.recipe.id, '44444444-4444-4444-8444-444444444444');
});

test('a link match is offered before a dish match', () => {
  const linkedPage = saved({ id: '55555555-5555-4555-8555-555555555555', platform: 'cornbread.example', sourceUrl: 'https://cornbread.example/skillet-cornbread' });
  const match = findDuplicate([saved(), linkedPage], page(), 1);
  assert.equal(match?.reason, 'link');
  assert.equal(match?.recipe.id, '55555555-5555-4555-8555-555555555555');
});

test('amounts, units and brackets do not change an ingredient', () => {
  assert.equal(ingredientKey('200 g spaghetti'), 'spaghetti');
  assert.equal(ingredientKey('7 oz. spaghetti'), 'spaghetti');
  assert.equal(ingredientKey('1 (14 oz) can chopped tomatoes'), 'tomatoes');
  assert.equal(ingredientKey('Salt and pepper, to taste'), 'salt pepper');
});

test('how an ingredient is prepared does not make it a different ingredient', () => {
  assert.equal(ingredientKey('3 tablespoons butter, very soft (see photos)'), ingredientKey('3 tbsp butter'));
  assert.equal(ingredientKey('5 1/2 tablespoons packed brown sugar'), ingredientKey('5 tbsp brown sugar'));
  assert.equal(ingredientKey('3-4 tablespoons chocolate chips or chunks'), ingredientKey('1/4 cup chocolate chips'));
  assert.equal(ingredientKey('granulated sugar for rolling'), 'granulated sugar');
});

test('a real caption and its creator\'s page agree despite site padding', () => {
  const post = saved({ title: 'Two Huge Chocolate Cookies', ingredients: ['3 tablespoons partially melted butter', '5 1/2 tablespoons packed brown sugar', '1 egg yolk', '1/4 teaspoon vanilla', '2 1/2 tablespoons cocoa powder', '4 tablespoons flour', '1/4 teaspoon baking soda', '1/8 teaspoon salt', '1/4 cup chocolate chips'] });
  const pageDish = page({ title: 'Two Huge Double Chocolate Cookies', ingredients: ['3 tablespoons butter, very soft (see photos)', '5 1/2 tablespoons brown sugar', '1 egg yolk', '1/4 teaspoon vanilla', '4 tablespoons flour (37 grams, see note 1)', '2 1/2 tablespoons cocoa powder (15 grams, see note 2)', '1/4 teaspoon baking soda', '1/8 teaspoon salt', '3-4 tablespoons chocolate chips or chunks', 'granulated sugar for rolling'] });
  assert.equal(findDuplicate([post], pageDish, 1)?.reason, 'content');
});

test('titles ignore case, accents, punctuation and sales words', () => {
  assert.equal(titleKey('Easy Chocolate Chip Cookies'), titleKey('The Best Chocolate Chip Cookies!'));
  assert.equal(titleKey('Café Crème Brûlée'), 'cafe creme brulee');
});

test('one extra descriptor word in a name still counts as the same dish', () => {
  const post = saved({ title: 'Two Huge Chocolate Cookies', ingredients: ['3 tablespoons butter', '5 1/2 tablespoons brown sugar', '1 egg yolk', '1/4 teaspoon vanilla', '2 1/2 tablespoons cocoa powder', '4 tablespoons flour', '1/4 teaspoon baking soda', '1/8 teaspoon salt', '1/4 cup choc chips'] });
  const pageDish = page({ title: 'Two Huge Double Chocolate Cookies', ingredients: ['3 tablespoons butter', '5 1/2 tablespoons brown sugar', '1 egg yolk', '1/4 teaspoon vanilla', '4 tablespoons flour', '2 1/2 tablespoons cocoa powder', '1/4 teaspoon baking soda', '1/8 teaspoon salt', '3-4 tablespoons chocolate chips', 'granulated sugar for rolling'] });
  assert.equal(findDuplicate([post], pageDish, 1)?.reason, 'content');
});

test('names that only share a word are not the same dish', () => {
  const curry = saved({ title: 'Chicken Curry', ingredients: ['1 lb chicken', '2 tbsp curry powder', '1 can coconut milk', '1 onion'] });
  const other = page({ title: 'Chickpea Curry', ingredients: ['1 lb chicken', '2 tbsp curry powder', '1 can coconut milk', '1 onion'] });
  assert.equal(findDuplicate([curry], other, 1), undefined);
});

test('accented names still meet their plain spelling', () => {
  const french = saved({ title: 'Café Crème Brûlée', ingredients: ['2 cups cream', '5 egg yolks', '1/2 cup sugar', '1 vanilla bean'] });
  const plainPage = page({ title: 'Cafe Creme Brulee', ingredients: ['480 ml cream', '5 egg yolks', '100 g sugar', '1 vanilla bean'] });
  assert.equal(findDuplicate([french], plainPage, 1)?.reason, 'content');
});
