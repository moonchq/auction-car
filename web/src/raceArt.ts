// Графика гонки 1 на 1 (вид сверху): оформление трасс, текстуры земли и асфальта, деревья и дома, машина.
// Только картинка — на исход гонки не влияет. Все размеры — в метрах мира (холст уже масштабирован).
import type { Track } from './pvpTrack';

export type Theme = {
  ground: [string, string, string];      // основной, пятна, травинки/крошка
  stripes?: boolean;                     // полосы стриженого газона (кольцо)
  road: string; roadSpeck: string;       // асфальт (или грунт) и вкрапления
  shoulder: string;                      // обочина / тротуар
  edge: string | null;                   // сплошная по краю (null — нет)
  center: string | null; dash: [number, number] | null; // осевая
  ruts?: string;                         // колея на грунте
  deco: 'tree' | 'pine' | 'house' | 'bush' | 'rock';
  leaf: [string, string, string];        // крона: тень, цвет, блик
};

export const THEME: Record<string, Theme> = {
  highway: { ground: ['#2e5532', '#284c2c', '#3c6a3c'], road: '#3a3d47', roadSpeck: '#4a4e5a', shoulder: '#77756b', edge: '#f1f2f4', center: '#f1f2f4', dash: [4, 7], deco: 'tree', leaf: ['#1b3a22', '#2f6a3b', '#4c9152'] },
  drag: { ground: ['#6b6a3c', '#5d5c33', '#80794a'], road: '#2e3038', roadSpeck: '#3d404b', shoulder: '#a39572', edge: '#f1f2f4', center: '#ffd23f', dash: [6, 6], deco: 'bush', leaf: ['#3b3e1f', '#5f6a2c', '#7f8a3a'] },
  city: { ground: ['#4a4d55', '#43464e', '#565961'], road: '#2a2c33', roadSpeck: '#363944', shoulder: '#6d707a', edge: '#e9ebef', center: '#f5c542', dash: null, deco: 'house', leaf: ['#1c2a20', '#2c5a34', '#468a4d'] },
  mountain: { ground: ['#394a33', '#32422d', '#4a5c3e'], road: '#383a42', roadSpeck: '#474a54', shoulder: '#7b7465', edge: '#f1f2f4', center: '#f1f2f4', dash: [3, 5], deco: 'pine', leaf: ['#15281a', '#21452a', '#356a3d'] },
  rally: { ground: ['#4c5a2e', '#435128', '#5d6b37'], road: '#8b6c46', roadSpeck: '#a08055', shoulder: '#6d5537', edge: null, center: null, dash: null, ruts: '#6e5434', deco: 'pine', leaf: ['#16281a', '#244a2c', '#3a6e3f'] },
  hairpin: { ground: ['#596453', '#4f5a4a', '#6d7866'], road: '#383a43', roadSpeck: '#474b56', shoulder: '#948e81', edge: '#f1f2f4', center: '#f1f2f4', dash: [3, 4], deco: 'rock', leaf: ['#1a2c1e', '#2b4d31', '#456f48'] },
  circuit: { ground: ['#2f6a35', '#2a6030', '#3a7c40'], stripes: true, road: '#34363e', roadSpeck: '#41444f', shoulder: '#c8b98f', edge: '#f1f2f4', center: null, dash: null, deco: 'tree', leaf: ['#1b3a22', '#2f6a3b', '#4c9152'] },
};
export const themeOf = (id: string) => THEME[id] ?? THEME.highway;

function rnd(seed: number) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }

// текстура земли: пятна, травинки или крошка; плитка 256 px = 32 м
export function groundPattern(ctx: CanvasRenderingContext2D, th: Theme) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; const r = rnd(7);
  g.fillStyle = th.ground[0]; g.fillRect(0, 0, 256, 256);
  if (th.stripes) { g.fillStyle = th.ground[1]; for (let y = 0; y < 256; y += 64) g.fillRect(0, y, 256, 32); }
  for (let i = 0; i < 70; i++) {
    const x = r() * 256, y = r() * 256, rad = 6 + r() * 22;
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      gr.addColorStop(0, (r() < 0.5 ? th.ground[1] : th.ground[2]) + '88'); gr.addColorStop(1, th.ground[0] + '00');
      g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y + dy, rad, 0, 7); g.fill();
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = r() * 256, y = r() * 256; g.fillStyle = r() < 0.5 ? th.ground[2] : th.ground[1];
    g.globalAlpha = 0.35 + r() * 0.4; g.fillRect(x, y, 1 + r() * 1.5, 2 + r() * 3);
  }
  g.globalAlpha = 1;
  const p = ctx.createPattern(c, 'repeat')!; p.setTransform(new DOMMatrix().scale(32 / 256)); return p;
}

// текстура покрытия дороги: мелкая крошка; плитка 128 px = 8 м
export function roadPattern(ctx: CanvasRenderingContext2D, th: Theme) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const r = rnd(11);
  g.fillStyle = th.road; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) { g.fillStyle = r() < 0.6 ? th.roadSpeck : 'rgba(0,0,0,.35)'; g.globalAlpha = 0.25 + r() * 0.45; g.fillRect(r() * 128, r() * 128, 1, 1); }
  for (let i = 0; i < 6; i++) { g.globalAlpha = 0.12; g.fillStyle = '#000'; g.beginPath(); g.ellipse(r() * 128, r() * 128, 8 + r() * 14, 4 + r() * 8, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const p = ctx.createPattern(c, 'repeat')!; p.setTransform(new DOMMatrix().scale(8 / 128)); return p;
}

// линия, сдвинутая от оси трассы на off метров (край дороги, колея)
export function offsetPath(tr: Track, off: number) {
  const p = new Path2D();
  for (let i = 0; i < tr.xs.length; i++) {
    const x = tr.xs[i] - Math.sin(tr.hs[i]) * off, y = tr.ys[i] + Math.cos(tr.hs[i]) * off;
    i ? p.lineTo(x, y) : p.moveTo(x, y);
  }
  if (tr.closed) p.closePath();
  return p;
}

// деревья, ели, кусты, камни и дома вдоль дороги
export function drawDeco(ctx: CanvasRenderingContext2D, th: Theme, tz: { x: number; y: number; r: number; k: number }, seed: number) {
  const { x, y } = tz; let r = tz.r;
  const kind = tz.k ? 'rock' : th.deco;
  if (kind === 'rock') {
    const q = rnd(seed + 3); r = tz.k ? r * 1.3 : r * 0.8;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 0.5, y + 0.7, r, r * 0.85, 0, 0, 7); ctx.fill();
    ctx.beginPath(); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, d = r * (0.75 + q() * 0.3); i ? ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) : ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath();
    const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(0, '#9aa0a8'); g.addColorStop(1, '#4b5058'); ctx.fillStyle = g; ctx.fill();
    return;
  }
  if (kind === 'house') {
    const q = rnd(seed + 5); const w = r * 1.15 * (0.8 + q() * 0.5), h = r * 1.15 * (0.8 + q() * 0.5), a = q() * 0.5 - 0.25;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.fillRect(-w + 1.2, -h + 1.5, w * 2, h * 2);
    const roofs = ['#6b5a4e', '#5d6470', '#7a4f45', '#4f5763', '#8a8577'];
    ctx.fillStyle = roofs[Math.floor(q() * roofs.length)]; ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(-w, -h, w * 2, h * 0.35);
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.25; ctx.strokeRect(-w, -h, w * 2, h * 2);
    ctx.fillStyle = '#9aa0a8'; for (let i = 0; i < 2; i++) ctx.fillRect(-w * 0.6 + q() * w, -h * 0.6 + q() * h, 0.9, 0.7);
    ctx.restore();
    return;
  }
  // тень
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.arc(x + r * 0.3, y + r * 0.38, r * (kind === 'bush' ? 0.7 : 0.85), 0, 7); ctx.fill();
  if (kind === 'pine') {
    // ель сверху: ярусы мягких «зубцов» от тёмного к светлому и светлая макушка
    const q = rnd(seed + 13), rot = q() * 6.283;
    for (const [k, col] of [[1, th.leaf[0]], [0.78, th.leaf[1]], [0.52, th.leaf[2]]] as [number, string][]) {
      ctx.fillStyle = col; ctx.beginPath();
      const n = 22;
      for (let i = 0; i <= n; i++) { const a = rot + (i / n) * 6.283, d = r * 0.9 * k * (i % 2 ? 0.84 : 1); i ? ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d) : ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(x - r * 0.12, y - r * 0.12, r * 0.18, 0, 7); ctx.fill();
    return;
  }
  const rr = kind === 'bush' ? r * 0.7 : r;
  const q = rnd(seed + 9);
  // крона из нескольких шаров
  const lobes = kind === 'bush' ? 3 : 5;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * 6.283 + q(), d = rr * 0.38;
    const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d, cr = rr * (0.55 + q() * 0.2);
    const g = ctx.createRadialGradient(cx - cr * 0.35, cy - cr * 0.35, cr * 0.1, cx, cy, cr);
    g.addColorStop(0, th.leaf[2]); g.addColorStop(0.65, th.leaf[1]); g.addColorStop(1, th.leaf[0]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, 7); ctx.fill();
  }
  const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.3, rr * 0.05, x, y, rr * 0.6);
  g.addColorStop(0, th.leaf[2]); g.addColorStop(1, th.leaf[1]); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr * 0.55, 0, 7); ctx.fill();
}

export function shade(hex: string, k: number) {
  const n = parseInt((hex || '#888888').slice(1), 16); const f = (c: number) => Math.round(Math.max(0, Math.min(255, k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// машина сверху (нос вверх, длина ~4,8 м): кузов цвета машины, стёкла, фары, стопы, зеркала;
// под машиной — подсветка игрока (своя — оранжевая, соперник — синий); фары светят в дождь и туман
export function drawCar(ctx: CanvasRenderingContext2D, o: { x: number; y: number; h: number; color: string; ring: string; spd: number; dead: boolean; scale: number; lights: number; t: number }) {
  const { color, spd, dead } = o;
  ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.h + Math.PI / 2); ctx.scale(o.scale, o.scale);
  // подсветка игрока
  const pulse = 0.75 + Math.sin(o.t * 4) * 0.25;
  const rg = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 4.2); rg.addColorStop(0, rgba(o.ring, 0.42 * pulse)); rg.addColorStop(1, rgba(o.ring, 0));
  ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 4.4, 0, 0, 7); ctx.fill();
  // свет фар
  if (o.lights > 0 && !dead) {
    for (const sx of [-0.62, 0.62]) {
      const g = ctx.createLinearGradient(0, -2.4, 0, -13); g.addColorStop(0, `rgba(255,246,214,${0.45 * o.lights})`); g.addColorStop(1, 'rgba(255,246,214,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx - 0.25, -2.4); ctx.lineTo(sx * 2.6 - 1.6, -13); ctx.lineTo(sx * 2.6 + 1.6, -13); ctx.lineTo(sx + 0.25, -2.4); ctx.closePath(); ctx.fill();
    }
  }
  // световой след на скорости
  if (spd > 8 && !dead) {
    const len = Math.min(6, spd / 14);
    for (const sx of [-0.66, 0.66]) {
      const g = ctx.createLinearGradient(0, 2.4, 0, 2.4 + len); g.addColorStop(0, 'rgba(255,70,60,.55)'); g.addColorStop(1, 'rgba(255,70,60,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 0.28; ctx.beginPath(); ctx.moveTo(sx, 2.4); ctx.lineTo(sx, 2.4 + len); ctx.stroke();
    }
  }
  // тень
  ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.beginPath(); ctx.roundRect(-0.95, -2.25, 2.3, 4.95, 0.9); ctx.fill();
  // колёса
  ctx.fillStyle = '#0d0e12';
  for (const [wx, wy] of [[-1.12, -1.75], [0.84, -1.75], [-1.14, 0.95], [0.86, 0.95]]) { ctx.beginPath(); ctx.roundRect(wx, wy, 0.28, 0.95, 0.1); ctx.fill(); }
  const c = dead ? '#5d6477' : color;
  // кузов: узкий нос, широкие задние крылья
  const body = new Path2D();
  body.moveTo(-0.62, -2.42); body.bezierCurveTo(-0.2, -2.56, 0.2, -2.56, 0.62, -2.42);
  body.bezierCurveTo(0.92, -2.25, 0.98, -1.9, 0.96, -1.5); body.lineTo(0.98, -0.2); body.bezierCurveTo(1.06, 0.4, 1.06, 1.3, 1.02, 1.9);
  body.bezierCurveTo(1.0, 2.3, 0.78, 2.44, 0.5, 2.46); body.lineTo(-0.5, 2.46); body.bezierCurveTo(-0.78, 2.44, -1.0, 2.3, -1.02, 1.9);
  body.bezierCurveTo(-1.06, 1.3, -1.06, 0.4, -0.98, -0.2); body.lineTo(-0.96, -1.5); body.bezierCurveTo(-0.98, -1.9, -0.92, -2.25, -0.62, -2.42); body.closePath();
  const bg = ctx.createLinearGradient(-1.05, 0, 1.05, 0);
  bg.addColorStop(0, shade(c, -0.45)); bg.addColorStop(0.22, shade(c, -0.05)); bg.addColorStop(0.5, shade(c, 0.22)); bg.addColorStop(0.78, shade(c, -0.05)); bg.addColorStop(1, shade(c, -0.45));
  ctx.fillStyle = bg; ctx.fill(body);
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 0.06; ctx.stroke(body);
  // зеркала
  ctx.fillStyle = shade(c, -0.3); ctx.beginPath(); ctx.ellipse(-1.06, -0.72, 0.16, 0.1, -0.3, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(1.06, -0.72, 0.16, 0.1, 0.3, 0, 7); ctx.fill();
  // лобовое, крыша, заднее стекло
  const glass = ctx.createLinearGradient(0, -1.3, 0, -0.35); glass.addColorStop(0, '#2a3550'); glass.addColorStop(1, '#0a0f1c');
  ctx.fillStyle = glass; ctx.beginPath(); ctx.moveTo(-0.74, -0.42); ctx.quadraticCurveTo(-0.78, -1.05, -0.62, -1.3); ctx.quadraticCurveTo(0, -1.42, 0.62, -1.3); ctx.quadraticCurveTo(0.78, -1.05, 0.74, -0.42); ctx.quadraticCurveTo(0, -0.5, -0.74, -0.42); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.moveTo(-0.5, -1.22); ctx.lineTo(-0.1, -1.3); ctx.lineTo(-0.36, -0.55); ctx.lineTo(-0.6, -0.5); ctx.closePath(); ctx.fill();
  const roof = ctx.createLinearGradient(-0.7, 0, 0.7, 0); roof.addColorStop(0, shade(c, -0.25)); roof.addColorStop(0.5, shade(c, 0.12)); roof.addColorStop(1, shade(c, -0.25));
  ctx.fillStyle = roof; ctx.beginPath(); ctx.roundRect(-0.7, -0.42, 1.4, 1.35, 0.25); ctx.fill();
  ctx.fillStyle = '#0c111d'; ctx.beginPath(); ctx.moveTo(-0.68, 0.98); ctx.quadraticCurveTo(0, 0.9, 0.68, 0.98); ctx.lineTo(0.6, 1.5); ctx.quadraticCurveTo(0, 1.56, -0.6, 1.5); ctx.closePath(); ctx.fill();
  // блик по капоту
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.ellipse(0, -1.85, 0.32, 0.42, 0, 0, 7); ctx.fill();
  // фары и стопы
  ctx.fillStyle = '#fff7da'; ctx.beginPath(); ctx.ellipse(-0.56, -2.3, 0.24, 0.08, -0.25, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(0.56, -2.3, 0.24, 0.08, 0.25, 0, 7); ctx.fill();
  ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = dead ? 0 : 10; ctx.fillStyle = '#ff3b3b';
  ctx.beginPath(); ctx.roundRect(-0.86, 2.3, 0.5, 0.12, 0.05); ctx.fill(); ctx.beginPath(); ctx.roundRect(0.36, 2.3, 0.5, 0.12, 0.05); ctx.fill();
  ctx.restore();
}
