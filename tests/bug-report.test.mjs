import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIssueUrl,
  collectEnvironment,
  createErrorLog,
  formatBugReport,
  issueTitle,
  redactSensitive,
  reportFileName,
} from '../src/lib/bug-report.ts';

const environment = {
  context: 'Browser preview (development or test)',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
  platform: 'Linux armv8l',
  language: 'en-GB',
  online: 'yes',
  displayMode: 'browser',
  screen: '412x915',
  viewport: '412x839',
  pixelRatio: '2.63',
};

test('redaction removes e-mail, links, IPs, paths and tokens', () => {
  const text = redactSensitive('Mail cook@example.com or see https://www.tiktok.com/@cook/video/1?token=secret from 192.168.1.20 or 2001:db8::1 at /home/cook/recipes.json C:\\Users\\cook\\db.sqlite key abcdef0123456789abcdef0123456789 and veryLongTokenValueThatIsOver24Chars');
  assert.ok(!text.includes('cook@example.com'));
  assert.ok(!text.includes('tiktok.com'));
  assert.ok(!text.includes('192.168.1.20'));
  assert.ok(!text.includes('2001:db8::1'));
  assert.ok(!text.includes('/home/cook/recipes.json'));
  assert.ok(!text.includes('C:\\Users\\cook\\db.sqlite'));
  assert.ok(!text.includes('abcdef0123456789abcdef0123456789'));
  assert.ok(!text.includes('veryLongTokenValueThatIsOver24Chars'));
  assert.ok(text.includes('[email]') && text.includes('[url]') && text.includes('[ip]') && text.includes('[path]') && text.includes('[token]'));
  assert.equal(redactSensitive('A normal sentence without secrets.'), 'A normal sentence without secrets.');
});

test('environment collection returns only allowlisted safe fields', () => {
  const win = {
    navigator: { userAgent: 'TestAgent/1.0', platform: 'Android', language: 'en-GB', onLine: true },
    matchMedia: () => ({ matches: false }),
    screen: { width: 412, height: 915 },
    innerWidth: 412,
    innerHeight: 839,
    devicePixelRatio: 2.625,
  };
  const web = collectEnvironment(win, { nativeApp: false });
  assert.equal(web.context, 'Browser preview (development or test)');
  assert.equal(web.screen, '412x915');
  assert.equal(web.viewport, '412x839');
  assert.equal(web.pixelRatio, '2.63');
  assert.deepEqual(Object.keys(web).sort(), ['context', 'displayMode', 'language', 'online', 'pixelRatio', 'platform', 'screen', 'userAgent', 'viewport']);

  const android = collectEnvironment(win, { nativeApp: true });
  assert.equal(android.context, 'Android app (Capacitor WebView)');
  assert.equal(android.displayMode, 'android-app');

  const standalone = collectEnvironment({ ...win, matchMedia: () => ({ matches: true }) });
  assert.equal(standalone.displayMode, 'standalone');
  assert.equal(standalone.context, 'Browser preview (development or test)');
});

test('error log keeps the last five messages, capped and redacted', () => {
  const log = createErrorLog();
  for (let i = 1; i <= 7; i++) log.add(`Failure ${i} at https://example.com/private/${i} ` + 'x'.repeat(300));
  const errors = log.list();
  assert.equal(errors.length, 5);
  assert.equal(errors[0].message.startsWith('Failure 3'), true);
  assert.equal(errors[4].message.startsWith('Failure 7'), true);
  assert.ok(errors.every(error => error.message.length <= 200));
  assert.ok(errors.every(error => !error.message.includes('https://')));
  assert.ok(errors.every(error => typeof error.at === 'string'));
});

test('formatted report has the expected sections, notes and no private data', () => {
  const errors = [{ at: '2026-12-22T00:00:00.000Z', message: 'Import failed for https://secret.example/recipe?token=abc' }];
  const report = formatBugReport({ version: '0.2.14', environment, errors, notes: 'Steps: tap Import, then wait.', now: new Date('2026-12-22T00:05:00.000Z') });
  assert.match(report, /^Dishweaver bug report\nGenerated: 2026-12-22T00:05:00.000Z/);
  assert.match(report, /- Version: 0\.2\.14/);
  assert.match(report, /- Context: Browser preview \(development or test\)/);
  assert.match(report, /- Screen: 412x915/);
  assert.match(report, /Recent errors\n- \[2026-12-22T00:00:00\.000Z\] Import failed for \[url\]/);
  assert.match(report, /What the user added\nSteps: tap Import, then wait\./);
  assert.ok(!report.includes('secret.example'));
  assert.ok(!report.includes('pairing'));
  assert.ok(!report.includes('recipe-'));
});

test('report with no notes shows a placeholder and no captured errors is explicit', () => {
  const report = formatBugReport({ version: '0.2.14', environment, now: new Date('2026-12-22T00:05:00.000Z') });
  assert.match(report, /Recent errors\n- None captured/);
  assert.match(report, /What the user added\n\(none provided\)/);
});

test('GitHub issue URL is correctly encoded and body is capped at 6000 characters', () => {
  const url = buildIssueUrl({ version: '0.2.14', environment, notes: 'Import button does nothing & shows "error"\nSecond line', now: new Date('2026-12-22T00:05:00.000Z') });
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, 'https://github.com/MadZombie83/Dishweaver/issues/new');
  assert.equal(parsed.searchParams.get('title'), '[Bug] Import button does nothing & shows "error"');
  assert.match(parsed.searchParams.get('body') ?? '', /What the user added\nImport button does nothing & shows "error"\nSecond line/);

  const longNotes = 'A'.repeat(2000) + '\n' + 'B'.repeat(9000);
  const longUrl = buildIssueUrl({ version: '0.2.14', environment, notes: longNotes, now: new Date('2026-12-22T00:05:00.000Z') });
  const longBody = new URL(longUrl).searchParams.get('body') ?? '';
  assert.ok(longBody.length <= 6000);
  assert.match(longBody, /Report shortened to fit a GitHub issue link/);
});

test('issue title is short, single line, with a fallback', () => {
  assert.equal(issueTitle(''), '[Bug] Bug report');
  assert.equal(issueTitle('   \n  '), '[Bug] Bug report');
  assert.equal(issueTitle('First line\nSecond line'), '[Bug] First line');
  assert.ok(issueTitle('x'.repeat(300)).length <= 86);
});

test('download file name uses the app, safe version and UTC timestamp', () => {
  const name = reportFileName('0.2.14', new Date('2026-12-22T00:05:09.000Z'));
  assert.equal(name, 'bug-report-dishweaver-0.2.14-20261222-000509.txt');
  assert.equal(reportFileName('bad/version value', new Date('2026-12-22T00:05:09.000Z')), 'bug-report-dishweaver-bad-version-value-20261222-000509.txt');
});
