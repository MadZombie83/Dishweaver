import { createServer } from 'vite';
import { spawn } from 'node:child_process';

const suites = ['browser', 'reliability', 'camera', 'branding', 'security', 'accessibility', 'categories', 'qwen', 'fcc', 'backup', 'speech'];
const requested = process.argv.slice(2);
const selected = !requested.length || requested.includes('all') ? suites : requested;
if (selected.some(name => !suites.includes(name))) throw new Error(`Choose: ${suites.join(', ')}, or all`);
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true, watch: null, hmr: false } });
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  for (const name of selected) {
    console.log(`Running ${name} browser checks at ${origin}`);
    await new Promise((resolve, reject) => {
      const file = name === 'browser' ? 'tests/browser.mjs' : `tests/${name}-browser.mjs`;
      const child = spawn(process.execPath, [file], {
        stdio: 'inherit',
        env: { ...process.env, REELCIPE_TEST_ORIGIN: origin, REELCIPE_TEST_BROWSER: process.env.REELCIPE_TEST_BROWSER || 'chrome' },
      });
      child.once('error', reject);
      child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`${name} checks failed (${signal || code})`)));
    });
  }
} finally { await server.close(); }
