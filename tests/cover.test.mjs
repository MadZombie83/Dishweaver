import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxCoverChoices, readCover, readCoverChoices, recipeSchema, sampleCaption } from '../src/lib/recipe.ts';
import { extractCaption } from '../src/lib/extract.ts';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQ==';

test('a downscaled on-device JPEG cover is kept', () => {
  assert.equal(readCover(jpeg), jpeg);
  assert.equal(readCover(''), '');
});

test('expiring post addresses and other content are never stored as a cover', () => {
  for (const value of [
    'https://p16-sign.tiktokcdn-us.com/obj/cover.jpeg?x-expires=1',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:text/html;base64,PGI+',
    'data:image/jpeg;base64,not base64!',
    'data:image/jpeg;base64,' + 'A'.repeat(160001),
    null,
    42,
  ]) assert.equal(readCover(value), '', String(value));
});

test('saved video covers keep up to three distinct on-device JPEG frames', () => {
  const other = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQEC';
  const third = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQID';
  const fourth = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQIE';
  assert.equal(maxCoverChoices, 3);
  assert.deepEqual(readCoverChoices([jpeg, 'https://example.test/frame.jpg', other, jpeg, third, other, fourth]), [jpeg, other, third]);
  assert.deepEqual(readCoverChoices([jpeg, jpeg, jpeg]), [jpeg]);
  assert.deepEqual(readCoverChoices('not an array'), []);
  assert.deepEqual(readCoverChoices([null, 42, 'data:text/html;base64,PGI+']), []);
});

test('a recipe saves with its cover and refuses an unbounded one', () => {
  const recipe = extractCaption(sampleCaption);
  assert.equal(recipeSchema.safeParse({ ...recipe, image: jpeg }).success, true);
  assert.equal(recipeSchema.safeParse({ ...recipe, image: 'https://example.test/a.jpg' }).success, false);
  assert.equal(recipeSchema.safeParse({ ...recipe, image: 'data:image/jpeg;base64,' + 'A'.repeat(160001) }).success, false);
});
