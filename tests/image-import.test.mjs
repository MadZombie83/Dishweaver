import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftsFromImages, maxImages } from '../src/lib/image-import.ts';
import { recipeSchema } from '../src/lib/recipe.ts';

const cover = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQ==';

test('each readable image becomes its own draft, in the order chosen', () => {
  const drafts = draftsFromImages([
    'Crockpot Pierogi Casserole\nIngredients\n2 packages pierogies\nInstructions\nLayer and cook for 4 hours.',
    'Chicken Casserole\nIngredients\n3 cups chicken\nInstructions\nBake for 25 minutes.',
  ], [cover, '']);
  assert.deepEqual(drafts.map(draft => draft.title), ['Crockpot Pierogi Casserole', 'Chicken Casserole']);
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].image, cover);
  assert.equal(drafts[1].image, '');
  assert.match(drafts[0].warnings.join(' '), /Read from image 1 of 2/);
  assert.match(drafts[1].warnings.join(' '), /Read from image 2 of 2/);
  for (const draft of drafts) assert.equal(recipeSchema.safeParse(draft).success, true);
});

test('a single image keeps its old behaviour and carries its own photo', () => {
  const drafts = draftsFromImages(['Garlic pasta\nIngredients\n200 g pasta\nInstructions\nBoil the pasta.'], [cover]);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].image, cover);
  assert.equal(drafts[0].method, 'on-device image text recognition');
  assert.equal(drafts[0].warnings.some(warning => /Read from image/.test(warning)), false);
  assert.match(drafts[0].warnings.join(' '), /Text was read from one image/);
});

test('unreadable picks are skipped rather than saved as empty drafts', () => {
  const drafts = draftsFromImages(['', '   ', 'Soup\nIngredients\n1 cup stock\nInstructions\nSimmer it.'], ['', '', cover]);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].title, 'Soup');
  assert.equal(drafts[0].image, cover);
  assert.throws(() => draftsFromImages([], []), /No readable text/);
  assert.throws(() => draftsFromImages(['', ''], []), /No readable text/);
});

test('a large batch stays bounded', () => {
  const texts = Array.from({ length: 9 }, (_, index) => `Dish ${index + 1}\nIngredients\n1 cup stock\nInstructions\nSimmer it.`);
  assert.equal(draftsFromImages(texts, texts.map(() => cover)).length, maxImages);
  assert.equal(maxImages, 6);
});
