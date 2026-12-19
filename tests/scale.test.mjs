import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatQuantity, scaleIngredients, scaleLabel, scaleLine } from '../src/lib/scale.ts';

test('quantities double, halve and keep fractions readable', () => {
  assert.equal(scaleLine('200 g spaghetti', 2).text, '400 g spaghetti');
  assert.equal(scaleLine('2 tbsp olive oil', 0.5).text, '1 tbsp olive oil');
  assert.equal(scaleLine('1/2 tsp salt', 4).text, '2 tsp salt');
  assert.equal(scaleLine('1 1/2 cups milk', 2).text, '3 cups milk');
  assert.equal(scaleLine('1½ cups flour', 3).text, '4½ cups flour');
  assert.equal(formatQuantity(0.5), '½');
  assert.equal(scaleLabel(0.5), '½×');
});

test('ranges and hyphenated weights scale both ends', () => {
  assert.equal(scaleLine('2-3 cloves garlic', 2).text, '4-6 cloves garlic');
  assert.equal(scaleLine('2 - 3 tbsp honey', 2).text, '4 - 6 tbsp honey');
  assert.equal(scaleLine('1-pound ground beef', 2).text, '2-pound ground beef');
});

test('lines without a leading amount stay exactly as written and say so', () => {
  for (const line of ['Salt, to taste', 'Black pepper', 'Parmesan, grated']) {
    assert.deepEqual(scaleLine(line, 2), { text: line, scaled: false });
  }
  assert.equal(scaleLine('200 g rice', 1).text, '200 g rice');
  assert.equal(scaleLine('0 g sweetener', 2).scaled, false);
  assert.equal(scaleLine('200 g rice', 0).text, '200 g rice');
});

test('every ingredient is returned in order', () => {
  const lines = ['1 onion', 'Salt, to taste', '2 tbsp oil'];
  assert.deepEqual(scaleIngredients(lines, 2).map(item => item.text), ['2 onion', 'Salt, to taste', '4 tbsp oil']);
  assert.deepEqual(scaleIngredients(lines, 2).map(item => item.scaled), [true, false, true]);
});
