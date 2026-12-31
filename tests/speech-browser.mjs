import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin = process.env.REELCIPE_TEST_ORIGIN;
if (!origin) throw new Error('Run npm run test:speech.');
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 } });
  await context.addInitScript(() => {
    window.androidBridge = {}; window.calls = []; window.listeners = {}; window.nextSpeech = 'flour'; window.denySpeech = false;
    window.voice = { enabled: false, supported: true, status: 'disabled', phase: 'idle', processing: 'device', language: 'en', model: 'Whisper Base English', totalBytes: 147964211, downloadedBytes: 0, storedBytes: 0 };
    const voiceMethods = ['status', 'configure', 'install', 'removeModel', 'start', 'stop', 'cancel', 'removeListener'];
    const methods = ['list', 'readSyncChanges', 'fccStatus', 'readSharedText', 'removeListener', 'getSyncToken'];
    window.Capacitor = { PluginHeaders: [
      ...[{ name: 'OfflineSpeech', methods: voiceMethods }, { name: 'LocalCookbook', methods }, { name: 'App', methods: ['removeListener'] }].map(p => ({ name: p.name, methods: p.methods.map(name => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }]) }))
    ], nativeCallback: (plugin, method, options, callback) => {
      const key = `${plugin}:${options.eventName}`; (window.listeners[key] ||= []).push(callback); return `${key}:${window.listeners[key].length}`;
    }, nativePromise: async (plugin, method, options) => {
      window.calls.push({ plugin, method, options });
      if (plugin === 'OfflineSpeech') {
        const emit = event => (window.listeners['OfflineSpeech:session'] || []).forEach(fn => fn(event));
        if (method === 'status') return { ...window.voice };
        if (method === 'configure') { window.voice.enabled = options.enabled; window.voice.status = options.enabled ? window.voice.storedBytes ? 'ready' : 'model-required' : 'disabled'; return { ...window.voice }; }
        if (method === 'install') return new Promise((resolve, reject) => { window.voiceTransfer = { resolve: () => { Object.assign(window.voice, { status: 'ready', storedBytes: 147964211, downloadedBytes: 147964211 }); resolve({ ...window.voice }); }, reject }; });
        if (method === 'removeModel') { Object.assign(window.voice, { status: 'model-required', storedBytes: 0, downloadedBytes: 0 }); return { ...window.voice }; }
        if (method === 'start') { window.speechId = options.id; if (window.denySpeech) throw new Error('Microphone permission denied. Typing still works.'); emit({ id: options.id, phase: 'recording' }); return {}; }
        if (method === 'stop') { emit({ id: options.id, phase: 'processing' }); emit({ id: options.id, phase: 'review', text: window.nextSpeech }); return {}; }
        if (method === 'cancel') { window.voiceTransfer?.reject(new Error('Speech download cancelled.')); window.voiceTransfer = null; return {}; }
        return {};
      }
      if (method === 'list') return { recipes: [] };
      if (method === 'readSyncChanges') return { changes: [] };
      if (method === 'fccStatus') return { configured: false, connected: false };
      if (method === 'readSharedText') return { text: '' };
      if (method === 'getSyncToken') return { status: 'empty' };
      return {};
    } };
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin);
  await page.getByText('Opening your cookbook...').waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: /^Dictate / }).count(), 0);
  assert.equal(await page.evaluate(() => window.calls.some(c => ['install', 'start'].includes(c.method))), false);
  await page.getByRole('button', { name: 'Voice & speech settings' }).click();
  await page.getByLabel('Enable optional dictation').check();
  await page.getByRole('status').filter({ hasText: 'Model required' }).waitFor();
  await page.getByRole('button', { name: 'Download speech model (141 MiB)', exact: true }).click();
  await page.waitForFunction(() => !!window.voiceTransfer);
  await page.getByRole('button', { name: 'Cancel speech download', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'cancelled' }).waitFor();
  await page.getByRole('button', { name: 'Download speech model (141 MiB)', exact: true }).click();
  await page.waitForFunction(() => !!window.voiceTransfer);
  await page.evaluate(() => { window.voiceTransfer.resolve(); window.voiceTransfer = null; });
  await page.getByRole('status').filter({ hasText: 'Model installed' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add recipe text', exact: true }).click();
  const field = page.locator('#caption');
  await field.fill('2 cups salt\nMix gently.');
  await field.evaluate(el => { el.focus(); el.setSelectionRange(7, 11); });
  await page.getByRole('button', { name: 'Dictate recipe text', exact: true }).click();
  assert.equal(await page.evaluate(() => window.calls.filter(c => c.method === 'start').length), 0, 'opening review does not request the mic');
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await page.getByText('Listening — microphone on', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Stop and review', exact: true }).click();
  await page.getByLabel('Review transcript for recipe text', { exact: true }).waitFor();
  assert.equal(await field.inputValue(), '2 cups salt\nMix gently.', 'review does not change the field');
  await page.getByRole('button', { name: 'Insert reviewed text', exact: true }).click();
  assert.equal(await field.inputValue(), '2 cups flour\nMix gently.', 'the saved selection is replaced');
  await page.waitForFunction(() => document.activeElement?.id === 'caption' && document.activeElement.selectionStart === 12);
  await page.getByRole('button', { name: 'Undo dictation in recipe text' }).click();
  assert.equal(await field.inputValue(), '2 cups salt\nMix gently.');

  async function openAndRecord() {
    await page.getByRole('button', { name: 'Dictate recipe text', exact: true }).click();
    await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  }
  await openAndRecord();
  const stale = await page.evaluate(() => window.speechId);
  await page.getByRole('button', { name: 'Cancel dictation', exact: true }).click();
  await page.evaluate(id => (window.listeners['OfflineSpeech:session'] || []).forEach(fn => fn({ id, phase: 'review', text: 'unwanted overwrite' })), stale);
  assert.equal(await field.inputValue(), '2 cups salt\nMix gently.', 'late results after cancel are ignored');
  await page.evaluate(() => { window.denySpeech = true; });
  await openAndRecord();
  await page.getByRole('alert').filter({ hasText: 'permission denied' }).waitFor();
  assert.equal(await field.inputValue(), '2 cups salt\nMix gently.');
  await page.getByRole('button', { name: 'Cancel dictation', exact: true }).click();
  await page.evaluate(() => { window.denySpeech = false; window.nextSpeech = 'One and a half cups flour'; });
  await openAndRecord();
  await page.getByRole('button', { name: 'Stop and review', exact: true }).click();
  assert.equal(await page.getByLabel('Review transcript for recipe text').inputValue(), 'One and a half cups flour');
  await page.getByRole('button', { name: 'Use suggested formatting in review' }).click();
  assert.equal(await page.getByLabel('Review transcript for recipe text').inputValue(), '1½ cups flour');
  // A changed target must never be silently overwritten by a pending transcript.
  await field.evaluate(el => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Typed while waiting'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.getByRole('button', { name: 'Insert reviewed text', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'field changed' }).waitFor();
  assert.equal(await field.inputValue(), 'Typed while waiting');
  await page.getByRole('button', { name: 'Cancel dictation', exact: true }).click();
  await page.getByRole('dialog', { name: 'Dictate recipe text', exact: true }).waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await field.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Voice & speech settings' }).click();
  await page.getByLabel('Enable optional dictation').uncheck();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: /^Dictate / }).count(), 0);
  assert.equal(await page.evaluate(() => window.calls.some(c => c.method === 'save')), false, 'speech never writes recipes');
  assert.deepEqual(errors, []);
  console.log('PASS: speech defaults off; explicit model download/cancel; no mic before Start; reviewed selection insertion; undo; stale-result rejection; permission denial; optional measurement formatting; changed-field protection; disable keeps manual workflows. Native services are simulated.');
} finally { await browser.close(); }
