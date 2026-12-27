import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:backup (the runner starts a local server).');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const recipe = { id: '11111111-2222-4333-8444-555555555555', title: 'Backup soup', ingredients: ['1 onion'], steps: ['Simmer.'], servings: '2', time: '', sourceUrl: '', platform: 'Text', creator: '', image: '', sourceText: '', createdAt: 1, updatedAt: 1 };
  const day = 86_400_000;

  await page.goto(origin);
  await page.evaluate(async value => {
    localStorage.clear();
    const store = await import('/src/lib/local-store.ts');
    await store.saveRecipe(value);
  }, recipe);

  // 1. An unpaired cookbook with recipes and no backup shows the last-backup line and reminder.
  await page.reload();
  await page.getByRole('heading', { name: 'Backup soup', exact: true }).waitFor();
  const reminder = page.getByRole('region', { name: 'Cookbook backup reminder' });
  await reminder.waitFor();
  assert.match(await reminder.innerText(), /only on this phone/);
  assert.match(await reminder.innerText(), /Uninstalling Dishweaver/);
  const statusLine = page.locator('.backup-status');
  assert.match(await statusLine.innerText(), /No cookbook backup yet\./);
  assert.match(await statusLine.innerText(), /Uninstalling Dishweaver erases this cookbook\./);

  // 2. Not now hides the reminder for a week, including after a reload.
  await reminder.getByRole('button', { name: 'Not now', exact: true }).click();
  await reminder.waitFor({ state: 'detached' });
  const snooze = await page.evaluate(() => Number(localStorage.getItem('reelcipe-backup-reminder-snooze')));
  assert.ok(snooze > Date.now() + 6 * day && snooze <= Date.now() + 8 * day);
  await page.reload();
  await page.getByRole('heading', { name: 'Backup soup', exact: true }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'Cookbook backup reminder' }).count(), 0);

  // 3. Export backup records the last-backup time and removes the reminder.
  await page.evaluate(() => localStorage.removeItem('reelcipe-backup-reminder-snooze'));
  await page.reload();
  await page.getByRole('heading', { name: 'Backup soup', exact: true }).waitFor();
  await page.getByRole('region', { name: 'Cookbook backup reminder' }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('region', { name: 'Cookbook backup reminder' }).getByRole('button', { name: 'Export backup', exact: true }).click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'dishweaver-backup.json');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.equal(exported.recipes[0].title, 'Backup soup');
  await page.getByRole('region', { name: 'Cookbook backup reminder' }).waitFor({ state: 'detached' });
  assert.match(await page.locator('.backup-status').innerText(), /Last backup:/);
  assert.match(await page.locator('.backup-status').innerText(), /\(1 recipe\)\./);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('reelcipe-backup-info')));
  assert.equal(saved.recipeCount, 1);
  assert.ok(saved.lastBackupAt > Date.now() - 60_000);

  // 4. With a paired cookbook, the status and stale-backup reminder say sync is the second copy.
  await page.evaluate(timestamp => {
    localStorage.setItem('reelcipe-backup-info', JSON.stringify({ lastBackupAt: timestamp, recipeCount: 1 }));
    localStorage.removeItem('reelcipe-backup-reminder-snooze');
    localStorage.setItem('reelcipe-fcc-sync', JSON.stringify({
      version: 1, pairing: { url: 'https://fcc.example.test', token: 'ui-test-token-1234567890' },
      cursor: null, lastSyncAt: timestamp, known: {}, pending: {}, conflicts: [], plan: [],
      lastError: '', lastSummary: '', settled: {},
    }));
  }, Date.now() - 20 * day);
  await page.reload();
  await page.getByRole('heading', { name: 'Backup soup', exact: true }).waitFor();
  await page.getByRole('region', { name: 'Cookbook backup reminder' }).waitFor();
  assert.match(await page.getByRole('region', { name: 'Cookbook backup reminder' }).innerText(), /Family Command Center keeps a second copy of synced recipes/);
  assert.match(await page.locator('.backup-status').innerText(), /Last backup:/);
  assert.match(await page.locator('.backup-status').innerText(), /Family Command Center is your second copy\./);

  assert.deepEqual(errors, []);
  console.log('PASS: backup status shows last-backup time; reminder appears for missing or stale backups; Not now snoozes for a week; export records the backup; paired households see FCC sync as their second copy.');
} finally { await browser.close(); }
