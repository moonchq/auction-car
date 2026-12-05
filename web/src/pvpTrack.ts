// Геометрия трасс PvP для показа: сервер присылает участки [тип, длина м], здесь — форма каждой трассы
// (повороты участков в градусах). Только картинка: время и события гонки считает сервер.

// поворот каждого участка (+ вправо, − влево), по порядку участков трассы на сервере
const TURNS: Record<string, number[]> = {
  drag: [0, 0],                                         // длинная прямая
  highway: [0, 0, 24, 0, -30, 0],                       // широкая дорога, длинные прямые и плавные изгибы
  city: [0, 90, 0, -90, 80, 0, -95, 35],                // техничная: короткие прямые и связки поворотов
  mountain: [0, 115, -80, 125, 0, -85, 120, 0],         // серпантин: повороты то влево, то вправо
  rally: [0, 25, -100, 35, 70, -40, 0, 20],             // узкая извилистая грунтовка
  hairpin: [0, 0, 180, 0, -180, 0, 180, 0, -45],        // три разворота на 180°
  circuit: [0, 0, 90, 0, 90, 0, 90, 0, 90],             // замкнутое кольцо
};
const WIDTH: Record<string, number> = { drag: 16, highway: 16, circuit: 13, city: 9, mountain: 10, rally: 8, hairpin: 10 };
const FALLBACK: Record<string, number> = { launch: 0, straight: 0, fast: 30, slow: 90, rough: 0 };
const STEP = 3, PRE = 60, POST = 160;

export type Track = {
  id: string; closed: boolean; width: number; total: number; step: number; pre: number;
  xs: Float32Array; ys: Float32Array; hs: Float32Array; turn: Uint8Array; sector: Int8Array;
  starts: number[];                    // начало каждого участка, м
  box: { minX: number; maxX: number; minY: number; maxY: number };
  trees: { x: number; y: number; r: number; k: number }[];
};

const smooth = (u: number) => u * u * (3 - 2 * u);
function hash(n: number) { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }

export function buildTrack(id: string, sectors: [string, number][]): Track {
  const turns = TURNS[id]?.length === sectors.length ? TURNS[id] : sectors.map(([t], i) => (FALLBACK[t] ?? 0) * (i % 2 ? -1 : 1));
  const closed = id === 'circuit';
  const total = sectors.reduce((a, [, l]) => a + l, 0);
  const starts: number[] = []; { let a = 0; for (const [, l] of sectors) { starts.push(a); a += l; } }
  const n = Math.round(total / STEP);
  const xs: number[] = [0], ys: number[] = [0], hs: number[] = [-Math.PI / 2], turn: number[] = [0], sec: number[] = [0];
  let x = 0, y = 0, h = -Math.PI / 2;
  for (let k = 1; k <= n; k++) {
    const s = (k / n) * total;
    let i = 0; while (i < sectors.length - 1 && s > starts[i + 1]) i++;
    const [type, len] = sectors[i];
    const u = Math.min(1, (s - starts[i]) / len);
    const base = turns.slice(0, i).reduce((a, b) => a + b, 0);
    const wob = type === 'rough' ? Math.sin(u * Math.PI * 4) * 0.16 * Math.sin(u * Math.PI) : 0;
    const head = -Math.PI / 2 + ((base + turns[i] * smooth(u)) * Math.PI) / 180 + wob;
    const ds = total / n;
    x += Math.cos((h + head) / 2) * ds; y += Math.sin((h + head) / 2) * ds; h = head;
    xs.push(x); ys.push(y); hs.push(h); turn.push(Math.abs(turns[i]) >= 60 ? 1 : 0); sec.push(i);
  }
  if (closed) {
    // кольцо замыкается: ошибку построения распределяем вдоль круга
    const ex = xs[n] - xs[0], ey = ys[n] - ys[0];
    for (let k = 0; k <= n; k++) { xs[k] -= (ex * k) / n; ys[k] -= (ey * k) / n; }
  }
  // запас дороги до старта и после финиша (на кольце — продолжение круга)
  const pre = closed ? 0 : Math.round(PRE / STEP), post = closed ? 0 : Math.round(POST / STEP);
  const X: number[] = [], Y: number[] = [], H: number[] = [], T: number[] = [], S: number[] = [];
  for (let k = pre; k >= 1; k--) { X.push(xs[0] - Math.cos(hs[0]) * k * STEP); Y.push(ys[0] - Math.sin(hs[0]) * k * STEP); H.push(hs[0]); T.push(0); S.push(-1); }
  for (let k = 0; k <= n; k++) { X.push(xs[k]); Y.push(ys[k]); H.push(hs[k]); T.push(turn[k]); S.push(sec[k]); }
  for (let k = 1; k <= post; k++) { X.push(xs[n] + Math.cos(hs[n]) * k * STEP); Y.push(ys[n] + Math.sin(hs[n]) * k * STEP); H.push(hs[n]); T.push(0); S.push(-1); }
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  const width = WIDTH[id] ?? 10;
  const tr: Track = { id, closed, width, total, step: total / n, pre: pre * STEP, xs: Float32Array.from(X), ys: Float32Array.from(Y), hs: Float32Array.from(H),
    turn: Uint8Array.from(T), sector: Int8Array.from(S), starts, box, trees: [] };
  // деревья и камни вдоль дороги — не на асфальте (проверка по всей трассе)
  const clear = (px: number, py: number, r: number) => {
    for (let k = 0; k < tr.xs.length; k += 2) { const dx = tr.xs[k] - px, dy = tr.ys[k] - py; if (dx * dx + dy * dy < (width / 2 + r + 2) ** 2) return false; }
    return true;
  };
  for (let k = 0, j = 0; k < tr.xs.length; k += 4, j++) {
    for (const side of [-1, 1]) {
      const q = hash(j * 2 + (side > 0 ? 1 : 0) + id.length * 977);
      if (q < 0.35) continue;
      const off = width / 2 + 4 + hash(j * 7 + side) * 16, r = 1.6 + hash(j * 13 + side) * 2.2;
      const nx = -Math.sin(tr.hs[k]), ny = Math.cos(tr.hs[k]);
      const px = tr.xs[k] + nx * off * side, py = tr.ys[k] + ny * off * side;
      if (clear(px, py, r)) tr.trees.push({ x: px, y: py, r: q > 0.9 ? r * 0.45 : r, k: q > 0.9 ? 1 : 0 });
    }
  }
  return tr;
}

// точка трассы на расстоянии s от старта: координаты и направление
export function sample(tr: Track, s: number) {
  let d = tr.closed ? ((s % tr.total) + tr.total) % tr.total : Math.max(-tr.pre, s);
  const f = (d + tr.pre) / tr.step;
  const i = Math.min(tr.xs.length - 2, Math.max(0, Math.floor(f))), u = Math.min(1, Math.max(0, f - i));
  let dh = tr.hs[i + 1] - tr.hs[i]; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
  return { x: tr.xs[i] + (tr.xs[i + 1] - tr.xs[i]) * u, y: tr.ys[i] + (tr.ys[i + 1] - tr.ys[i]) * u, h: tr.hs[i] + dh * u };
}

// SVG-путь основной части трассы в квадрате size×size (для превью и мини-карты)
export function trackSvg(tr: Track, size: number, pad = 6) {
  const { minX, maxX, minY, maxY } = tr.box;
  const k = (size - 2 * pad) / Math.max(maxX - minX, maxY - minY, 1);
  const ox = (size - (maxX - minX) * k) / 2 - minX * k, oy = (size - (maxY - minY) * k) / 2 - minY * k;
  const a = tr.pre / tr.step | 0, b = a + Math.round(tr.total / tr.step);
  let d = '';
  for (let i = a; i <= b; i += 2) d += `${i === a ? 'M' : 'L'}${(ox + tr.xs[i] * k).toFixed(1)} ${(oy + tr.ys[i] * k).toFixed(1)}`;
  if (tr.closed) d += 'Z';
  const at = (i: number) => ({ x: ox + tr.xs[i] * k, y: oy + tr.ys[i] * k });
  return { d, start: at(a), finish: at(b), map: (x: number, y: number) => ({ x: ox + x * k, y: oy + y * k }) };
}
