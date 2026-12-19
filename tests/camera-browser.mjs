import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';

// Exercise the real React scanner and real video frames with simulated camera
// hardware. Physical Galaxy lens enumeration still requires an on-device check.
const server = process.env.REELCIPE_TEST_ORIGIN ? null : await createServer({ server: { host: '127.0.0.1', port: 5177, strictPort: true, watch: null } });
await server?.listen();
const browser = await chromium.launch({ channel: process.env.REELCIPE_TEST_BROWSER || 'chrome', headless: true, args: ['--no-sandbox'] });
const origin = process.env.REELCIPE_TEST_ORIGIN || 'http://127.0.0.1:5177';
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error('Browser error:', e.message); });
  page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
  await page.goto(origin);
  await page.evaluate(async () => {
    const reactModule = await import('/node_modules/.vite/deps/react.js');
    const React = reactModule.default || reactModule;
    const domModule = await import('/node_modules/.vite/deps/react-dom_client.js');
    const createRoot = domModule.createRoot || domModule.default.createRoot;
    const { FccScan } = await import('/src/components/fcc-scan.tsx');
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 480;
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#eee'; paint.fillRect(0, 0, 640, 480);
    paint.fillStyle = '#1d2521'; paint.font = '24px sans-serif'; paint.fillText('Camera preview (simulated)', 100, 240);
    const devices = [
      { deviceId: 'wide', label: 'Back camera — wide' },
      { deviceId: 'ultra', label: 'Back camera — ultrawide' },
      { deviceId: 'tele', label: 'Back camera — telephoto' },
      { deviceId: 'front', label: 'Front camera' },
    ].map(d => ({ ...d, kind: 'videoinput', groupId: '' }));
    window.cameraTest = { opened: [], stopped: [], changes: [], deny: false, rejectControls: false, pending: false, results: [], devices };
    const state = window.cameraTest;
    navigator.mediaDevices.enumerateDevices = async () => state.devices;
    navigator.mediaDevices.getUserMedia = async request => {
      state.opened.push(request);
      if (state.deny) throw new DOMException('denied', 'NotAllowedError');
      const id = request.video.deviceId?.exact || 'wide';
      if (!state.devices.some(d => d.deviceId === id)) throw new DOMException('gone', 'NotFoundError');
      paint.fillRect(0, 0, 1, 1);
      const stream = canvas.captureStream(10), track = stream.getVideoTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => { state.stopped.push(id); stop(); };
      const settings = { deviceId: id, zoom: 1, focusMode: 'continuous', focusDistance: 0 };
      track.getSettings = () => ({ ...settings });
      track.getCapabilities = () => id === 'front' ? {} : ({ zoom: { min: 1, max: 8, step: 0.1 }, focusMode: ['continuous', 'single-shot', 'manual'], focusDistance: { min: 0, max: 10, step: 0.1 } });
      track.applyConstraints = async constraints => {
        state.changes.push({ id, ...constraints.advanced[0] });
        if (state.rejectControls) throw new DOMException('unsupported', 'OverconstrainedError');
        Object.assign(settings, constraints.advanced[0]);
      };
      if (state.pending) await new Promise(resolve => { state.release = resolve; });
      return stream;
    };
    document.getElementById('root').style.display = 'none';
    const host = document.createElement('div'); host.style.cssText = 'padding:16px;max-width:430px;margin:auto'; document.body.append(host);
    const root = createRoot(host);
    const render = () => root.render(React.createElement(FccScan, { onResult: text => state.results.push(text), onCancel: () => root.render(null) }));
    setInterval(() => { paint.fillRect(0, 0, 1, 1); }, 100);
    window.cameraRender = render; render();
  });
  const camera = page.getByLabel('Camera', { exact: true });
  await page.getByLabel('Camera zoom').waitFor({ timeout: 10000 }).catch(async error => { console.log(await page.locator('body').innerText()); throw error; });
  assert.equal(await camera.inputValue(), 'wide');
  assert.equal(await camera.locator('option').count(), 4);
  assert.equal(await page.getByLabel('Focus', { exact: true }).inputValue(), 'continuous');
  await camera.selectOption('tele');
  await page.waitForFunction(() => window.cameraTest.stopped.includes('wide'));
  await page.getByRole('button', { name: 'Use as default' }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('reelcipe-default-camera')), 'tele');
  await page.getByLabel('Camera zoom').fill('2.5');
  await page.waitForFunction(() => window.cameraTest.changes.some(c => c.id === 'tele' && c.zoom === 2.5));
  await page.getByLabel('Focus', { exact: true }).selectOption('manual');
  await page.getByLabel('Camera focus distance').fill('3');
  await page.waitForFunction(() => window.cameraTest.changes.some(c => c.id === 'tele' && c.focusDistance === 3));
  await page.getByLabel('Focus', { exact: true }).selectOption('continuous');
  await page.waitForFunction(() => window.cameraTest.changes.at(-1).focusMode === 'continuous');
  assert.equal(await page.evaluate(() => 'focusDistance' in window.cameraTest.changes.at(-1)), false);
  await page.evaluate(() => { window.cameraTest.rejectControls = true; });
  await page.getByLabel('Camera zoom').fill('4');
  await page.getByText("This camera couldn't apply that setting.", { exact: false }).waitFor();
  assert.equal(await page.getByLabel('Camera zoom').inputValue(), '2.5');
  await page.evaluate(() => { window.cameraTest.rejectControls = false; });
  await mkdir('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/camera-controls.png', fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await camera.selectOption('front');
  await page.getByText('Zoom and focus are managed by the phone', { exact: false }).waitFor();
  assert.equal(await page.getByLabel('Camera zoom').count(), 0);
  assert.equal(await page.getByLabel('Focus', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Type a code instead' }).click();
  await page.waitForFunction(() => window.cameraTest.stopped.includes('front'));
  await page.evaluate(() => window.cameraRender());
  await page.getByLabel('Camera zoom').waitFor();
  assert.equal(await camera.inputValue(), 'tele');
  await page.getByRole('button', { name: 'Type a code instead' }).click();
  await page.evaluate(() => { window.cameraTest.devices = window.cameraTest.devices.filter(d => d.deviceId !== 'tele'); window.cameraRender(); });
  await page.getByText('That camera is unavailable.', { exact: false }).waitFor();
  assert.equal(await camera.inputValue(), 'wide');
  await page.getByRole('button', { name: 'Clear default' }).click();
  assert.equal(await page.evaluate(() => localStorage.getItem('reelcipe-default-camera')), null);
  const beforePause = await page.evaluate(() => window.cameraTest.stopped.length);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByText('Camera paused while Dishweaver is in the background.').waitFor();
  assert.ok(await page.evaluate(n => window.cameraTest.stopped.length > n, beforePause));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByLabel('Camera zoom').waitFor();
  await page.getByLabel('Focus', { exact: true }).selectOption('single-shot');
  await page.getByRole('button', { name: 'Refocus', exact: true }).click();
  await page.waitForFunction(() => window.cameraTest.changes.filter(c => c.focusMode === 'single-shot').length >= 2);
  await page.getByRole('button', { name: 'Type a code instead' }).click();
  await page.evaluate(() => { window.cameraTest.deny = true; window.cameraTest.beforeDenied = window.cameraTest.opened.length; window.cameraRender(); });
  await page.getByRole('alert').waitFor();
  assert.equal(await page.evaluate(() => window.cameraTest.opened.length - window.cameraTest.beforeDenied), 1);
  await page.getByRole('button', { name: 'Type a code instead' }).click();
  await page.evaluate(() => { window.cameraTest.deny = false; window.cameraTest.pending = true; window.cameraRender(); });
  await page.waitForFunction(() => !!window.cameraTest.release);
  await page.getByRole('button', { name: 'Type a code instead' }).click();
  const stopped = await page.evaluate(() => window.cameraTest.stopped.length);
  await page.evaluate(() => window.cameraTest.release());
  await page.waitForFunction(n => window.cameraTest.stopped.length > n, stopped);
  assert.deepEqual(errors, []);
  console.log('PASS: camera selection, saved default, zoom/manual/continuous focus, rejected controls, unsupported controls, missing default fallback, permission denial, background pause/resume, refocus, and late-stream cleanup.');
} finally { await browser.close(); await server?.close(); }
