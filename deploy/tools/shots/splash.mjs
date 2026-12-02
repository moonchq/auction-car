import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await p.route('**/src/main.tsx', (r) => r.abort()); await p.route('**/assets/*.js', (r) => r.abort());
await p.goto('http://127.0.0.1:8099/');
for (const t of [300, 1200, 2600]) { await p.waitForTimeout(t === 300 ? 300 : t - 300); await p.screenshot({ path: `${out}/sp_${t}.png`, clip: { x: 40, y: 330, width: 310, height: 180 } }); }
await p.evaluate(() => window.__splash.done()); await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/sp_done.png`, clip: { x: 40, y: 330, width: 310, height: 180 } });
await b.close();
