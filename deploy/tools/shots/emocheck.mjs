// проверка: все эмодзи в файлах есть в премиум-наборе
import { readFileSync } from 'node:fs';
import { PREMIUM } from '/home/user/auction-car/tgcloud/lib/premium_emoji.js';
const re = /\p{Extended_Pictographic}(‍\p{Extended_Pictographic}|️|⃣)*|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
for (const f of process.argv.slice(2)) {
  const s = readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const bad = new Set();
  for (const m of s.matchAll(re)) { const e = m[0]; if (!PREMIUM[e] && !PREMIUM[e.replace(/️/g, '')] && !PREMIUM[e + '️']) bad.add(e); }
  if (bad.size) console.log(f, [...bad].join(' '));
}
