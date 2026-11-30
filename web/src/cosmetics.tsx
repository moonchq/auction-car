// cosmetics.tsx — оформление профиля: рамки аватара (векторные узоры с анимацией) и фоны карточки
// профиля (многослойные сцены). id совпадают с магазином оформления (tgcloud/lib/ddl7.js: COSMETICS).
// Рамка рисуется поверх аватара SVG-слоем в 1,5 раза больше него; на маленьких аватарах (в списках)
// — только цветное кольцо, чтобы узоры не налезали на соседние строки.
import { useId, type ReactNode } from 'react';

// детерминированные «случайные» точки: у всех игроков один и тот же рисунок, без мерцания при перерисовке
function dots(n: number, seed: number) {
  let x = seed >>> 0;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: n }, () => ({ x: r() * 100, y: r() * 100, s: 0.5 + r(), d: r() * 4 }));
}
const ring = (r: number) => 2 * Math.PI * r;
const C = 60; // центр SVG-рамки (viewBox 120×120), радиус аватара в нём — 40

function Chrome({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset=".28" stopColor="#8b939e" /><stop offset=".5" stopColor="#f4f6f8" />
          <stop offset=".74" stopColor="#4f555e" /><stop offset="1" stopColor="#e3e7eb" />
        </linearGradient>
      </defs>
      <circle cx={C} cy={C} r="47" fill="none" stroke="#3a3f47" strokeWidth="1.2" />
      <circle cx={C} cy={C} r="43.5" fill="none" stroke={`url(#${id}m)`} strokeWidth="6.5" />
      <circle cx={C} cy={C} r="40.2" fill="none" stroke="#1d2026" strokeWidth="1" />
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 45 + 22.5} ${C} ${C})`}><circle cx={C} cy={16.5} r="1.9" fill="#f6f7f9" stroke="#59606a" strokeWidth=".7" /></g>
      ))}
      <g className="cz-spin"><circle cx={C} cy={C} r="43.5" fill="none" stroke="rgba(255,255,255,.95)" strokeWidth="6.5" strokeLinecap="round" strokeDasharray={`9 ${ring(43.5) - 9}`} /></g>
    </>
  );
}

function Fire({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}r`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ff2d00" /><stop offset=".5" stopColor="#ff8a00" /><stop offset="1" stopColor="#ffd34d" /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#ff3d00" /><stop offset=".55" stopColor="#ff9a00" /><stop offset="1" stopColor="#ffe066" /></linearGradient>
        <filter id={`${id}b`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6" /></filter>
      </defs>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#ff5a00" strokeWidth="7" opacity=".55" filter={`url(#${id}b)`} />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 30} ${C} ${C})`}>
          <path className="cz-flame" style={{ animationDelay: `${(i % 4) * -0.17}s`, animationDuration: `${0.55 + (i % 3) * 0.12}s` }}
            d={`M${C - 5} 17 Q${C - 6} 9 ${C} ${i % 2 ? 3 : 6} Q${C + 6} 9 ${C + 5} 17 Z`} fill={`url(#${id}f)`} />
        </g>
      ))}
      <circle cx={C} cy={C} r="43" fill="none" stroke={`url(#${id}r)`} strokeWidth="5" />
      {Array.from({ length: 6 }, (_, i) => (
        <circle key={i} className="cz-ember" cx={28 + i * 13} cy="14" r={i % 2 ? 1.1 : 1.5} fill="#ffd166" style={{ animationDelay: `${i * 0.33}s` }} />
      ))}
    </>
  );
}

function Pulse({ id }: { id: string }) {
  return (
    <>
      <defs><filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
      <circle className="cz-wave" cx={C} cy={C} r="43" fill="none" stroke="#2fd3ff" strokeWidth="2" />
      <circle className="cz-wave" style={{ animationDelay: '-1s' }} cx={C} cy={C} r="43" fill="none" stroke="#2fd3ff" strokeWidth="2" />
      {Array.from({ length: 24 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 15} ${C} ${C})`}><line x1={C} y1={i % 3 ? 11.5 : 9} x2={C} y2="13.5" stroke="#7fe6ff" strokeWidth={i % 3 ? 1 : 1.6} opacity={i % 3 ? 0.55 : 0.95} strokeLinecap="round" />{i % 6 === 0 && <circle cx={C} cy="8" r="1.5" fill="#bff4ff" />}</g>
      ))}
      <circle cx={C} cy={C} r="43" fill="none" stroke="#2fd3ff" strokeWidth="3.4" filter={`url(#${id}g)`} />
      <g className="cz-spin-fast"><circle cx={C} cy="17" r="2.2" fill="#ffffff" filter={`url(#${id}g)`} /><circle cx={C} cy="103" r="1.6" fill="#9ff0ff" /></g>
    </>
  );
}

function Rainbow() {
  const L = ring(43.5), seg = L / 12;
  return (
    <>
      <g className="cz-spin">
        {Array.from({ length: 12 }, (_, i) => (
          <circle key={i} cx={C} cy={C} r="43.5" fill="none" stroke={`hsl(${i * 30} 95% 60%)`} strokeWidth="7" strokeDasharray={`${seg - 3.2} ${L - seg + 3.2}`} strokeDashoffset={-i * seg} />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 30 + 15} ${C} ${C})`}><circle cx={C} cy="16.5" r="1.4" fill="#fff" opacity=".85" /></g>
        ))}
      </g>
      {[[18, 22], [100, 30], [96, 100], [22, 96]].map(([x, y], i) => (
        <path key={i} className="cz-twinkle" style={{ animationDelay: `${i * 0.45}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - 6} L${x + 1.6} ${y - 1.6} L${x + 6} ${y} L${x + 1.6} ${y + 1.6} L${x} ${y + 6} L${x - 1.6} ${y + 1.6} L${x - 6} ${y} L${x - 1.6} ${y - 1.6} Z`} fill="#fff" />
      ))}
    </>
  );
}

function Gold({ id }: { id: string }) {
  // лавровый венок: листья по дуге слева и справа, снизу — камень
  const leaf = (a: number, side: number, k: number) => {
    const rad = (a * Math.PI) / 180, x = C + Math.cos(rad) * 47.5, y = C + Math.sin(rad) * 47.5;
    return <ellipse key={`${side}${k}`} cx={x} cy={y} rx="5.6" ry="2.5" transform={`rotate(${a + 90 + side * 35} ${x} ${y})`} fill={`url(#${id}l)`} stroke="#8a5a00" strokeWidth=".4" />;
  };
  const left = Array.from({ length: 9 }, (_, k) => leaf(105 + k * 17, 1, k)), right = Array.from({ length: 9 }, (_, k) => leaf(75 - k * 17, -1, k));
  return (
    <>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7a5200" /><stop offset=".35" stopColor="#ffd76a" /><stop offset=".5" stopColor="#fff3c4" /><stop offset=".65" stopColor="#ffd76a" /><stop offset="1" stopColor="#7a5200" /></linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0a8" /><stop offset="1" stopColor="#c98a00" /></linearGradient>
      </defs>
      {left}{right}
      <circle cx={C} cy={C} r="42.6" fill="none" stroke={`url(#${id}g)`} strokeWidth="4.2" />
      <g className="cz-spin-slow"><circle cx={C} cy={C} r="42.6" fill="none" stroke="rgba(255,250,220,.95)" strokeWidth="4.2" strokeLinecap="round" strokeDasharray={`7 ${ring(42.6) - 7}`} /></g>
      <path d={`M${C} 98 L${C + 5} 103 L${C} 110 L${C - 5} 103 Z`} fill="#ff3b5c" stroke="#ffe08a" strokeWidth="1.1" />
      <path className="cz-twinkle" style={{ transformOrigin: `${C}px 101px` }} d={`M${C} 98.5 L${C + 1} 101 L${C + 3} 101.5 L${C + 1} 102 L${C} 104.5 L${C - 1} 102 L${C - 3} 101.5 L${C - 1} 101 Z`} fill="#fff" />
    </>
  );
}

function Legend({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b46bff" /><stop offset=".35" stopColor="#ffd34d" /><stop offset=".65" stopColor="#ff4fd8" /><stop offset="1" stopColor="#6b8bff" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3b0" /><stop offset="1" stopColor="#e0a100" /></linearGradient>
        <filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4" /></filter>
      </defs>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#c77dff" strokeWidth="8" opacity=".5" filter={`url(#${id}g)`} className="cz-breathe" />
      <g className="cz-spin"><circle cx={C} cy={C} r="43.5" fill="none" stroke={`url(#${id}r)`} strokeWidth="5.5" /></g>
      <g className="cz-spin-rev">
        <circle cx={C} cy={C} r="48.5" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth=".8" strokeDasharray="2 4" />
        {[0, 120, 240].map((a) => (
          <g key={a} transform={`rotate(${a} ${C} ${C})`}><path d={`M${C} 7.5 L${C + 1.4} 10.6 L${C + 4.6} 11 L${C + 2.2} 13.2 L${C + 2.9} 16.4 L${C} 14.8 L${C - 2.9} 16.4 L${C - 2.2} 13.2 L${C - 4.6} 11 L${C - 1.4} 10.6 Z`} fill="#ffe27a" /></g>
        ))}
      </g>
      <g className="cz-bob">
        <path d={`M${C - 15} 21 L${C - 13} 7 L${C - 6} 14 L${C} 3 L${C + 6} 14 L${C + 13} 7 L${C + 15} 21 Z`} fill={`url(#${id}c)`} stroke="#8a5a00" strokeWidth=".9" strokeLinejoin="round" />
        <rect x={C - 15} y="19.5" width="30" height="4" rx="1.2" fill="#e0a100" stroke="#8a5a00" strokeWidth=".7" />
        <circle cx={C} cy="12.5" r="2" fill="#ff3b5c" /><circle cx={C - 8} cy="16" r="1.4" fill="#3bd8ff" /><circle cx={C + 8} cy="16" r="1.4" fill="#3bff6a" />
      </g>
    </>
  );
}

const FRAMES: Record<string, (p: { id: string }) => ReactNode> = { chrome: Chrome, fire: Fire, pulse: Pulse, rainbow: Rainbow, gold: Gold, legend: Legend };

// Аватар в рамке: avatar — сам круг с фото, size — его размер (рамка выходит за него на 25 % с каждой стороны)
export function Framed({ frame, size, children }: { frame: string; size: number; children: ReactNode }) {
  const uid = useId().replace(/:/g, '');
  const F = FRAMES[frame];
  if (!F || size < 30) return <span className={`frm-ring fr-${frame}`}>{children}</span>;
  return (
    <span className={`frm fr-${frame}`} style={{ width: size, height: size, margin: Math.round(size * (size >= 44 ? 0.2 : 0.14)) }}>
      {children}
      <svg className="frm-art" viewBox="0 0 120 120" style={{ width: size * 1.5, height: size * 1.5 }} aria-hidden><F id={`f${uid}`} /></svg>
    </span>
  );
}

// Фон карточки профиля: несколько слоёв и частицы, всё на CSS, без картинок
export function ProfileBg({ id }: { id?: string | null }) {
  if (!id) return null;
  const parts = (n: number, seed: number, cls: string) => dots(n, seed).map((p, i) => (
    <s key={cls + i} className={cls} style={{ left: `${p.x}%`, top: `${p.y}%`, ['--s' as any]: p.s, animationDelay: `${-p.d}s` }} />
  ));
  const layers: Record<string, ReactNode> = {
    carbon: <><i className="weave" /><i className="stripe" /><i className="sheen" /></>,
    checker: <><i className="flag" /><i className="shade" /><i className="sheen" /></>,
    neon: <><i className="sky" />{parts(18, 7, 'star')}<i className="sun" /><i className="mtn" /><i className="grid" /></>,
    flames: <><i className="heat" />{Array.from({ length: 8 }, (_, k) => <b key={k} className="flame" style={{ left: `${k * 13 - 4}%`, animationDelay: `${-k * 0.23}s`, ['--h' as any]: 0.7 + ((k * 37) % 5) / 10 }} />)}{parts(16, 3, 'ember')}</>,
    galaxy: <><i className="neb" /><i className="neb2" />{parts(46, 11, 'star')}<i className="shoot" /></>,
    aurora: <><i className="sky" />{parts(26, 5, 'star')}<i className="rib r1" /><i className="rib r2" /><i className="rib r3" /><i className="mtn" /></>,
    goldrush: <><i className="gold" /><i className="sheen" />{parts(10, 9, 'coin')}{parts(18, 13, 'spark')}</>,
  };
  return <div className={`pb pb-${id}`} aria-hidden>{layers[id] ?? null}</div>;
}
