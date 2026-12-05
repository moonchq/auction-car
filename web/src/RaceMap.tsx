// RaceMap.tsx — показ заезда на карте трассы. Заезд уже посчитан на сервере (водитель-ИИ игрока),
// здесь тот же симулятор (drive.js) повторяет его по записанным нажатиям: карта дороги сверху,
// машины-метки едут по ней, внизу — полоски прогресса, события трассы всплывают уведомлениями.
// Длинные трассы проигрываются ускоренно (весь заезд — не дольше ~20 секунд).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FastForward } from 'lucide-react';
import * as D from './drive.js';
import { t } from './i18n';
import { fpsGate } from './fps';

export type Side = { car: any; reaction: number; inputs?: number[][]; ai?: number; label: string };
export const WICON: Record<string, string> = { sun: '☀️', rain: '🌧️', storm: '⛈️', fog: '🌫️', snow: '🌨️', ice: '🧊', wind: '💨' };
export const fmtMs = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',') + t(' с');

const EV: Record<string, [string, string]> = {
  tech: ['🔧', 'Поломка — мощность упала'], boost: ['⚡', 'Бонусный участок: +нитро'], crash: ['⚠️', 'Авария впереди — объезд'],
  bump: ['🕳️', 'Яма'], patch: ['💧', 'Скользкий участок'], hit: ['💥', 'Удар!'], tailwind: ['🌬️', 'Попутный ветер'],
};
const PATCH: Record<string, string> = { oil: 'Масло на трассе', wet: 'Лужа — скользко', mud: 'Грязь — скользко' };
const C_ME = '#ff6a2b', C_RIVAL = '#e9e9ee';

type Run = { s: Float32Array; ms: number | null; evs: { tick: number; icon: string; text: string }[] };
// пошаговый прогон: позиция на каждом тике + события, которые увидел этот водитель
function run(tr: any, side: Side, x0: number, mine: boolean): Run {
  const cp = D.carParams(side.car, tr.track, side.reaction);
  const st = D.newState(tr, x0);
  const out: number[] = [], evs: Run['evs'] = [];
  const ai = side.inputs ? null : D.aiDriver(tr.seed, side.ai ?? 0.75);
  let i = 0, mask = 0, hits = 0;
  while (!st.finished && st.tick < tr.maxTicks) {
    if (ai) mask = D.aiMask(tr, cp, st, ai);
    else while (i < side.inputs!.length && side.inputs![i][0] <= st.tick + 1) mask = side.inputs![i++][1];
    D.step(tr, cp, st, mask);
    out.push(st.s);
    if (!mine) continue;
    if (st.ev && st.ev !== 'change') {
      const p = st.ev === 'patch' ? tr.zones?.find((z: any) => st.s >= z.s0 && st.s < z.s1)?.kind : null;
      evs.push({ tick: st.tick, icon: EV[st.ev]?.[0] ?? '•', text: p ? PATCH[p] : EV[st.ev]?.[1] ?? '' });
    }
    if (st.ev === 'change') { const w = D.weatherAt(tr, st.s); evs.push({ tick: st.tick, icon: WICON[w], text: t('Погода меняется: {w}', { w: t(D.WEATHER[w].name).toLowerCase() }) }); }
    if (st.hits > hits) { hits = st.hits; evs.push({ tick: st.tick, ...{ icon: EV.hit[0], text: EV.hit[1] } }); }
  }
  return { s: Float32Array.from(out), ms: st.finished ? st.ms : null, evs: evs.filter((e) => e.text) };
}

// линия трассы на плоскости: интегрируем кривизну (1/м) по длине, вписываем в прямоугольник
function pathOf(tr: any) {
  const pts: [number, number][] = [];
  let x = 0, y = 0, h = -Math.PI / 2;
  for (let s = 0; s <= tr.L; s += 2) {
    pts.push([x, y]);
    h += (tr.k[s] ?? 0) * 2; x += Math.cos(h) * 2; y += Math.sin(h) * 2;
  }
  // экран вытянут по вертикали: широкую трассу поворачиваем на 90°, чтобы она была крупнее
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [a, b] of pts) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  return x1 - x0 > (y1 - y0) * 1.1 ? pts.map(([a, b]) => [b, -a] as [number, number]) : pts;
}

export function RaceMap({ track, seed, me, rival, onDone, overlay, done }:
  { track: string; seed: number; me: Side; rival: Side | null; onDone: () => void; overlay?: ReactNode; done: boolean }) {
  const tr = useMemo(() => D.buildTrack(track, seed), [track, seed]);
  const cond = tr.cond;
  const runs = useMemo(() => ({ me: run(tr, me, -D.LANE, true), rv: rival ? run(tr, rival, D.LANE, false) : null }), [tr, me, rival]);
  const path = useMemo(() => pathOf(tr), [tr]);
  const cv = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  const [notes, setNotes] = useState<{ id: number; icon: string; text: string }[]>([]);
  const total = Math.max(runs.me.s.length, runs.rv?.s.length ?? 0);
  // скорость показа: драг — как есть, кольцо и ралли — ускоренно, весь заезд ≈ 20 с
  const speed = Math.max(1, (total - tr.green) / D.TICK / 20);
  const finished = tick >= total;

  // анимация: отсчёт до старта — в реальном времени, сам заезд — с ускорением speed
  const [skip, setSkip] = useState(false);
  useEffect(() => {
    if (skip) { setTick(total); return; }
    let raf = 0;
    const t0 = performance.now(), g = tr.green / D.TICK;
    const due = fpsGate();
    const loop = (now: number) => {
      if (!due(now)) { raf = requestAnimationFrame(loop); return; }
      const el = (now - t0) / 1000;
      const k = el < g ? el * D.TICK : tr.green + (el - g) * D.TICK * speed;
      const next = Math.min(total, Math.round(k));
      setTick(next);
      if (next < total) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [total, speed, tr.green, skip]);
  useEffect(() => { if (finished) { const h = setTimeout(onDone, 500); return () => clearTimeout(h); } }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  // уведомления: погода на старте и события по ходу заезда
  const shown = useRef(new Set<number>());
  useEffect(() => {
    const push = (id: number, icon: string, text: string) => {
      if (shown.current.has(id)) return; shown.current.add(id);
      setNotes((n) => [...n.slice(-2), { id, icon, text }]);
      setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), 2600);
    };
    if (tick > 5 && cond.v2) push(-1, WICON[cond.weather], `${t(cond.layout.name)} · ${t(D.WEATHER[cond.weather].name).toLowerCase()}`);
    runs.me.evs.forEach((e, i) => { if (tick >= e.tick) push(i, e.icon, t(e.text)); });
  }, [tick, runs, cond]);

  // рисование карты
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight;
    if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of path) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const pad = 28, sc = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0));
    const ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oy = (H - (y1 - y0) * sc) / 2 - y0 * sc;
    const P = (i: number) => { const p = path[Math.max(0, Math.min(path.length - 1, i))]; return [p[0] * sc + ox, p[1] * sc + oy]; };
    const at = (s: number) => P(Math.round(Math.min(tr.L, Math.max(0, s)) / 2));
    // дорога
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#26262c'; g.lineWidth = 16; g.beginPath(); path.forEach((_, i) => { const [x, y] = P(i); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.setLineDash([6, 8]); g.stroke(); g.setLineDash([]);
    // события на трассе
    for (const z of tr.zones ?? []) { g.strokeStyle = z.kind === 'oil' ? '#8a6a2a' : z.kind === 'mud' ? '#7a5a3a' : '#3a6a9a'; g.lineWidth = 16; g.beginPath(); for (let s = z.s0; s <= z.s1; s += 2) { const [x, y] = at(s); s === z.s0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    for (const e of tr.events ?? []) {
      if (e.kind === 'crash' || e.kind === 'boost') { const [x, y] = at(e.s0); g.fillStyle = e.kind === 'crash' ? '#ff5257' : '#5aa2ff'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    }
    // старт и финиш
    const [sx, sy] = at(0); g.fillStyle = '#35c97f'; g.beginPath(); g.arc(sx, sy, 5, 0, 7); g.fill();
    const [fx, fy] = at(tr.L); g.fillStyle = '#fff'; g.fillRect(fx - 6, fy - 6, 12, 12); g.fillStyle = '#111'; g.fillRect(fx - 6, fy - 6, 6, 6); g.fillRect(fx, fy, 6, 6);
    // машины
    const car = (r: Run, col: string, off: number) => {
      const s = r.s[Math.min(r.s.length - 1, Math.max(0, tick - 1))] ?? 0;
      const i = Math.round(Math.min(tr.L, s) / 2), [x, y] = P(i), [nx, ny] = P(i + 2);
      const a = Math.atan2(ny - y, nx - x) + Math.PI / 2;
      const px = x + Math.cos(a) * off, py = y + Math.sin(a) * off;
      g.fillStyle = col; g.strokeStyle = '#0b0b0d'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, 7, 0, 7); g.stroke(); g.fill();
    };
    if (runs.rv) car(runs.rv, C_RIVAL, 4);
    car(runs.me, C_ME, -4);
  }, [tick, path, runs, tr]);

  const sOf = (r: Run | null) => (r ? r.s[Math.min(r.s.length - 1, Math.max(0, tick - 1))] ?? 0 : 0);
  const sm = sOf(runs.me), sr = sOf(runs.rv);
  const raceT = Math.max(0, (tick - tr.green) / D.TICK);
  const count = tick < tr.green ? Math.ceil((tr.green - tick) / D.TICK) : 0;
  const bar = (label: string, s: number, ms: number | null, col: string) => (
    <div className="rm-lane">
      <div className="row between xs"><span className="sb" style={{ color: col }}>{label}</span><span className="muted">{s >= tr.L ? (ms ? fmtMs(ms) : t('сход')) : `${Math.round(Math.max(0, tr.L - s))} ${t('м')}`}</span></div>
      <div className="rm-bar"><i style={{ width: `${Math.min(100, (s / tr.L) * 100)}%`, background: col }} /></div>
    </div>
  );
  return (
    <div className="rm">
      <div className="rm-top">
        <span className="sb">{t(cond.v2 ? cond.layout.name : track)}</span>
        <span className="num sb">{count ? '' : fmtMs(raceT * 1000)}</span>
        {!finished && !done && <button className="btn s" onClick={() => setSkip(true)}><FastForward size={15} /> {t('Итог')}</button>}
      </div>
      <div className="rm-map">
        <canvas ref={cv} />
        {count > 0 && <div className="rm-count">{count}</div>}
        <div className="rm-notes">{notes.map((n) => <div key={n.id} className="rm-note"><span>{n.icon}</span>{n.text}</div>)}</div>
      </div>
      <div className="rm-lanes">
        {bar(t('Ты'), sm, runs.me.ms, C_ME)}
        {runs.rv && bar(rival!.label, sr, runs.rv.ms, C_RIVAL)}
      </div>
      {overlay}
    </div>
  );
}
