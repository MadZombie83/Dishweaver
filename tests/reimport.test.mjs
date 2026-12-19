import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeReimport } from '../src/lib/reimport.ts';

const existing = {
  id: '11111111-1111-4111-8111-111111111111',
  createdAt: 1000,
  title: 'Old title',
  ingredients: ['1 old ingredient'],
  steps: ['Old step.'],
  servings: '2',
  time: '10 min',
  sourceUrl: 'https://www.allrecipes.com/recipe/1/',
  platform: 'allrecipes.com',
  creator: 'Old author',
  image: 'data:image/jpeg;base64,OLDPHOTO=',
  sourceText: 'Old source text',
  favourite: true,
  rating: 4,
  notes: 'Use less salt.',
  cookCount: 3,
  lastCooked: 500,
};

const incoming = {
  title: 'New title',
  ingredients: ['2 new ingredients'],
  steps: ['New step.'],
  servings: '4',
  time: '20 min',
  sourceUrl: 'https://www.allrecipes.com/recipe/1/',
  platform: 'allrecipes.com',
  creator: 'New author',
  image: '',
  sourceText: 'New source text',
};

test('a re-import keeps the saved cover when the new one could not be downloaded', () => {
  const merged = mergeReimport(incoming, existing);
  assert.equal(merged.image, 'data:image/jpeg;base64,OLDPHOTO=');
});

test('a re-import uses a freshly downloaded cover when there is one', () => {
  const merged = mergeReimport({ ...incoming, image: 'data:image/jpeg;base64,NEWPHOTO=' }, existing);
  assert.equal(merged.image, 'data:image/jpeg;base64,NEWPHOTO=');
  assert.notEqual(merged.image, existing.image);
});

test('a re-import refreshes what the page says', () => {
  const merged = mergeReimport(incoming, existing);
  assert.equal(merged.title, 'New title');
  assert.deepEqual(merged.ingredients, ['2 new ingredients']);
  assert.deepEqual(merged.steps, ['New step.']);
  assert.equal(merged.servings, '4');
  assert.equal(merged.time, '20 min');
  assert.equal(merged.creator, 'New author');
  assert.equal(merged.sourceText, 'New source text');
});

test('a re-import never moves the cook\'s own data', () => {
  const merged = mergeReimport(incoming, existing);
  assert.equal(merged.id, existing.id);
  assert.equal(merged.createdAt, existing.createdAt);
  assert.equal(merged.favourite, true);
  assert.equal(merged.rating, 4);
  assert.equal(merged.notes, 'Use less salt.');
  assert.equal(merged.cookCount, 3);
  assert.equal(merged.lastCooked, 500);
});

test('a re-import keeps the category the cook gave the recipe', () => {
  const saved = { ...existing, category: 'Dinner' };
  assert.equal(mergeReimport(incoming, saved).category, 'Dinner');
  assert.equal(mergeReimport({ ...incoming, category: 'Slow cooker' }, saved).category, 'Slow cooker');
});

test('a page that no longer has a field clears what the review form showed as empty', () => {
  const merged = mergeReimport({ ...incoming, servings: '', time: '', creator: '' }, existing);
  assert.equal(merged.servings, '');
  assert.equal(merged.time, '');
  assert.equal(merged.creator, '');
});
