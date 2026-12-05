// Проигрывание гонки 1 на 1: вид сверху с камерой за своей машиной, анимации событий, мини-карта и приборы.
// Время участков, события и итог — из записи сервера; здесь только показ (на исход не влияет).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, FastForward, Timer, RotateCcw } from 'lucide-react';
import { buildTrack, sample, trackSvg, type Track } from './pvpTrack';
import { t } from './i18n';
import { money } from './format';
import { fx } from './sound';

export const TRACK: Record<string, { name: string; stats: string }> = {
  drag: { name: 'Драг', stats: 'разгон · мощность · скорость' },
  highway: { name: 'Шоссе', stats: 'скорость · мощность · аэродинамика' },
  city: { name: 'Техничная', stats: 'управляемость · разгон · лёгкость' },
  mountain: { name: 'Серпантин', stats: 'мощность · управляемость · лёгкость' },
  rally: { name: 'Ралли', stats: 'надёжность · управляемость · лёгкость' },
  hairpin: { name: 'Шпильки', stats: 'управляемость · разгон · лёгкость' },
  circuit: { name: 'Кольцо', stats: 'скорость · управляемость · мощность' },
};
export const WEATHER: Record<string, { name: string; icon: string }> = { sun: { name: 'Солнце', icon: '☀️' }, rain: { name: 'Дождь', icon: '🌧️' }, fog: { name: 'Туман', icon: '🌫️' } };
export const EVENT: Record<string, string> = {
  skid: 'Занос', speedloss: 'Потеря скорости', exit: 'Вылет с траектории', overheat: 'Перегрев', overtake: 'Обгон', puncture: 'Прокол',
  collision: 'Столкновение', spin: 'Разворот', suspension: 'Подвеска', engine: 'Отказ двигателя — сход',
};
const COL = ['#ff6b2c', '#2f8cff'];
const secs = (ms: number | null | undefined) => (ms == null ? t('сход') : (ms / 1000).toFixed(2).replace('.', ',') + t(' с'));
const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
const clock = (ms: number) => { const s = Math.max(0, ms) / 1000; return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
const km = (m: number) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + t(' км') : Math.round(m) + t(' м'));

// превью трассы: форма, старт и финиш, длина
export function TrackThumb({ track, sectors, size = 64 }: { track: string; sectors: [string, number][]; size?: number }) {
  const g = useMemo(() => { const tr = buildTrack(track, sectors); return { tr, svg: trackSvg(tr, size) }; }, [track, sectors, size]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="trk-thumb">
      <path d={g.svg.d} fill="none" stroke="#3a4152" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <path d={g.svg.d} fill="none" stroke="#c9cfdb" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={g.svg.start.x} cy={g.svg.start.y} r={3.2} fill="#2ed47a" />
      {!g.tr.closed && <rect x={g.svg.finish.x - 3} y={g.svg.finish.y - 3} width={6} height={6} fill="#fff" stroke="#0d0f14" />}
    </svg>
  );
}
export const trackLength = (sectors: [string, number][]) => km(sectors.reduce((a, [, l]) => a + l, 0));

// ---------- движение машины по записи: плавная скорость (разгон и торможение), сход — остановка, после финиша — накат
type Motion = { dist: (T: number) => number; speed: (T: number) => number; end: number; dnfAt: number | null };
function motion(lens: number[], splits: (number | null)[]): Motion {
  const cum = [0]; for (const l of lens) cum.push(cum[cum.length - 1] + l);
  const total = cum[cum.length - 1];
  const T = [0]; let dnf: number | null = null;
  for (let i = 0; i < splits.length; i++) { if (splits[i] == null) { dnf = i; break; } T.push(splits[i] as number); }
  const n = T.length - 1;                                    // участков проехано
  const avg = lens.slice(0, n).map((l, i) => l / Math.max(0.05, (T[i + 1] - T[i]) / 1000));
  const vb = [0]; for (let i = 0; i < n; i++) vb.push(i === n - 1 ? avg[i] : Math.min(avg[i], avg[i + 1]));
  const end = T[n];
  const dnfV = n ? vb[n] : 12, dnfD = dnf != null ? Math.min(lens[dnf] * 0.4, Math.max(15, dnfV * 2.2)) : 0;
  const seg = (Tm: number) => { let i = 0; while (i < n - 1 && Tm > T[i + 1]) i++; return i; };
  const herm = (i: number, Tm: number) => {
    const D = (T[i + 1] - T[i]) / 1000, u = Math.max(0, Math.min(1, (Tm - T[i]) / (T[i + 1] - T[i] || 1)));
    const m0 = vb[i] * D, m1 = vb[i + 1] * D, L = lens[i];
    const d = (u ** 3 - 2 * u * u + u) * m0 + (-2 * u ** 3 + 3 * u * u) * L + (u ** 3 - u * u) * m1;
    const v = ((3 * u * u - 4 * u + 1) * m0 + (-6 * u * u + 6 * u) * L + (3 * u * u - 2 * u) * m1) / D;
    return { d: cum[i] + d, v: Math.max(0, v) };
  };
  const tau = 1.6;
  const dist = (Tm: number) => {
    if (Tm <= 0) return 0;
    if (Tm < end) return herm(seg(Tm), Tm).d;
    const dt = (Tm - end) / 1000;
    if (dnf != null) return cum[n] + dnfD * (1 - Math.exp((-dt * dnfV) / dnfD));
    return total + vb[n] * tau * (1 - Math.exp(-dt / tau));
  };
  const speed = (Tm: number) => {
    if (Tm <= 0) return 0;
    if (Tm < end) return herm(seg(Tm), Tm).v;
    const dt = (Tm - end) / 1000;
    if (dnf != null) return dnfV * Math.exp((-dt * dnfV) / dnfD);
    return vb[n] * Math.exp(-dt / tau);
  };
  return { dist, speed, end, dnfAt: dnf != null ? end : null };
}

type Fx = { car: number; ev: string; t0: number; side: number };
type Part = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; c: string; grow: number };

export function PvpRace({ v, onClose }: { v: any; onClose: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null), mini = useRef<HTMLCanvasElement>(null);
  const hud = { timer: useRef<HTMLSpanElement>(null), spd: useRef<HTMLSpanElement>(null), arc: useRef<SVGPathElement>(null), left: useRef<HTMLSpanElement>(null),
    r1: useRef<HTMLDivElement>(null), r2: useRef<HTMLDivElement>(null), count: useRef<HTMLDivElement>(null) };
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const skip = useRef(false);
  const [done, setDone] = useState(false);
  const [feed, setFeed] = useState<{ k: string; text: string; mine: boolean }[]>([]);
  const [run, setRun] = useState(0);
  const r = v.race, me = v.side as number, op = 1 - me;
  const sectors: [string, number][] = v.sectors;
  const tr = useMemo<Track>(() => buildTrack(v.track, sectors), [v.track, sectors]);
  const names = [t('Ты'), String(v.opponent?.first_name || v.opponent?.username || t('Соперник')).slice(0, 14)];
  const nameOf = (car: number) => (car === me ? names[0] : names[1]);

  useEffect(() => {
    const canvas = cv.current!, ctx = canvas.getContext('2d')!;
    const mc = mini.current!, mctx = mc.getContext('2d')!;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const resize = () => { W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; };
    resize(); window.addEventListener('resize', resize);
    const MS = 112; mc.width = MS * dpr; mc.height = MS * dpr;
    const map = trackSvg(tr, MS, 8); const mapPath = new Path2D(map.d);

    const lens = sectors.map(([, l]) => l);
    const mo = [0, 1].map((c) => motion(lens, r.splits[c]));
    const finish = Math.max(mo[0].end, mo[1].end);
    const dur = Math.min(Math.max(finish, 8000), 24000);
    const k = finish / dur;                                       // ускорение показа: гонка — не дольше ~24 с
    const PRE = 2400, POST = 1700;                                // отсчёт старта и накат после финиша (мс экрана)
    // события: момент — в середине участка (сервер пишет только номер участка)
    const secT = (c: number, i: number) => { const sp = r.splits[c]; const a = i === 0 ? 0 : sp[i - 1]; const b = sp[i]; return { a: a ?? mo[c].end, b: b ?? (a ?? mo[c].end) + 1200 }; };
    const evs = r.log.map((e: any, i: number) => {
      const c = e.ev === 'weather' ? me : e.car ?? me; const s = secT(c, e.i);
      const at = e.ev === 'engine' ? mo[c].dnfAt ?? s.a : s.a + (s.b - s.a) * 0.45;
      return { ...e, c, at, k: 'e' + i, shown: false };
    });
    let wx = r.weather as string, wPrev = wx, wMix = 1;
    const fxs: Fx[] = [], parts: Part[] = [], marks: number[][] = [];
    // путь дороги: целиком (Path2D в метрах) и поребрики на крутых поворотах
    const road = new Path2D(); const kerbs = new Path2D();
    for (let i = 0; i < tr.xs.length; i++) i ? road.lineTo(tr.xs[i], tr.ys[i]) : road.moveTo(tr.xs[i], tr.ys[i]);
    if (tr.closed) road.closePath();
    for (let i = 1, on = false; i < tr.xs.length; i++) {
      if (tr.turn[i]) { if (!on) kerbs.moveTo(tr.xs[i - 1], tr.ys[i - 1]); kerbs.lineTo(tr.xs[i], tr.ys[i]); on = true; } else on = false;
    }
    const lane = [-tr.width * 0.22, tr.width * 0.22];
    const pos = (c: number, s: number, extra = 0) => { const p = sample(tr, s); const off = lane[c] + extra; return { x: p.x - Math.sin(p.h) * off, y: p.y + Math.cos(p.h) * off, h: p.h }; };

    const drawCar = (x: number, y: number, h: number, col: string, spd: number, dead: boolean, scale = 1) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(h + Math.PI / 2); ctx.scale(scale, scale);
      // световой след
      if (spd > 8 && !dead) {
        const len = Math.min(7, spd / 12);
        for (const sx of [-0.62, 0.62]) {
          const g = ctx.createLinearGradient(0, 2.3, 0, 2.3 + len); g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00');
          ctx.strokeStyle = g; ctx.lineWidth = 0.32; ctx.beginPath(); ctx.moveTo(sx, 2.3); ctx.lineTo(sx, 2.3 + len); ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(-0.8, -2.0, 2.1, 4.7, 0.8); ctx.fill();
      ctx.fillStyle = '#111'; for (const [wx2, wy] of [[-1.08, -1.45], [0.78, -1.45], [-1.08, 1.05], [0.78, 1.05]]) { ctx.fillRect(wx2, wy, 0.3, 0.85); }
      const body = ctx.createLinearGradient(-1, 0, 1, 0); const c2 = dead ? '#5d6477' : col;
      body.addColorStop(0, shade(c2, -0.25)); body.addColorStop(0.5, shade(c2, 0.18)); body.addColorStop(1, shade(c2, -0.25));
      ctx.fillStyle = body; ctx.beginPath();
      ctx.moveTo(-0.7, -2.35); ctx.quadraticCurveTo(0, -2.55, 0.7, -2.35); ctx.quadraticCurveTo(1.02, -2.0, 1.0, -1.2);
      ctx.lineTo(1.02, 1.9); ctx.quadraticCurveTo(1.0, 2.35, 0.6, 2.38); ctx.lineTo(-0.6, 2.38); ctx.quadraticCurveTo(-1.0, 2.35, -1.02, 1.9);
      ctx.lineTo(-1.0, -1.2); ctx.quadraticCurveTo(-1.02, -2.0, -0.7, -2.35); ctx.fill();
      ctx.fillStyle = '#0b1020'; rr(-0.78, -1.05, 1.56, 0.85, 0.28); ctx.fill(); rr(-0.7, 1.05, 1.4, 0.5, 0.2); ctx.fill();
      ctx.fillStyle = shade(c2, -0.12); rr(-0.72, -0.15, 1.44, 1.15, 0.3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-0.6, -0.98, 0.5, 0.08);
      ctx.fillStyle = '#fff6d8'; ctx.fillRect(-0.85, -2.3, 0.42, 0.16); ctx.fillRect(0.43, -2.3, 0.42, 0.16);
      ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = dead ? 0 : 8; ctx.fillStyle = '#ff3b3b'; ctx.fillRect(-0.85, 2.22, 0.5, 0.14); ctx.fillRect(0.35, 2.22, 0.5, 0.14);
      ctx.restore();
    };
    function rr(x: number, y: number, w: number, h: number, rad: number) { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); }

    const puff = (x: number, y: number, n: number, c: string, sp: number, life: number, r0: number, grow: number) => {
      for (let i = 0; i < n && parts.length < 320; i++) { const a = Math.random() * 6.28, s = Math.random() * sp; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, r: r0 * (0.6 + Math.random() * 0.8), c, grow }); }
    };
    const labels: { car: number; text: string; t0: number; bad: boolean }[] = [];

    let T = -PRE * k, last = performance.now(), camH = sample(tr, 0).h, zoom = 1, ended = false, focusSwitch = 0, endAt = 0;
    const spdS = [0, 0];
    let raf = 0;
    const frame = (now: number) => {
      const dtS = Math.min(0.05, (now - last) / 1000); last = now;
      if (!pausedRef.current) T += dtS * 1000 * k;
      if (skip.current) { skip.current = false; T = finish + POST * k * 0.6; for (const e of evs) e.shown = true; wx = r.weatherEnd ?? wx; wMix = 1; }
      const dist = [0, 1].map((c) => mo[c].dist(T));
      const spd = [0, 1].map((c) => mo[c].speed(T));
      for (const c of [0, 1]) spdS[c] += (spd[c] - spdS[c]) * Math.min(1, dtS * 4);
      // события
      for (const e of evs) {
        if (e.shown || T < e.at) continue;
        e.shown = true;
        if (e.ev === 'weather') { wPrev = wx; wx = e.to; wMix = 0; setFeed((f) => [{ k: e.k, text: `${WEATHER[e.to]?.icon ?? ''} ${t('Погода меняется: {w}', { w: t(WEATHER[e.to]?.name ?? e.to).toLowerCase() })}`, mine: false }, ...f].slice(0, 3)); continue; }
        fxs.push({ car: e.c, ev: e.ev, t0: T, side: Math.random() < 0.5 ? -1 : 1 });
        const bad = e.ev !== 'overtake';
        labels.push({ car: e.c, text: t(EVENT[e.ev] ?? e.ev) + (e.lose ? ` −${e.lose.toFixed(1).replace('.', ',')}${t(' с')}` : e.gain ? ` +${e.gain.toFixed(1).replace('.', ',')}${t(' с')}` : ''), t0: now, bad });
        setFeed((f) => [{ k: e.k, text: `${nameOf(e.c)}: ${t(EVENT[e.ev] ?? e.ev)}${e.lose ? ` −${e.lose.toFixed(1).replace('.', ',')}${t(' с')}` : e.gain ? ` +${e.gain.toFixed(1).replace('.', ',')}${t(' с')}` : ''}`, mine: e.c === me }, ...f].slice(0, 3));
        if (e.c === me && bad) navigator.vibrate?.(e.ev === 'collision' || e.ev === 'engine' ? 120 : 40);
      }
      wMix = Math.min(1, wMix + dtS / 1.5);
      // эффекты событий на машинах: поворот кузова, смещение, тряска, частицы
      const yaw = [0, 0], side = [0, 0], shake = [0, 0], bounce = [1, 1];
      const P = [0, 1].map((c) => pos(c, dist[c]));
      for (const f of fxs) {
        const age = (T - f.t0) / k / 1000, c = f.car, p = P[c];
        if (f.ev === 'skid' && age < 1.1) { yaw[c] += Math.sin(age * 13) * 0.32 * (1 - age / 1.1); if (Math.random() < 0.6) marks.push([p.x, p.y, P[c].h]); }
        if (f.ev === 'spin' && age < 1.5) { const u = age / 1.5; yaw[c] += f.side * Math.PI * 2 * (1 - (1 - u) ** 3); if (Math.random() < 0.7) marks.push([p.x, p.y, p.h]); }
        if (f.ev === 'exit' && age < 1.8) { side[c] += f.side * tr.width * 0.42 * Math.sin((Math.PI * age) / 1.8); if (Math.random() < 0.5) puff(p.x, p.y, 2, '#9b8565', 3, 0.9, 0.7, 1.6); }
        if (f.ev === 'overheat' && age < 2.6 && Math.random() < 0.5) puff(p.x + Math.cos(p.h) * 1.8, p.y + Math.sin(p.h) * 1.8, 1, '#c9ced8', 1.5, 1.4, 0.6, 2.2);
        if (f.ev === 'speedloss' && age < 1.2 && Math.random() < 0.35) puff(p.x - Math.cos(p.h) * 2.4, p.y - Math.sin(p.h) * 2.4, 1, '#6f7686', 1, 0.8, 0.4, 1.4);
        if (f.ev === 'puncture' && age < 1.6) { shake[c] += 0.18 * (1 - age / 1.6); if (Math.random() < 0.4) puff(p.x, p.y, 2, '#ffb347', 9, 0.35, 0.15, 0); }
        if (f.ev === 'collision' && age < 1.0) { shake[c] += 0.3 * (1 - age); if (age < 0.25) puff((P[0].x + P[1].x) / 2, (P[0].y + P[1].y) / 2, 3, '#ffd27a', 12, 0.4, 0.15, 0); }
        if (f.ev === 'suspension' && age < 1.6) bounce[c] = 1 + Math.sin(age * 22) * 0.05 * (1 - age / 1.6);
        if (f.ev === 'engine' && age < 6 && Math.random() < 0.55) puff(p.x + Math.cos(p.h) * 1.6, p.y + Math.sin(p.h) * 1.6, 1, age < 0.6 ? '#ff8a3c' : '#5b6070', 1.8, 1.8, 0.7, 2.6);
        if (f.ev === 'overtake' && age < 1.2 && Math.random() < 0.8) puff(p.x - Math.cos(p.h) * 2.5, p.y - Math.sin(p.h) * 2.5, 1, Math.random() < 0.5 ? '#ffb347' : '#7fd3ff', 2, 0.3, 0.35, -0.5);
      }
      if (marks.length > 500) marks.splice(0, marks.length - 500);
      const car = [0, 1].map((c) => { const p = pos(c, dist[c], side[c]); return { x: p.x + (Math.random() - 0.5) * shake[c], y: p.y + (Math.random() - 0.5) * shake[c], h: p.h + yaw[c] }; });
      // камера: за своей машиной; после схода — за соперником
      let focus = me;
      if (mo[me].dnfAt != null && T > mo[me].dnfAt + 1500 * k && mo[op].dnfAt == null) { focus = op; if (!focusSwitch) focusSwitch = now; }
      const fp = pos(focus, dist[focus]);
      let dh = fp.h - camH; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      camH += dh * Math.min(1, dtS * 3.2);
      const base = Math.min(W / (tr.width * 2.3), 26);
      zoom += (1 / (1 + spdS[focus] / 85) - zoom) * Math.min(1, dtS * 1.5);
      const pxm = base * zoom;

      // ---- кадр
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#152a1d'; ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H * 0.64); ctx.rotate(-Math.PI / 2 - camH); ctx.scale(pxm, pxm); ctx.translate(-fp.x, -fp.y);
      const viewR = Math.hypot(W, H) / pxm;
      // трава: пятна
      for (const tz of tr.trees) {
        if (Math.abs(tz.x - fp.x) > viewR || Math.abs(tz.y - fp.y) > viewR) continue;
        if (tz.k) { ctx.fillStyle = '#4b5160'; ctx.beginPath(); ctx.arc(tz.x, tz.y, tz.r, 0, 7); ctx.fill(); ctx.fillStyle = '#626a7c'; ctx.beginPath(); ctx.arc(tz.x - tz.r * 0.25, tz.y - tz.r * 0.25, tz.r * 0.55, 0, 7); ctx.fill(); continue; }
        ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.arc(tz.x + 0.8, tz.y + 1, tz.r, 0, 7); ctx.fill();
        ctx.fillStyle = '#1f4a2c'; ctx.beginPath(); ctx.arc(tz.x, tz.y, tz.r, 0, 7); ctx.fill();
        ctx.fillStyle = '#2d6a3d'; ctx.beginPath(); ctx.arc(tz.x - tz.r * 0.3, tz.y - tz.r * 0.3, tz.r * 0.62, 0, 7); ctx.fill();
        ctx.fillStyle = '#3f8a50'; ctx.beginPath(); ctx.arc(tz.x - tz.r * 0.45, tz.y - tz.r * 0.45, tz.r * 0.28, 0, 7); ctx.fill();
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // поребрики (красно-белые) на поворотах, белая кромка, асфальт, разметка
      ctx.lineWidth = tr.width + 2.2; ctx.strokeStyle = '#eef0f5'; ctx.stroke(kerbs);
      ctx.lineCap = 'butt'; ctx.setLineDash([2.2, 2.2]); ctx.strokeStyle = '#e0303f'; ctx.stroke(kerbs); ctx.setLineDash([]); ctx.lineCap = 'round';
      ctx.lineWidth = tr.width + 0.7; ctx.strokeStyle = '#d6dae3'; ctx.stroke(road);
      ctx.lineWidth = tr.width; ctx.strokeStyle = wx === 'rain' && wMix > 0.5 ? '#25283a' : '#2c2f3d'; ctx.stroke(road);
      ctx.lineCap = 'butt'; ctx.lineWidth = 0.22; ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.stroke(road); ctx.setLineDash([]); ctx.lineCap = 'round';
      // старт и финиш — клетчатая полоса поперёк дороги
      const flag = (s: number) => {
        const p = sample(tr, s); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.h);
        const n = Math.round(tr.width); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? '#0d0f14' : '#f5f5f7'; ctx.fillRect(j * 1 - 1, -tr.width / 2 + i * (tr.width / n), 1, tr.width / n); }
        ctx.restore();
      };
      flag(0); if (!tr.closed) flag(tr.total);
      // следы шин
      ctx.fillStyle = 'rgba(10,10,14,.35)';
      for (const m of marks) { ctx.save(); ctx.translate(m[0], m[1]); ctx.rotate(m[2]); ctx.fillRect(-0.5, -1, 1, 0.25); ctx.fillRect(-0.5, 0.75, 1, 0.25); ctx.restore(); }
      // частицы
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i]; q.life -= dtS; if (q.life <= 0) { parts.splice(i, 1); continue; }
        q.x += q.vx * dtS; q.y += q.vy * dtS; q.r += q.grow * dtS;
        ctx.globalAlpha = Math.max(0, q.life / q.max) * 0.85; ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(0.05, q.r), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // машины: соперник, потом своя (сверху)
      const scr: { x: number; y: number }[] = [];
      for (const c of [op, me]) {
        const dead = mo[c].dnfAt != null && T > mo[c].dnfAt;
        drawCar(car[c].x, car[c].y, car[c].h, COL[c === me ? 0 : 1], spd[c], dead, bounce[c]);
        const m = ctx.getTransform().transformPoint(new DOMPoint(car[c].x, car[c].y)); scr[c] = { x: m.x / dpr, y: m.y / dpr };
      }
      ctx.restore();
      // погода
      const wOver = (w: string, a: number) => {
        if (a <= 0) return;
        if (w === 'rain') {
          ctx.fillStyle = `rgba(20,30,55,${0.22 * a})`; ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = `rgba(190,210,255,${0.35 * a})`; ctx.lineWidth = 1;
          ctx.beginPath(); for (let i = 0; i < 90; i++) { const x = ((i * 97 + now * 0.25) % (W + 40)) - 20, y = ((i * 211 + now * 1.1) % (H + 40)) - 20; ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 14); } ctx.stroke();
        }
        if (w === 'fog') {
          const g = ctx.createRadialGradient(W / 2, H * 0.62, H * 0.08, W / 2, H * 0.55, H * 0.75);
          g.addColorStop(0, `rgba(190,198,210,${0.05 * a})`); g.addColorStop(1, `rgba(190,198,210,${0.55 * a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        }
      };
      wOver(wPrev, 1 - wMix); wOver(wx, wMix);
      // надписи событий над машинами
      for (let i = labels.length - 1; i >= 0; i--) {
        const L = labels[i], age = (now - L.t0) / 1000; if (age > 1.8) { labels.splice(i, 1); continue; }
        const p = scr[L.car]; if (!p) continue;
        const y = p.y - 46 - age * 18; ctx.globalAlpha = Math.min(1, 2.2 - age * 1.2);
        ctx.font = '700 13px system-ui, sans-serif'; const w = ctx.measureText(L.text).width + 16;
        ctx.fillStyle = L.bad ? 'rgba(255,77,94,.92)' : 'rgba(46,212,122,.92)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, y - 12, w, 24, 12); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(L.text, p.x, y + 0.5);
      }
      ctx.globalAlpha = 1;

      // ---- приборы
      const raceMs = Math.max(0, Math.min(T, mo[me].dnfAt ?? mo[me].end));
      hud.timer.current!.textContent = clock(T < 0 ? 0 : raceMs);
      const kmh = Math.round(spdS[me] * 3.6);
      hud.spd.current!.textContent = String(kmh);
      hud.arc.current!.style.strokeDashoffset = String(100 - Math.min(100, kmh / 3.4)); hud.arc.current!.style.opacity = kmh > 2 ? '1' : '0';
      const remain = Math.max(0, tr.total - dist[me]);
      hud.left.current!.textContent = mo[me].dnfAt != null && T > mo[me].dnfAt ? t('сход') : remain > 0 ? t('осталось {d}', { d: km(remain) }) : t('финиш');
      // места и отрыв
      const fin = (c: number) => mo[c].dnfAt == null && T >= mo[c].end;
      const ahead = (a: number, b: number) => (fin(a) && fin(b) ? mo[a].end <= mo[b].end : fin(a) ? true : fin(b) ? false : dist[a] >= dist[b]);
      const lead = ahead(me, op) ? me : op, tail = 1 - lead;
      const gapS = fin(lead) && fin(tail) ? (mo[tail].end - mo[lead].end) / 1000
        : mo[tail].dnfAt != null && T > mo[tail].dnfAt ? null : (dist[lead] - dist[tail]) / Math.max(5, spd[tail]);
      const row = (el: HTMLDivElement | null, place: number, c: number, gap: string) => {
        if (!el) return; el.className = `pr-row${c === me ? ' me' : ''}`;
        (el.children[0] as HTMLElement).textContent = String(place); (el.children[1] as HTMLElement).textContent = nameOf(c); (el.children[2] as HTMLElement).textContent = gap;
      };
      row(hud.r1.current, 1, lead, '');
      row(hud.r2.current, 2, tail, T <= 0 ? '' : gapS == null ? t('сход') : '+' + gapS.toFixed(2).replace('.', ','));
      // отсчёт старта
      const cd = hud.count.current!;
      if (T < 0) { const n = Math.ceil(-T / k / 800); cd.textContent = String(Math.min(3, n)); cd.style.opacity = '1'; }
      else if (T < 700 * k) { cd.textContent = t('Старт!'); cd.style.opacity = String(1 - T / k / 700); }
      else cd.style.opacity = '0';
      // мини-карта
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0); mctx.clearRect(0, 0, MS, MS);
      mctx.lineCap = 'round'; mctx.lineJoin = 'round';
      mctx.lineWidth = 6; mctx.strokeStyle = '#2a3040'; mctx.stroke(mapPath);
      mctx.lineWidth = 2; mctx.strokeStyle = '#aeb6c6'; mctx.stroke(mapPath);
      mctx.fillStyle = '#2ed47a'; mctx.beginPath(); mctx.arc(map.start.x, map.start.y, 3.5, 0, 7); mctx.fill();
      if (!tr.closed) { mctx.fillStyle = '#fff'; mctx.fillRect(map.finish.x - 3.5, map.finish.y - 3.5, 7, 7); mctx.fillStyle = '#0d0f14'; mctx.fillRect(map.finish.x - 3.5, map.finish.y - 3.5, 3.5, 3.5); mctx.fillRect(map.finish.x, map.finish.y, 3.5, 3.5); }
      for (const c of [op, me]) {
        const p = sample(tr, Math.min(dist[c], tr.closed ? tr.total - 0.1 : tr.total)); const q = map.map(p.x, p.y);
        mctx.fillStyle = COL[c === me ? 0 : 1]; mctx.strokeStyle = '#0d0f14'; mctx.lineWidth = 1.5;
        mctx.beginPath(); mctx.arc(q.x, q.y, c === me ? 4.6 : 3.8, 0, 7); mctx.fill(); mctx.stroke();
      }

      if (!ended && T >= finish + POST * k) { ended = true; endAt = now; setDone(true); (v.won ? fx.win : fx.error)(); }
      if (ended && now - endAt > 1200) return;              // после итога — перестаём рисовать
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [v, run, tr]);

  const togglePause = () => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current); };
  const again = () => { setDone(false); setFeed([]); pausedRef.current = false; setPaused(false); setRun((x) => x + 1); };
  const myMs = r.ms[me], opMs = r.ms[op];
  return (
    <div className="pr">
      <canvas ref={cv} className="pr-cv" />
      <div className="pr-top">
        <div className="pr-btns">
          <button className="pr-btn" onClick={togglePause} aria-label="pause">{paused ? <Play size={20} /> : <Pause size={20} />}</button>
          <button className="pr-btn" onClick={() => { skip.current = true; }} aria-label="skip"><FastForward size={20} /></button>
        </div>
        <div className="pr-board">
          <div ref={hud.r1} className="pr-row"><b /><span /><i /></div>
          <div ref={hud.r2} className="pr-row"><b /><span /><i /></div>
        </div>
        <div className="pr-right">
          <div className="pr-timer"><Timer size={17} /><span ref={hud.timer} className="num">00:00.0</span></div>
          <div className="pr-chip">{t(TRACK[v.track]?.name ?? v.track)} · {WEATHER[v.weather]?.icon} · {trackLength(sectors)}{v.mode === 'stake' ? ' · ' + money(v.stake) : ''}</div>
        </div>
      </div>
      <div className="pr-feed">{feed.map((f) => <div key={f.k} className={`pr-ev${f.mine ? ' mine' : ''}`}>{f.text}</div>)}</div>
      <div ref={hud.count} className="pr-count">3</div>
      <div className="pr-speed">
        <svg viewBox="0 0 120 70" className="pr-gauge"><path d="M12 64 A52 52 0 0 1 108 64" pathLength={100} className="bg" /><path ref={hud.arc} d="M12 64 A52 52 0 0 1 108 64" pathLength={100} className="fg" /></svg>
        <div className="pr-kmh"><span ref={hud.spd} className="num">0</span><small>{t('км/ч')}</small></div>
      </div>
      <div className="pr-mini"><canvas ref={mini} style={{ width: 112, height: 112 }} /><span ref={hud.left} className="xs" /></div>
      {done && (
        <div className={`drive-card ${v.won ? 'win' : v.draw ? '' : 'lose'}`}>
          <div className={`h1 ${v.won ? 'c-green' : v.draw ? '' : 'c-red'}`}>{v.won ? t('Победа!') : v.draw ? t('Ничья — сошли оба') : t('Поражение')}</div>
          <div className="grid2">
            <div><div className="xs muted ell">{t('Ты')} · {v.cars[me]?.name}</div><b className="num big-time">{secs(myMs)}</b></div>
            <div><div className="xs muted ell">{names[1]} · {v.cars[op]?.name}</div><b className="num big-time">{secs(opMs)}</b></div>
          </div>
          <div className="pvp-res-row">
            <span>{v.ranked ? <>ELO <b className={`num ${v.d_elo[me] > 0 ? 'c-green' : v.d_elo[me] < 0 ? 'c-red' : ''}`}>{sign(v.d_elo[me])}</b></> : <span className="muted">{v.mode === 'friend' ? t('вызов друга') : t('без изменения ELO')}</span>}</span>
            {v.xp > 0 && <span>{t('опыт')} <b className="num c-green">+{v.xp}</b></span>}
            {v.stake > 0 && <span>{v.payout > 0 ? <b className="num c-green">+{money(v.payout)}</b> : <b className="num c-red">−{money(v.stake)}</b>}</span>}
          </div>
          <div className="grid2">
            <button className="btn ghost" onClick={again}><RotateCcw size={16} /> {t('Пересмотреть')}</button>
            <button className="btn go" onClick={onClose}>{t('Готово')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16); const f = (c: number) => Math.round(Math.max(0, Math.min(255, k >= 0 ? c + (255 - c) * k : c * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
