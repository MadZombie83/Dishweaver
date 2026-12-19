import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate } from '../src/lib/paginate.ts';

const recipes = Array.from({ length: 14 }, (_, index) => `recipe-${index + 1}`);

test('each page holds at most six recipes', () => {
  const first = paginate(recipes, 1, 6);
  assert.deepEqual(first.items, recipes.slice(0, 6));
  assert.equal(first.pageCount, 3);
  assert.deepEqual(paginate(recipes, 3, 6).items, ['recipe-13', 'recipe-14']);
});

test('a page past either end clamps to a page that exists', () => {
  assert.equal(paginate(recipes, 9, 6).page, 3);
  assert.equal(paginate(recipes, -4, 6).page, 1);
  const single = paginate(recipes, 2, 0);
  assert.equal(single.pageCount, 14);
  assert.deepEqual(single.items, ['recipe-2']);
});

test('an empty cookbook still reports one empty page', () => {
  const empty = paginate([], 2, 6);
  assert.deepEqual(empty.items, []);
  assert.deepEqual([empty.page, empty.pageCount], [1, 1]);
});
