// Real-browser end-to-end tests: production bundle, Netlify's headers, real signalling server, desktop + phone.
//   npm run test:browser
import fs from 'node:fs';
import { buildForLocalHelper, serveDir, netlifyHeaders, startPeerServer, launch, check, summary, ensureShots, root } from './lib.mjs';
import { runE2E } from './e2e.mjs';

ensureShots();
const dir = buildForLocalHelper('.tmp-browser-dist', 9500);
const peer = await startPeerServer(9500);
const srv = serveDir(dir, { port: 4180, headers: netlifyHeaders('ws://127.0.0.1:* http://127.0.0.1:*') });
const browser = await launch();
const logs = [];
try {
  for (const mode of (process.env.MODES || 'desktop,phone').split(',')) {
    console.log(`\n=== ${mode} ===`);
    await runE2E(browser, mode, srv.url, logs);
  }
} catch (e) { check(false, 'test crashed: ' + (e.stack || e)); }
console.log('\nconsole problems across both runs:', logs.length ? '\n' + logs.join('\n') : '0  (no console errors, warnings, failed requests or HTTP errors)');
check(logs.length === 0, 'zero console errors');
await browser.close(); await srv.close(); peer.close();
fs.rmSync(dir, { recursive: true, force: true });
const t = summary(); console.log(`\nbrowser e2e: ${t.pass} passed, ${t.fail} failed`);
process.exit(t.fail ? 1 : 0);
