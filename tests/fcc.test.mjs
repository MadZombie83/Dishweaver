import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fccMinutes, fccPayload, fccSiblings, fccWithSiblings } from '../src/lib/fcc.ts';

test('FCC keeps partial-audio context beside the cook\'s notes', () => {
  const {json}=fccPayload({...recipe,notes:'Use my large pot.',extractionStatus:'partial',extractionWarnings:['The ending was not transcribed.']});
  const output=JSON.parse(json);
  assert.match(output.notes,/Partial extraction/);
  assert.match(output.notes,/Use my large pot/);
  assert.match(output.notes,/ending was not transcribed/);
});

const recipe = {
  id: '11111111-2222-3333-4444-555555555555',
  title: 'Keto French Onion Soup',
  ingredients: ['3 tablespoons butter', '  2 large onions  ', ''],
  steps: ['Melt the butter.', 'Add the onions.', ''],
  servings: '4',
  time: 'Cook: 50 min',
  sourceUrl: 'https://therecipecraft.com/keto-french-onion-soup/',
  platform: 'therecipecraft.com',
  creator: 'Marcus Chen',
  image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  sourceText: '',
  warnings: [],
  notes: 'Used less salt.',
  favourite: true,
  cookCount: 0,
  createdAt: 1,
  updatedAt: 2,
};

test('a cooking time becomes whole minutes and a preparation time is kept apart', () => {
  assert.deepEqual(fccMinutes('Cook: 50 min'), { prepMinutes: null, cookMinutes: 50 });
  assert.deepEqual(fccMinutes('2 hr 5 min'), { prepMinutes: null, cookMinutes: 125 });
  assert.deepEqual(fccMinutes('Prep: 15 minutes'), { prepMinutes: 15, cookMinutes: null });
  assert.deepEqual(fccMinutes(''), { prepMinutes: null, cookMinutes: null });
  assert.deepEqual(fccMinutes('No time given'), { prepMinutes: null, cookMinutes: null });
  assert.equal(fccMinutes('40 hours').cookMinutes, 2400);
});

test('a saved recipe maps onto FCC fields, keeping wording and dropping blank lines', () => {
  const { json, warnings } = fccPayload(recipe);
  const payload = JSON.parse(json);
  assert.equal(payload.title, 'Keto French Onion Soup');
  assert.deepEqual(payload.ingredients, [
    { name: '3 tablespoons butter', quantity: '', unit: '' },
    { name: '2 large onions', quantity: '', unit: '' },
  ]);
  assert.deepEqual(payload.instructions, ['Melt the butter.', 'Add the onions.']);
  assert.equal(payload.servings, '4');
  assert.equal(payload.cookMinutes, 50);
  assert.equal(payload.prepMinutes, null);
  assert.equal(payload.sourceUrl, recipe.sourceUrl);
  assert.equal(payload.sourceAttribution, 'therecipecraft.com · Marcus Chen');
  assert.equal(payload.favorite, true);
  assert.equal(payload.notes, 'Used less salt.');
  assert.match(payload.photo, /^data:image\/jpeg;base64,/);
  assert.deepEqual(warnings, []);
});

test('a typed recipe credits Dishweaver and carries no source or photo', () => {
  const payload = JSON.parse(fccPayload({ ...recipe, platform: 'Text', creator: '', image: '', sourceUrl: '', time: '', favourite: false }).json);
  assert.equal(payload.sourceAttribution, 'Dishweaver');
  assert.equal(payload.sourceUrl, '');
  assert.equal(payload.photo, null);
  assert.equal(payload.cookMinutes, null);
  assert.equal(payload.favorite, false);
});

test('a cover over FCC’s 512 KB limit is left behind with a warning, never truncated', () => {
  const huge = `data:image/jpeg;base64,${'A'.repeat(800000)}`;
  const { json, warnings } = fccPayload({ ...recipe, image: huge });
  assert.equal(JSON.parse(json).photo, null);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /512 KB/);
});

test('a non-image cover is left behind instead of being sent as a photo', () => {
  const { json, warnings } = fccPayload({ ...recipe, image: 'data:image/gif;base64,R0lGOD' });
  assert.equal(JSON.parse(json).photo, null);
  assert.match(warnings[0], /PNG, JPEG or WebP/);
});

test('recipes saved from one page are found as siblings, and a selection pulls them in', () => {
  const first = { ...recipe, id: 'first', title: 'Creamy Tomato Basil Soup' };
  const second = { ...recipe, id: 'second', title: 'Truffle Macaroni Cheese' };
  const elsewhere = { ...recipe, id: 'third', sourceUrl: 'https://example.test/other' };
  const typed = { ...recipe, id: 'typed', sourceUrl: '' };
  const all = [first, second, elsewhere, typed];
  assert.deepEqual(fccSiblings(first, all).map(value => value.id), ['second']);
  assert.deepEqual(fccSiblings(typed, all), []);
  assert.deepEqual(fccWithSiblings([first], all).map(value => value.id), ['first', 'second']);
  assert.deepEqual(fccWithSiblings([first, second], all).map(value => value.id), ['first', 'second']);
  assert.deepEqual(fccWithSiblings([first, elsewhere], all).map(value => value.id).sort(), ['first', 'second', 'third']);
});
