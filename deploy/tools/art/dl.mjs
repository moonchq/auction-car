// Скачать GLB выбранных моделей. usage: node dl.mjs uid,uid,...
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('models', { recursive: true });
for (const uid of process.argv[2].split(',')) {
  const f = `models/${uid}.glb`;
  if (existsSync(f) && statSync(f).size > 1000) { console.log('есть', uid); continue; }
  let d = null;
  for (let t = 0; t < 20; t++) {
    const r = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`).catch(() => null);
    if (r?.status === 429) { const ra = (Number(r.headers.get('retry-after')) || 60) + 5; console.log('wait', ra); await sleep(ra * 1000); continue; }
    d = r?.ok ? await r.json() : null; break;
  }
  const g = d?.glb; if (!g) { console.log('нет glb', uid, JSON.stringify(d ?? {}).slice(0, 100)); continue; }
  if (g.size > 200e6) { console.log('слишком большая', uid, g.size); continue; }
  execFileSync('curl', ['-sS', '--max-time', '600', '-o', f, g.url]);
  console.log('ok', uid, Math.round(statSync(f).size / 1e6) + 'MB');
  await sleep(4000);
}
