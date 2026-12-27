import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY, emptySyncState, hasStoredPairing, loadSyncState, rememberSyncPairing,
  saveSyncState, storedPairing,
} from '../src/lib/fcc-sync.ts';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

test('saving a paired state never writes the bearer token to Web Storage', () => {
  const previous = globalThis.localStorage;
  const storage = fakeStorage();
  globalThis.localStorage = storage;
  const token = 't'.repeat(43);
  try {
    rememberSyncPairing(null);
    const id = '11111111-2222-4333-8444-555555555555';
    const state = {
      ...emptySyncState(),
      pairing: { url: 'https://fcc.example.test', token },
      cursor: 'cursor-1',
      known: { [id]: { recipeId: 'rcp_1', version: 2, updatedAt: '' } },
    };
    assert.equal(saveSyncState(state), true);
    const raw = storage.getItem(STORAGE_KEY);
    assert.ok(!raw.includes(token), 'token must not be in localStorage');
    assert.equal(JSON.parse(raw).pairing.url, 'https://fcc.example.test');
    assert.equal(JSON.parse(raw).pairing.token, undefined);
    const loaded = loadSyncState();
    assert.equal(loaded.pairing.url, 'https://fcc.example.test');
    assert.equal(loaded.pairing.token, token, 'runtime state keeps the token for sync');
    assert.equal(loaded.cursor, 'cursor-1');
    assert.equal(loaded.known[id].version, 2);
  } finally {
    rememberSyncPairing(null);
    if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous;
  }
});

test('legacy plaintext tokens stay readable for migration, and URL-only state waits for secure storage', () => {
  const previous = globalThis.localStorage;
  const token = 'l'.repeat(40);
  const url = 'https://fcc.example.test';
  try {
    rememberSyncPairing(null);
    globalThis.localStorage = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...emptySyncState(), pairing: { url, token } }) });
    assert.deepEqual(storedPairing(), { url, token });
    assert.equal(hasStoredPairing(), true);
    assert.equal(loadSyncState().pairing.token, token, 'legacy pairing remains readable until migration runs');

    rememberSyncPairing(null);
    globalThis.localStorage = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...emptySyncState(), pairing: { url } }) });
    assert.deepEqual(storedPairing(), { url, token: null });
    assert.equal(hasStoredPairing(), true);
    assert.equal(loadSyncState().pairing, null, 'a URL alone is not a usable pairing');
    rememberSyncPairing({ url, token });
    assert.equal(loadSyncState().pairing.token, token, 'the secure token completes a URL-only saved pairing');

    rememberSyncPairing(null);
    globalThis.localStorage = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ ...emptySyncState(), pairing: { url, token: 'short' } }) });
    assert.deepEqual(storedPairing(), { url, token: null });
  } finally {
    rememberSyncPairing(null);
    if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous;
  }
});
