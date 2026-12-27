import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:fcc (the runner starts a local server).');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
try {
  const context = await browser.newContext();
  // Blank same-origin page so module imports do not start the full app.
  await context.route('**/fcc-audit-blank', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>FCC audit fixture</title>' }));
  await context.addInitScript(() => {
    window.androidBridge = {};
    window.Capacitor = {
      PluginHeaders: [
        { name: 'LocalCookbook', methods: ['list', 'readSyncChanges', 'trackSyncChanges', 'acknowledgeSyncChanges', 'getSyncToken', 'setSyncToken', 'clearSyncToken', 'removeListener'].map(name => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }]) },
      ],
      nativeCallback: () => Promise.resolve('listener'),
      nativePromise: async (_plugin, method, options) => {
        if (method === 'list') return { recipes: JSON.parse(localStorage.getItem('__test_recipes') || '[]') };
        if (method === 'readSyncChanges') return { changes: [] };
        if (method === 'trackSyncChanges' || method === 'acknowledgeSyncChanges') return {};
        if (method === 'getSyncToken') {
          if (sessionStorage.getItem('__mock_token_fail') === 'read') return { status: 'error' };
          const token = sessionStorage.getItem('__mock_token');
          return token ? { status: 'ok', token } : { status: 'missing' };
        }
        if (method === 'setSyncToken') {
          if (sessionStorage.getItem('__mock_token_fail') === 'write') throw new Error('Keystore unavailable');
          sessionStorage.setItem('__mock_token', options.token);
          return { stored: true };
        }
        if (method === 'clearSyncToken') { sessionStorage.removeItem('__mock_token'); return { cleared: true }; }
        return {};
      },
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function fresh(seed = {}) {
    await page.goto(`${origin}/fcc-audit-blank`);
    await page.evaluate(values => {
      localStorage.clear();
      sessionStorage.clear();
      if (values.state !== undefined) localStorage.setItem('reelcipe-fcc-sync', JSON.stringify(values.state));
      if (values.token) sessionStorage.setItem('__mock_token', values.token);
      if (values.fail) sessionStorage.setItem('__mock_token_fail', values.fail);
      if (values.recipes) localStorage.setItem('__test_recipes', JSON.stringify(values.recipes));
    }, seed);
    await page.reload();
  }

  const id = '11111111-2222-4333-8444-555555555555';
  const recipe = { id, title: 'Paired soup', ingredients: ['1 onion'], steps: ['Simmer.'], servings: '2', time: '', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', favourite: true, notes: 'keep me', createdAt: 1, updatedAt: 1 };
  const legacyToken = `legacy-${'a'.repeat(36)}`;
  const legacyState = {
    version: 1, pairing: { url: 'https://fcc-old.test', token: legacyToken },
    cursor: 'cursor-1', lastSyncAt: 123456,
    known: { [id]: { recipeId: 'rcp_1', version: 3, updatedAt: '2026-12-01T00:00:00Z' } },
    pending: {}, conflicts: [], plan: [], lastError: '', lastSummary: '', settled: {},
  };

  // 1. A paired install from the old release migrates without re-pairing, keeps state,
  //    removes the token from Web Storage, and can still change server address.
  await fresh({ state: legacyState, recipes: [recipe] });
  const migrated = await page.evaluate(async ({ legacyToken, newUrl, id }) => {
    const sync = await import('/src/lib/fcc-sync.ts');
    const auto = await import('/src/lib/fcc-auto.ts');
    const requests = [];
    window.fetch = async (url, init = {}) => {
      requests.push({ url: String(url), method: init.method || 'GET', auth: init.headers?.authorization || '' });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    await auto.syncReady();
    const raw = localStorage.getItem('reelcipe-fcc-sync') || '';
    const afterReady = {
      paired: auto.isPaired(),
      state: sync.loadSyncState(),
      raw,
      secureToken: sessionStorage.getItem('__mock_token'),
      storageHasToken: Object.keys(localStorage).some(key => (localStorage.getItem(key) || '').includes(legacyToken)),
      lastError: auto.currentSyncState().lastError,
      knownVersion: sync.loadSyncState().known[id]?.version,
      cursor: sync.loadSyncState().cursor,
    };
    await auto.updateServerAddress(newUrl);
    const afterRepoint = {
      paired: auto.isPaired(),
      pairingUrl: sync.loadSyncState().pairing?.url,
      pairingToken: sync.loadSyncState().pairing?.token,
      raw: localStorage.getItem('reelcipe-fcc-sync') || '',
      secureToken: sessionStorage.getItem('__mock_token'),
      knownVersion: sync.loadSyncState().known[id]?.version,
      cursor: sync.loadSyncState().cursor,
      requests,
    };
    auto.unpair();
    await new Promise(resolve => setTimeout(resolve, 50));
    const afterUnpair = { paired: auto.isPaired(), secureToken: sessionStorage.getItem('__mock_token') };
    return { afterReady, afterRepoint, afterUnpair };
  }, { legacyToken, newUrl: 'https://fcc-new.test', id });
  assert.equal(migrated.afterReady.paired, true);
  assert.equal(migrated.afterReady.state.pairing.url, 'https://fcc-old.test');
  assert.equal(migrated.afterReady.state.pairing.token, legacyToken, 'pairing keeps working without re-pair');
  assert.equal(migrated.afterReady.secureToken, legacyToken, 'token moved into the Keystore-backed store');
  assert.equal(migrated.afterReady.storageHasToken, false, 'token is gone from Web Storage');
  assert.ok(!migrated.afterReady.raw.includes(legacyToken));
  assert.equal(JSON.parse(migrated.afterReady.raw).pairing.url, 'https://fcc-old.test');
  assert.equal(JSON.parse(migrated.afterReady.raw).pairing.token, undefined);
  assert.equal(migrated.afterReady.lastError, '');
  assert.equal(migrated.afterReady.cursor, 'cursor-1');
  assert.equal(migrated.afterReady.knownVersion, 3);
  assert.equal(migrated.afterRepoint.paired, true);
  assert.equal(migrated.afterRepoint.pairingUrl, 'https://fcc-new.test');
  assert.equal(migrated.afterRepoint.pairingToken, legacyToken);
  assert.equal(migrated.afterRepoint.secureToken, legacyToken, 'repointing keeps the same token');
  assert.ok(!migrated.afterRepoint.raw.includes(legacyToken));
  assert.equal(migrated.afterRepoint.cursor, 'cursor-1');
  assert.equal(migrated.afterRepoint.knownVersion, 3);
  assert.deepEqual(migrated.afterRepoint.requests.map(item => ({ url: item.url, method: item.method, auth: item.auth })), [
    { url: 'https://fcc-new.test/api/reelcipe/state', method: 'GET', auth: `Bearer ${legacyToken}` },
  ]);
  assert.equal(migrated.afterUnpair.paired, false);
  assert.equal(migrated.afterUnpair.secureToken, null, 'unpair removes the secure token');

  // 2. If the token cannot be protected, sync stops and asks for a new pairing;
  //    the plaintext token is removed and the cookbook is not touched.
  await fresh({ state: legacyState, fail: 'write', recipes: [recipe] });
  const failed = await page.evaluate(async legacyToken => {
    const auto = await import('/src/lib/fcc-auto.ts');
    const local = await import('/src/lib/local-store.ts');
    window.fetch = async () => { throw new Error('No sync request should run after a failed migration'); };
    await auto.syncReady();
    const syncResult = await auto.autoSync();
    const library = await local.listLibrary();
    return {
      paired: auto.isPaired(),
      autoSyncResult: syncResult,
      lastError: auto.currentSyncState().lastError,
      rawState: localStorage.getItem('reelcipe-fcc-sync'),
      repair: localStorage.getItem('reelcipe-fcc-sync-repair'),
      secureToken: sessionStorage.getItem('__mock_token'),
      storageHasToken: Object.keys(localStorage).some(key => (localStorage.getItem(key) || '').includes(legacyToken)),
      recipes: library.recipes.map(item => ({ title: item.title, notes: item.notes })),
    };
  }, legacyToken);
  assert.equal(failed.paired, false);
  assert.equal(failed.autoSyncResult, null);
  assert.match(failed.lastError, /Pair again/);
  assert.match(failed.lastError, /recipes are safe/);
  assert.equal(failed.rawState, null);
  assert.match(failed.repair, /couldn't protect/);
  assert.equal(failed.secureToken, null);
  assert.equal(failed.storageHasToken, false, 'failed migration still removes the plaintext token');
  assert.deepEqual(failed.recipes, [{ title: 'Paired soup', notes: 'keep me' }], 'the cookbook is preserved');

  // 3. An unreadable Keystore value with a saved server address also asks for a fresh pairing.
  await fresh({ state: { ...legacyState, pairing: { url: 'https://fcc-old.test' } }, fail: 'read' });
  const unreadable = await page.evaluate(async () => {
    const auto = await import('/src/lib/fcc-auto.ts');
    window.fetch = async () => { throw new Error('No sync request should run without a readable token'); };
    await auto.syncReady();
    return {
      paired: auto.isPaired(),
      lastError: auto.currentSyncState().lastError,
      rawState: localStorage.getItem('reelcipe-fcc-sync'),
    };
  });
  assert.equal(unreadable.paired, false);
  assert.match(unreadable.lastError, /couldn't unlock/);
  assert.match(unreadable.lastError, /recipes are safe/);
  assert.equal(unreadable.rawState, null);

  // 4. A fresh pairing saves the token only in secure storage, never in Web Storage.
  await fresh();
  const newToken = `fresh-${'z'.repeat(36)}`;
  const paired = await page.evaluate(async newToken => {
    const sync = await import('/src/lib/fcc-sync.ts');
    const auto = await import('/src/lib/fcc-auto.ts');
    const requests = [];
    window.fetch = async (url, init = {}) => {
      requests.push({ url: String(url), method: init.method || 'GET', body: String(init.body || '') });
      if (String(url).endsWith('/api/reelcipe/pair')) {
        return new Response(JSON.stringify({ token: newToken, householdName: 'Test House', profileName: 'Ada' }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    await auto.syncReady();
    const response = await auto.pairWithCode('https://fcc-fresh.test', '654321');
    return {
      response,
      paired: auto.isPaired(),
      state: sync.loadSyncState(),
      raw: localStorage.getItem('reelcipe-fcc-sync') || '',
      secureToken: sessionStorage.getItem('__mock_token'),
      repair: localStorage.getItem('reelcipe-fcc-sync-repair'),
      requests,
    };
  }, newToken);
  assert.equal(paired.response.householdName, 'Test House');
  assert.equal(paired.paired, true);
  assert.equal(paired.state.pairing.url, 'https://fcc-fresh.test');
  assert.equal(paired.state.pairing.token, newToken);
  assert.equal(paired.secureToken, newToken);
  assert.ok(!paired.raw.includes(newToken));
  assert.equal(JSON.parse(paired.raw).pairing.token, undefined);
  assert.equal(paired.repair, null);
  assert.equal(paired.requests.length, 1);
  assert.equal(paired.requests[0].url, 'https://fcc-fresh.test/api/reelcipe/pair');
  assert.match(paired.requests[0].body, /"code":"654321"/);

  assert.deepEqual(errors, []);
  console.log('PASS: FCC pairing token migrates from Web Storage to Keystore-backed storage; repoint-without-re-pair keeps the token; failed migration asks for re-pair and keeps recipes; fresh pairing stores no token in Web Storage.');
} finally { await browser.close(); }
