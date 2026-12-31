import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:security (the runner starts a local server).');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  // Start on a same-origin blank page to seed an actual version-one database.
  await page.route('**/audit-empty', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Audit fixture</title>' }));
  await page.goto(`${origin}/audit-empty`);
  await page.evaluate(async () => {
    const recipe = { id: '11111111-2222-4333-8444-555555555555', title: 'Before database upgrade', ingredients: ['1 onion'], steps: ['Simmer.'], servings: '2', time: '', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', createdAt: 1, updatedAt: 1 };
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('reelcipe-local-cookbook', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('recipes', { keyPath: 'id' });
      request.onsuccess = () => { const db = request.result, tx = db.transaction('recipes', 'readwrite'); tx.objectStore('recipes').put(recipe); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
      request.onerror = () => reject(request.error);
    });
  });
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Before database upgrade', exact: true }).waitFor().catch(async error => { console.error(await page.locator('body').innerText()); throw error; });
  // Validate both ordinary static requests and Vite's source/raw-file routes.
  // Use the real checked-out root so the /@fs check resolves to an existing private file on any machine.
  const workspaceRoot = process.cwd().replace(/\\/g, '/');
  for (const path of ['/work/android-build/debug.keystore', '/work/android-build/debug.keystore?raw', `/@fs${workspaceRoot}/work/android-build/debug.keystore`, '/backups/reelcipe-backup-before-0.1.43.json', '/archive/migration-2026-12-01/work/android-build/debug.keystore']) {
    const response = await context.request.get(origin + path);
    assert.ok([403, 404].includes(response.status()), `Private route ${path}: ${response.status()}`);
  }
  assert.equal((await context.request.get(origin + '/brand/dishweaver-logo.png')).status(), 200);

  const evidence = await page.evaluate(async () => {
    const local = await import('/src/lib/local-store.ts');
    const auto = await import('/src/lib/fcc-auto.ts');
    const sync = await import('/src/lib/fcc-sync.ts');
    // Complete the unpaired startup before seeding runtime pairing fixtures.
    // Production pairing writes its token vault after this hydration step.
    await auto.syncReady();
    const recipe = { title: 'Journal recipe', ingredients: ['1 onion'], steps: ['Simmer.'], servings: '2', time: '', sourceUrl: '', platform: 'Text', creator: '', image: 'data:image/jpeg;base64,' + 'A'.repeat(93000), sourceText: '' };
    const key = 'reelcipe-fcc-sync';
    const paired = () => ({ ...sync.emptySyncState(), pairing: { url: 'https://fcc.invalid', token: 'a'.repeat(32) } });
    // No family server or actual internet request is made by these tests.
    window.fetch = async () => { throw new Error('simulated offline'); };
    for (let i = 0; i < 60; i++) { const row = await local.saveRecipe({ ...recipe, title: `Unpaired recipe ${i}` }); auto.queueSavedRecipe(row); }
    const unpaired = { changes: (await local.readSyncChanges()).length, pending: Object.keys(sync.loadSyncState().pending).length, storageCharacters: (localStorage.getItem(key) || '').length };

    sync.saveSyncState(paired());
    const { syncTokenVault } = await import('/src/lib/fcc-token.ts');
    await syncTokenVault.write('a'.repeat(32));
    const saved = await local.saveRecipe(recipe); auto.queueSavedRecipe(saved);
    const first = (await local.readSyncChanges()).find(row => row.id === saved.id);
    const second = await local.saveRecipe({ ...saved, title: 'Newer journal revision' });
    await local.acknowledgeSyncChanges([first]);
    const latest = (await local.readSyncChanges()).find(row => row.id === saved.id);
    const cas = latest.revision !== first.revision;
    const guarded = !await local.saveRemoteRecipe({ ...saved, title: 'Should not overwrite pending edit' });
    const snapshot = (await local.readSyncChanges([saved.id]))[0].recipe.title;

    // Inject a failure at the journal write, after the recipe request was queued.
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'syncChanges') throw new DOMException('simulated disk full', 'QuotaExceededError'); return originalPut.apply(this, args); };
    let saveFailed = false, deleteFailed = false;
    try { await local.saveRecipe({ ...recipe, title: 'Must roll back' }); } catch { saveFailed = true; }
    try { await local.removeRecipe(saved.id); } catch { deleteFailed = true; }
    IDBObjectStore.prototype.put = originalPut;
    const library = (await local.listLibrary()).recipes;
    const atomic = { saveFailed, deleteFailed, missingFailedSave: !library.some(row => row.title === 'Must roll back'), retainedFailedDelete: library.some(row => row.id === saved.id && row.title === second.title) };

    const originalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('simulated Web Storage full', 'QuotaExceededError'); return originalSet.call(this, name, value); };
    const independent = await local.saveRecipe({ ...recipe, title: 'Saved despite Web Storage failure' });
    auto.queueSavedRecipe(independent); // Notification cannot turn a committed save into an error.
    await auto.autoSync();
    const statusFailureVisible = auto.currentSyncState().lastError.includes("sync status could not be stored");
    Storage.prototype.setItem = originalSet;
    const survivesWebStorage = (await local.readSyncChanges()).some(row => row.id === independent.id);

    // Address verification must merge into the newest state and never undo unpairing.
    let release, requestStarted;
    let started = new Promise(resolve => { requestStarted = resolve; });
    window.fetch = () => new Promise(resolve => { release = () => resolve(new Response('{}')); requestStarted(); });
    const address = auto.updateServerAddress('https://new-fcc.invalid');
    // Keystore hydration now yields before fetch. Wait for the request itself,
    // so this still tests edits made while validation is in flight.
    await Promise.race([started, address]);
    sync.saveSyncState({ ...sync.loadSyncState(), cursor: 'newer-cursor', known: { [saved.id]: { recipeId: 'server-recipe', version: 7, updatedAt: '' } } });
    release(); await address;
    const kept = sync.loadSyncState();
    started = new Promise(resolve => { requestStarted = resolve; });
    const staleAddress = auto.updateServerAddress('https://another-fcc.invalid');
    await Promise.race([started, staleAddress]);
    auto.unpair(); release(); let staleRejected = false;
    try { await staleAddress; } catch { staleRejected = true; }
    const addressRace = kept.cursor === 'newer-cursor' && kept.known[saved.id]?.version === 7 && staleRejected && !auto.isPaired();

    const http = sync.pairingToText({ url: 'http://fcc.invalid', token: 'b'.repeat(32) });
    const httpRejected = sync.pairingFromText(http) === null && sync.pairingFromText('http://fcc.invalid/#' + 'b'.repeat(32)) === null;
    localStorage.setItem(key, JSON.stringify({ ...paired(), pairing: { url: 'http://fcc.invalid', token: 'a'.repeat(32) }, known: kept.known }));
    const legacyKept = auto.currentSyncState().pairing?.url === 'http://fcc.invalid';
    window.fetch = async () => new Response('{}');
    await auto.updateServerAddress('https://fcc.invalid');
    const legacyRepaired = sync.loadSyncState().pairing?.url === 'https://fcc.invalid' && sync.loadSyncState().known[saved.id]?.version === 7;
    auto.unpair();

    // Oversized collections are refused before mapping or per-element validation.
    let oversized = false;
    try { local.parseBackup(JSON.stringify({ format: 'reelcipe-backup', version: 1, recipes: Array(10000).fill(null) })); } catch { oversized = true; }
    return { unpaired, cas, guarded, snapshot, atomic, survivesWebStorage, statusFailureVisible, addressRace, httpRejected, legacyKept, legacyRepaired, oversized };
  });
  assert.deepEqual(evidence.unpaired, { changes: 0, pending: 0, storageCharacters: 0 });
  assert.equal(evidence.snapshot, 'Newer journal revision');
  assert.deepEqual(evidence.atomic, { saveFailed: true, deleteFailed: true, missingFailedSave: true, retainedFailedDelete: true });
  for (const key of ['cas', 'guarded', 'survivesWebStorage', 'statusFailureVisible', 'addressRace', 'httpRejected', 'legacyKept', 'legacyRepaired', 'oversized']) assert.equal(evidence[key], true, key);
  assert.deepEqual(errors, []);
  console.log('PASS: private file routes blocked; v1 cookbook migration retained recipes; 60 unpaired photo recipes created no outbox; atomic save/delete rollback; journal receipt CAS; guarded remote writes; Web Storage failure; address races; HTTPS QR policy and legacy address repair; oversized backup rejection.');
} finally { await browser.close(); }
