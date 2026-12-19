import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fccDraft } from '../src/lib/fcc.ts';
import {
  applyPull, applyPushResults, emptySyncState, keepMine, pairingFromText, pairingToText,
  pendingCount, queueDelete, queueRecipe, remoteToLocal, useRemote,
} from '../src/lib/fcc-sync.ts';

/** The cookbook queues a recipe together with the body it sends. */
const queue = (state, value) => queueRecipe(state, value, fccDraft(value).draft);

const recipe = {
  id: '11111111-2222-3333-4444-555555555555',
  title: 'Keto French Onion Soup',
  ingredients: ['3 tablespoons butter', '2 large onions'],
  steps: ['Melt the butter.', 'Add the onions.'],
  servings: '4',
  time: 'Cook: 50 min',
  sourceUrl: 'https://therecipecraft.com/keto-french-onion-soup/',
  platform: 'therecipecraft.com',
  creator: 'Marcus Chen',
  image: '',
  sourceText: '',
  favourite: true,
  notes: 'Used less salt.',
  cookCount: 2,
  createdAt: 1,
  updatedAt: 2,
};

const pull = (overrides = {}) => ({
  serverTime: '2026-12-01T10:00:00.000Z',
  cursor: '2026-12-01T10:00:00.000Z',
  recipes: [{
    externalId: recipe.id,
    recipeId: 'rcp_household',
    version: 5,
    updatedAt: '2026-12-01T09:00:00.000Z',
    draft: {
      title: 'Keto French Onion Soup', description: '', servings: '6',
      ingredients: [{ name: 'onions', quantity: '2', unit: 'large' }],
      instructions: ['Melt the butter.', 'Add the onions.', 'Simmer.'],
      prepMinutes: null, cookMinutes: 50, category: '', dietaryLabels: [],
      sourceUrl: 'https://therecipecraft.com/keto-french-onion-soup/',
      sourceAttribution: 'Marcus Chen', notes: 'Used less salt.', favorite: true,
    },
  }],
  meals: [{
    id: 'meal_1', date: '2026-12-03', mealType: 'dinner', title: 'Keto French Onion Soup',
    servings: 4, baseServings: 2, recipeExternalId: recipe.id, version: 1,
  }],
  ...overrides,
});

test('a pairing QR round-trips and junk is refused', () => {
  const pairing = { url: 'https://fcc.example.test', token: 'a'.repeat(43) };
  assert.deepEqual(pairingFromText(pairingToText(pairing)), pairing);
  assert.deepEqual(pairingFromText(JSON.stringify({ url: pairing.url, token: pairing.token })), pairing);
  assert.deepEqual(
    pairingFromText(`https://fcc.example.test/#${'b'.repeat(43)}`),
    { url: 'https://fcc.example.test', token: 'b'.repeat(43) },
  );
  for (const bad of [pairingToText({ url: 'http://192.168.1.20:8123', token: 'a'.repeat(43) }), 'http://fcc.example.test/#'+'b'.repeat(43), '', 'hello', 'fcc1:%%%', '{"url":"ftp://x","token":"' + 'c'.repeat(43) + '"}',
    pairingToText({ url: pairing.url, token: 'too-short' })]) {
    assert.equal(pairingFromText(bad), null, bad);
  }
});

test('a saved recipe waits in the queue and a repeat push is not a duplicate', () => {
  let state = queue(emptySyncState(), recipe);
  assert.equal(pendingCount(state), 1);

  state = applyPushResults(state, [{
    externalId: recipe.id, status: 'created', recipeId: 'rcp_household', version: 1, message: '',
  }]);
  assert.equal(pendingCount(state), 0);
  assert.equal(state.known[recipe.id].version, 1);

  // The same recipe saved again with no change sends nothing new to resolve.
  state = applyPushResults(queue(state, recipe), [{
    externalId: recipe.id, status: 'unchanged', recipeId: 'rcp_household', version: 1, message: '',
  }]);
  assert.equal(pendingCount(state), 0);
  assert.equal(state.conflicts.length, 0);
});

test('an edit made in both apps stays a conflict until the cook chooses', () => {
  let state = queue(emptySyncState(), recipe);
  state = applyPushResults(state, [{
    externalId: recipe.id, status: 'conflict', recipeId: 'rcp_household', version: 4, message: '',
  }]);
  assert.equal(state.conflicts.length, 1);
  assert.equal(pendingCount(state), 1, 'the cook’s copy is kept, not thrown away');

  const kept = keepMine(state, recipe.id, 5_000);
  assert.equal(kept.conflicts.length, 0);
  assert.equal(kept.pending[recipe.id].force, true);
  assert.ok(kept.pending[recipe.id].updatedAt >= 5_000);

  const theirs = useRemote(state, recipe.id);
  assert.equal(theirs.conflicts.length, 0);
  assert.equal(pendingCount(theirs), 0);
  assert.equal(theirs.known[recipe.id].version, 0, 'retain identity but refetch the household version');
  assert.equal(theirs.cursor, null);
});

test('pulling applies household edits, converts them, and does not repeat them', () => {
  const first = applyPull(emptySyncState(), pull(), [recipe], { now: 10 });
  assert.equal(first.saves.length, 1);
  const saved = first.saves[0];
  assert.equal(saved.id, recipe.id);
  assert.equal(saved.servings, '6');
  assert.deepEqual(saved.ingredients, ['2 large onions']);
  assert.equal(saved.platform, 'therecipecraft.com');
  assert.equal(saved.favourite, true);
  assert.equal(saved.cookCount, 2, 'cook history on this phone is kept');
  assert.equal(first.state.plan.length, 1);
  assert.equal(first.state.plan[0].servings, 4);
  assert.equal(first.state.lastSyncAt, 10);

  const again = applyPull(first.state, pull(), [], {});
  assert.equal(again.saves.length, 0, 'an unchanged recipe is not written again');
});

test('a recipe with an edit still waiting here is not overwritten by a pull', () => {
  const queued = queue(emptySyncState(), { ...recipe, servings: '8', updatedAt: 99 });
  const applied = applyPull(queued, pull(), [recipe], {});
  assert.equal(applied.saves.length, 0);
  assert.equal(pendingCount(applied.state), 1);
});

test('a household-only recipe gets a local id and is adopted on the next push', () => {
  const response = pull({
    recipes: [{
      externalId: null, recipeId: 'rcp_household', version: 2, updatedAt: '2026-12-01T09:00:00.000Z',
      draft: {
        title: 'Household stew', description: '', servings: '4',
        ingredients: [{ name: 'beef', quantity: '500', unit: 'g' }],
        instructions: ['Brown the beef.'],
        prepMinutes: 10, cookMinutes: 90, category: '', dietaryLabels: [],
        sourceUrl: '', sourceAttribution: '', notes: '', favorite: false,
      },
    }],
  });
  const applied = applyPull(emptySyncState(), response, [], { newId: () => 'local-uuid' });
  assert.equal(applied.saves.length, 1);
  assert.equal(applied.saves[0].id, 'local-uuid');
  assert.equal(applied.saves[0].time, 'Prep: 10 min · Cook: 90 min');

  const queued = queue(applied.state, { ...applied.saves[0], updatedAt: 50 });
  assert.equal(queued.pending['local-uuid'].adoptRecipeId, 'rcp_household');
  assert.equal(queued.pending['local-uuid'].knownVersion, 2);
});

test('a recipe that cannot be cooked from yet is not imported or re-fetched forever', () => {
  const response = pull({
    recipes: [{
      externalId: null, recipeId: 'rcp_empty', version: 1, updatedAt: '2026-12-01T09:00:00.000Z',
      draft: {
        title: 'Half-written idea', description: '', servings: '',
        ingredients: [], instructions: [],
        prepMinutes: null, cookMinutes: null, category: '', dietaryLabels: [],
        sourceUrl: '', sourceAttribution: '', notes: '', favorite: false,
      },
    }],
  });
  const applied = applyPull(emptySyncState(), response, [], { newId: () => 'x' });
  assert.equal(applied.saves.length, 0);
  assert.equal(applied.state.known.x.version, 1);
});

test('deleting on the phone sends a tombstone, not a request that loses data', () => {
  let state = queue(emptySyncState(), recipe);
  state = applyPushResults(state, [{
    externalId: recipe.id, status: 'created', recipeId: 'rcp_household', version: 1, message: '',
  }]);
  const sentRevision=state.known[recipe.id].phoneUpdatedAt;
  state = queueDelete(state, recipe.id, 500);
  assert.ok(state.pending[recipe.id].deletedAt>sentRevision,'a clock rollback cannot make a new deletion stale');
  assert.equal(state.pending[recipe.id].deletedAt,state.pending[recipe.id].updatedAt);
  assert.equal(state.pending[recipe.id].adoptRecipeId, 'rcp_household');

  const kept = applyPushResults(state, [{
    externalId: recipe.id, status: 'kept', recipeId: null, version: null, message: '',
  }]);
  assert.equal(pendingCount(kept), 0);
  assert.equal(kept.known[recipe.id], undefined);
});

test('a recipe from the household keeps the category the Cookbook shows', () => {
  const pull = (category) => ({
    externalId: null, recipeId: 'rcp_1', version: 1, updatedAt: '',
    draft: {
      title: 'Lemon cake', description: '', servings: '8', prepMinutes: null, cookMinutes: 40,
      ingredients: [{ name: 'flour', quantity: '200', unit: 'g' }], instructions: ['Bake.'],
      category, dietaryLabels: [], sourceUrl: '', sourceAttribution: 'Reelcipe', photo: null, notes: '', favorite: false,
    },
  });
  assert.equal(remoteToLocal(pull('Dessert'), 'a').category, 'Dessert');
  assert.equal(remoteToLocal(pull('Side dish'), 'b').category, 'Side dish');
  assert.equal(remoteToLocal(pull('Miscellaneous'), 'c').category, undefined, 'Miscellaneous is stored as no category');
  assert.equal(remoteToLocal(pull(''), 'd').category, undefined);
});

test('a recipe pulled from FCC keeps its category', () => {
  const draft = {
    title: 'Lemon cake', description: '', servings: '8', prepMinutes: null, cookMinutes: 40,
    category: 'Dessert', ingredients: [{ name: 'flour', quantity: '200', unit: 'g' }],
    instructions: ['Bake.'], dietaryLabels: [], sourceUrl: '', sourceAttribution: 'Reelcipe',
    photo: null, notes: '', favorite: false,
  };
  const response = {
    serverTime: '', cursor: 'cursor-1', categories: ['Miscellaneous', 'Dessert'],
    recipes: [{ externalId: 'phone-cake', recipeId: 'rcp_1', version: 1, updatedAt: '', draft }],
  };
  const applied = applyPull(emptySyncState(), response, []);
  assert.equal(applied.saves.length, 1);
  assert.equal(applied.saves[0].category, 'Dessert', 'the pulled recipe files under the household category');
  assert.equal(applied.state.known['phone-cake'].version, 1);
});
