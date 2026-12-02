import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
const [out] = process.argv.slice(2);
const b = await chromium.launch();
for (const [name, url, w, h] of [['site_home', 'index.html', 1280, 1000], ['site_terms_m', 'terms.html', 390, 1400], ['site_priv_ru', 'ru/privacy.html', 390, 1200]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto('http://127.0.0.1:8099/cargoo/' + url); await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/${name}.png` });
}
await b.close();
