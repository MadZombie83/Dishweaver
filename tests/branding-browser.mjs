import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = process.env.REELCIPE_TEST_ORIGIN ? null : await createServer({ server: { host: '127.0.0.1', port: 5180, strictPort: true, watch: null } });
await server?.listen();
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true, args: ['--no-sandbox'] });
const origin = process.env.REELCIPE_TEST_ORIGIN || 'http://127.0.0.1:5180';
const sample = { id: '11111111-2222-4333-8444-555555555555', title: 'Family soup from Reelcipe', ingredients: ['2 onions'], steps: ['Simmer for 20 minutes.'], servings: '2', time: '20 min', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', notes: 'Keep this recipe and its notes.', createdAt: 1, updatedAt: 2 };
function luminance(rgb) {
  const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
try {
  await mkdir('test-results', { recursive: true });
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({ state: 'hidden' });
  assert.equal(await page.title(), 'Dishweaver');
  await page.getByRole('link', { name: 'Dishweaver home' }).waitFor();
  const logo = page.locator('.brand img');
  assert.ok(await logo.evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'test-results/dishweaver-fresh-light.png', fullPage: true });
  // Seed the old database, backup format, and preference names exactly as the
  // installed app uses them. Rebranding must not switch to empty storage.
  const retained = await page.evaluate(async recipe => {
    const { emptySyncState, queueRecipe } = await import('/src/lib/fcc-sync.ts');
    const { fccDraft } = await import('/src/lib/fcc.ts');
    const sync = queueRecipe({ ...emptySyncState(), pairing: { url: 'https://fcc.invalid', token: 'test-token-for-retention-only' } }, recipe, fccDraft(recipe).draft);
    const storage = {
      'reelcipe-phone-ai': 'enabled',
      'reelcipe-default-camera': 'saved-camera',
      'reelcipe-shopping-list': JSON.stringify([{ id: 'shopping-1', text: '2 onions', done: false }]),
      'reelcipe-fcc-sync': JSON.stringify(sync),
    };
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('reelcipe-local-cookbook');
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('recipes', 'readwrite');
        tx.objectStore('recipes').put(recipe);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    return storage;
  }, sample);
  await page.reload();
  await page.getByRole('heading', { name: sample.title, exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(keys => Object.fromEntries(Object.keys(keys).map(k => [k, localStorage.getItem(k)])), retained), retained);
  const legacy = await page.evaluate(async recipe => {
    const { parseBackup, listLibrary } = await import('/src/lib/local-store.ts');
    return { backup: parseBackup(JSON.stringify({ format: 'reelcipe-backup', version: 1, recipes: [recipe] }))[0], saved: (await listLibrary()).recipes[0] };
  }, sample);
  assert.equal(legacy.saved.notes, sample.notes);
  assert.equal(legacy.saved.id, sample.id);
  assert.equal(legacy.backup.title, sample.title);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up cookbook', exact: true }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'dishweaver-backup.json');
  const stream = await download.createReadStream();
  const chunks = []; for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks));
  assert.equal(exported.format, 'reelcipe-backup');
  assert.equal(exported.recipes[0].id, sample.id);
  await page.getByRole('button', { name: 'Help and about', exact: true }).click();
  await page.getByRole('tab', { name: 'About', exact: true }).click();
  await page.getByText('Find it anywhere. Cook it at home.', { exact: true }).waitFor();
  await page.getByText('app.reelcipe.cookbook', { exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/dishweaver-about.png', fullPage: true });
  await page.keyboard.press('Escape');
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [360, 412, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const colors = await page.evaluate(() => {
        const body = getComputedStyle(document.body);
        const button = getComputedStyle(document.querySelector('.primary-button'));
        const note = getComputedStyle(document.querySelector('.eyebrow'));
        return { body: body.color, background: body.backgroundColor, button: button.color, buttonBackground: button.backgroundColor, note: note.color };
      });
      assert.ok(contrast(colors.body, colors.background) >= 7, `${scheme} body contrast`);
      assert.ok(contrast(colors.note, colors.background) >= 4.5, `${scheme} muted text contrast`);
      assert.ok(contrast(colors.button, colors.buttonBackground) >= 4.5, `${scheme} button contrast`);
      await page.screenshot({ path: `test-results/dishweaver-${scheme}-${width}.png`, fullPage: true });
    }
  }
  const manifest = await (await page.request.get(`${origin}/manifest.webmanifest`)).json();
  assert.equal(manifest.name, 'Dishweaver');
  assert.ok(manifest.icons.every(icon => icon.purpose === 'any'));
  assert.deepEqual(errors, []);
  console.log('PASS: new branding, old recipe/database and preferences retained, old backups readable, new export filename with compatible format, About identity, six light/dark viewport screenshots and contrast checks.');
} finally { await browser.close(); await server?.close(); }
