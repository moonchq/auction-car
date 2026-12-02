// Поиск моделей: только скачиваемые, CC BY / CC0, без низкополигональных и деталей. Кандидаты → cands.json
import { readFileSync, writeFileSync } from 'node:fs';
const CARS = Object.fromEntries(Object.entries(JSON.parse(readFileSync('cars.json'))).map(([k, v]) => [k, v.slice(1)]));
const BAD = /(low ?poly|lowpoly|wheel|rim|interior|engine|toy|lego|cartoon|crash|wreck|police|taxi|livery|chassis|tire|seat|steering|game ready low|rc car|drift ?car|rally|race ?car|gta|stance|rusty|abandoned|destroyed)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};
for (const [id, qs] of Object.entries(CARS)) {
  const seen = new Map();
  for (const q of [...new Set(qs)]) {
    const p = new URLSearchParams({ type: 'models', downloadable: 'true', q, count: '24', sort_by: '-likeCount' }); p.append('licenses', 'by'); p.append('licenses', 'cc0');
    let j = { results: [] };
    for (let t = 0; t < 5; t++) { const r = await fetch('https://api.sketchfab.com/v3/search?' + p); if (r.status === 429) { await sleep(30000); continue; } j = r.ok ? await r.json() : j; break; }
    for (const x of j.results ?? []) {
      if (seen.has(x.uid) || BAD.test(x.name) || (x.faceCount ?? 0) > 3_000_000 || (x.faceCount ?? 0) < 20_000) continue;
      seen.set(x.uid, { uid: x.uid, name: x.name, author: x.user?.displayName || x.user?.username, license: x.license?.label, page: x.viewerUrl, faces: x.faceCount, likes: x.likeCount });
    }
    await sleep(800);
  }
  out[id] = [...seen.values()].slice(0, 8);
  console.log(id, out[id].length, out[id].map((m) => m.name.slice(0, 30) + ' ♥' + m.likes).join(' | '));
}
writeFileSync('cands.json', JSON.stringify(out, null, 1));
