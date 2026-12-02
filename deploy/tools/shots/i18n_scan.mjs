// строки интерфейса без английского перевода: t('…') без записи в EN и кириллица вне t()
import { readFileSync, readdirSync } from 'node:fs';
const src = readFileSync('web/src/en.ts', 'utf8').replace(/^[\s\S]*?=\s*/, '').replace(/;\s*$/, '');
const EN = new Function('return ' + src)();
const files = ['web/src', 'web/src/screens'].flatMap((d) => readdirSync(d).filter((f) => /\.(tsx?|js)$/.test(f) && f !== 'en.ts').map((f) => d + '/' + f));
const missing = new Map(), raw = new Map();
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) { const k = m[2].replace(/\\'/g, "'"); if (/[а-яё]/i.test(k) && !(k in EN)) missing.set(k, f); }
  // кириллица в строках/JSX вне t(
  const lines = s.split('\n');
  lines.forEach((l, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
    const code = l.replace(/\/\/.*$/, '').replace(/\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g, '');
    for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1).)*[а-яё]+(?:\\.|(?!\1).)*)\1|>([^<>{}]*[а-яё][^<>{}]*)</gi)) raw.set((m[2] ?? m[3]).trim(), f + ':' + (i + 1));
  });
}
console.log('missing t():', missing.size);
console.log('raw cyrillic:', raw.size);
const fs = await import('node:fs');
fs.writeFileSync('.shots/missing.json', JSON.stringify(Object.fromEntries(missing), null, 1));
fs.writeFileSync('.shots/raw.json', JSON.stringify(Object.fromEntries(raw), null, 1));
