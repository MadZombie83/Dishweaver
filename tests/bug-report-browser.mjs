import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:bug-report (the runner starts a local server).');
const { version: appVersion } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  // Keep the GitHub issue tab local so the test checks the URL without the internet.
  let issueRequestUrl = '';
  await context.route('https://github.com/MadZombie83/Dishweaver/issues/new**', route => {
    issueRequestUrl = route.request().url();
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>New issue</title>' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({ state: 'hidden' });

  const trigger = page.locator('.topbar').getByRole('button', { name: 'Report a bug', exact: true });
  assert.equal(await trigger.count(), 1, 'top bar has one Report a bug button');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: 'Report a bug', exact: true }).waitFor();
  assert.equal(await dialog.getByText('Dishweaver collected the details below on this phone. Nothing is sent until you choose Copy, Download or Open GitHub issue.', { exact: true }).count(), 1);

  const preview = dialog.getByLabel('Collected details (read only)', { exact: true });
  assert.equal(await preview.evaluate(element => element.readOnly), true, 'collected details are read only');
  const automaticReport = await preview.inputValue();
  assert.match(automaticReport, /^Dishweaver bug report\n/);
  assert.ok(automaticReport.includes(`- Version: ${appVersion}\n`), 'report shows the app version');
  assert.match(automaticReport, /- Context: Browser preview \(development or test\)\n/);
  assert.match(automaticReport, /- Display mode: browser\n/);
  assert.match(automaticReport, /What the user added\n\(none provided\)/);

  const notes = 'Copy, download and issue test\nSteps: open the dialog.';
  await dialog.getByLabel('What happened? (optional)', { exact: true }).fill(notes);

  await dialog.getByRole('button', { name: 'Copy report', exact: true }).click();
  await dialog.getByRole('status').filter({ hasText: 'Report copied to the clipboard.' }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^Dishweaver bug report\n/);
  assert.ok(copied.includes(`- Version: ${appVersion}\n`), 'copied report shows the app version');
  assert.ok(copied.includes(`What the user added\n${notes}`), 'copied report includes the user notes');
  assert.match(copied, /Nothing is sent until the user chooses to copy, download or open a GitHub issue\.\n?$/);

  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download report', exact: true }).click();
  const download = await downloadPromise;
  assert.ok(download.suggestedFilename().startsWith(`bug-report-dishweaver-${appVersion}-`), 'download name contains the app version');
  assert.match(download.suggestedFilename(), /^bug-report-dishweaver-[0-9A-Za-z._-]+-\d{8}-\d{6}\.txt$/);
  const downloaded = await readFile(await download.path(), 'utf8');
  assert.equal(downloaded, copied, 'downloaded report matches the copied report');
  await dialog.getByRole('status').filter({ hasText: 'Report downloaded.' }).waitFor();

  const issuePagePromise = context.waitForEvent('page');
  await dialog.getByRole('button', { name: 'Open GitHub issue', exact: true }).click();
  const issuePage = await issuePagePromise;
  await issuePage.waitForLoadState('domcontentloaded');
  await dialog.getByRole('status').filter({ hasText: 'Opened a new GitHub issue in a new tab. Check the text before you submit it.' }).waitFor();
  const issueUrl = new URL(issueRequestUrl || issuePage.url());
  assert.equal(issueUrl.origin, 'https://github.com');
  assert.equal(issueUrl.pathname, '/MadZombie83/Dishweaver/issues/new');
  assert.equal(issueUrl.searchParams.get('title'), '[Bug] Copy, download and issue test');
  const issueBody = issueUrl.searchParams.get('body') || '';
  assert.match(issueBody, /^Dishweaver bug report\n/);
  assert.ok(issueBody.includes(`- Version: ${appVersion}\n`), 'GitHub issue body shows the app version');
  assert.ok(issueBody.includes(`What the user added\n${notes}`), 'GitHub issue body includes the user notes');
  await issuePage.close();

  await dialog.locator('.bug-report-actions').getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('PASS: Report a bug dialog opens from the top bar, shows read-only diagnostics, and its Copy report, Download report and Open GitHub issue actions work with the user notes.');
} finally { await browser.close(); }
