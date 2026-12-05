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

const FIRE = { r: ['#ff2d00', '#ff8a00', '#ffd34d'], f: ['#ff3d00', '#ff9a00', '#ffe066'], glow: '#ff5a00', ember: '#ffd166' };
const NITRO = { r: ['#0057ff', '#00b3ff', '#c9f6ff'], f: ['#1a3dff', '#00c8ff', '#eafcff'], glow: '#1e90ff', ember: '#bff4ff' };
function Fire({ id, pal = FIRE }: { id: string; pal?: typeof FIRE }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}r`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor={pal.r[0]} /><stop offset=".5" stopColor={pal.r[1]} /><stop offset="1" stopColor={pal.r[2]} /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={pal.f[0]} /><stop offset=".55" stopColor={pal.f[1]} /><stop offset="1" stopColor={pal.f[2]} /></linearGradient>
        <filter id={`${id}b`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6" /></filter>
      </defs>
      <circle cx={C} cy={C} r="44" fill="none" stroke={pal.glow} strokeWidth="7" opacity=".55" filter={`url(#${id}b)`} />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 30} ${C} ${C})`}>
          <path className="cz-flame" style={{ animationDelay: `${(i % 4) * -0.17}s`, animationDuration: `${0.55 + (i % 3) * 0.12}s` }}
            d={`M${C - 5} 17 Q${C - 6} 9 ${C} ${i % 2 ? 3 : 6} Q${C + 6} 9 ${C + 5} 17 Z`} fill={`url(#${id}f)`} />
        </g>
      ))}
      <circle cx={C} cy={C} r="43" fill="none" stroke={`url(#${id}r)`} strokeWidth="5" />
      {Array.from({ length: 6 }, (_, i) => (
        <circle key={i} className="cz-ember" cx={28 + i * 13} cy="14"  r={i % 2 ? 1.1 : 1.5} fill={pal.ember} style={{ animationDelay: `${i * 0.33}s` }} />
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

function Rainbow({ id }: { id: string }) {
  const N = 36, L = ring(43.5), seg = L / N;
  const arc = (w: number, o = 1) => Array.from({ length: N }, (_, i) => (
    <circle key={i} cx={C} cy={C} r="43.5" fill="none" stroke={`hsl(${i * 10} 100% 62%)`} strokeWidth={w} opacity={o} strokeDasharray={`${seg + 0.6} ${L - seg - 0.6}`} strokeDashoffset={-i * seg} />
  ));
  return (
    <>
      <defs><filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" /></filter></defs>
      <g className="cz-spin"><g filter={`url(#${id}g)`}>{arc(9, 0.8)}</g>{arc(5.5)}</g>
      <circle cx={C} cy={C} r="46.6" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth=".7" />
      <circle cx={C} cy={C} r="40.6" fill="none" stroke="rgba(0,0,0,.45)" strokeWidth="1" />
      {[[18, 22], [100, 30], [96, 100], [22, 96]].map(([x, y], i) => (
        <path key={i} className="cz-twinkle" style={{ animationDelay: `${i * 0.45}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - 6} L${x + 1.6} ${y - 1.6} L${x + 6} ${y} L${x + 1.6} ${y + 1.6} L${x} ${y + 6} L${x - 1.6} ${y + 1.6} L${x - 6} ${y} L${x - 1.6} ${y - 1.6} Z`} fill="#fff" />
      ))}
    </>
  );
}

// Тахометр: шкала на 270°, красная зона, стрелка-дуга набирает обороты и сбрасывает
function Tacho({ id }: { id: string }) {
  const R = 44, L = ring(R), arcLen = L * 0.75;
  return (
    <>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ffb02e" /><stop offset=".6" stopColor="#ff5a1f" /><stop offset="1" stopColor="#ff1f3d" /></linearGradient>
        <filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <circle cx={C} cy={C} r="45" fill="none" stroke="#0c0c10" strokeWidth="9.5" /><circle cx={C} cy={C} r="49.8" fill="none" stroke="#3a3a44" strokeWidth="1.2" />
      <g transform={`rotate(135 ${C} ${C})`}>
        <circle cx={C} cy={C} r={R} fill="none" stroke="#24242b" strokeWidth="5" strokeDasharray={`${arcLen} ${L}`} />
        <circle cx={C} cy={C} r={R} fill="none" stroke="#ff1f3d" strokeWidth="5" opacity=".45" strokeDasharray={`${arcLen * 0.2} ${L}`} strokeDashoffset={-arcLen * 0.8} />
        <circle className="cz-rev" cx={C} cy={C} r={R} fill="none" stroke={`url(#${id}a)`} strokeWidth="5" strokeLinecap="round" filter={`url(#${id}g)`}
          style={{ strokeDasharray: `${arcLen} ${L}`, ['--len' as any]: arcLen }} />
      </g>
      {Array.from({ length: 28 }, (_, i) => {
        const a = 135 + i * 10, big = i % 3 === 0, red = i >= 22;
        return <g key={i} transform={`rotate(${a + 90} ${C} ${C})`}><line x1={C} y1={big ? 8.5 : 10} x2={C} y2="12.6" stroke={red ? '#ff4d5e' : '#e9e9ef'} strokeWidth={big ? 1.4 : 0.7} opacity={big ? 1 : 0.6} /></g>;
      })}
      <circle cx={C} cy={C} r="40.4" fill="none" stroke="#000" strokeOpacity=".6" strokeWidth="1" />
      <rect x={C - 9} y="99" width="18" height="7.5" rx="2" fill="#16161b" stroke="#ff5a1f" strokeWidth=".8" />
      <text x={C} y="104.8" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#ffb02e" fontFamily="system-ui, sans-serif">RPM</text>
    </>
  );
}

// Покрышка: шина с протектором и надписью на боковине, тонкий хромированный обод
function Tire({ id }: { id: string }) {
  return (
    <>
      <defs>
        <path id={`${id}t`} d={`M ${C} ${C} m -45.5 0 a 45.5 45.5 0 1 1 91 0 a 45.5 45.5 0 1 1 -91 0`} />
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor="#7d838c" /><stop offset=".5" stopColor="#f2f4f6" /><stop offset=".75" stopColor="#4f555e" /><stop offset="1" stopColor="#dfe3e8" /></linearGradient>
              </defs>
      <g className="cz-spin-slow">
        <circle cx={C} cy={C} r="46.6" fill="none" stroke="#18181d" strokeWidth="9.6" />
        <circle cx={C} cy={C} r="51.2" fill="none" stroke="#0b0b0d" strokeWidth="1" /><circle cx={C} cy={C} r="43.2" fill="none" stroke="#2c2c33" strokeWidth="1" />
        {Array.from({ length: 40 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 9} ${C} ${C})`}><path d={`M${C - 2.2} 8.6 L${C + 1.2} 8.6 L${C + 2.2} 13 L${C - 1.2} 13 Z`} fill="#0b0b0d" /></g>
        ))}
        <text fontSize="5" fontWeight="800" letterSpacing="1.4" fill="#d9d9e0" fontFamily="system-ui, sans-serif">
          <textPath href={`#${id}t`} startOffset="0">CARGOO · RACING · SLICK · CARGOO · RACING · SLICK ·</textPath>
        </text>
      </g>
      <circle cx={C} cy={C} r="41.6" fill="none" stroke={`url(#${id}m)`} strokeWidth="2.6" />
      <g className="cz-spin"><circle cx={C} cy={C} r="41.6" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="2.6" strokeDasharray={`6 ${ring(41.6) - 6}`} strokeLinecap="round" /></g>
      <path d={`M${C - 9} 9.5 L${C + 9} 9.5 L${C + 7} 13.8 L${C - 7} 13.8 Z`} fill="#ffd400" opacity=".95" />
    </>
  );
}

// Голограмма: переливающееся кольцо пастельных цветов с бликом и блёстками
function Holo({ id }: { id: string }) {
  const N = 24, L = ring(44), seg = L / N, hues = [320, 280, 210, 170, 120, 55, 20, 340];
  const segs = (w: number) => Array.from({ length: N }, (_, i) => (
    <circle key={i} cx={C} cy={C} r="44" fill="none" stroke={`hsl(${hues[i % hues.length]} 100% 78%)`} strokeWidth={w} strokeDasharray={`${seg + 0.6} ${L - seg - 0.6}`} strokeDashoffset={-i * seg} />
  ));
  return (
    <>
      <defs>
        <filter id={`${id}b`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.6" /></filter>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <g className="cz-spin-slow"><g filter={`url(#${id}b)`} opacity=".9">{segs(11)}</g><g filter={`url(#${id}b)`}>{segs(6)}</g></g>
      <circle cx={C} cy={C} r="44" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="5.5" />
      <g className="cz-spin-fast"><circle cx={C} cy={C} r="44" fill="none" stroke={`url(#${id}s)`} strokeWidth="5.5" strokeDasharray={`22 ${L - 22}`} strokeLinecap="round" /></g>
      <circle cx={C} cy={C} r="47.2" fill="none" stroke="rgba(255,255,255,.7)" strokeWidth=".6" />
      <circle cx={C} cy={C} r="40.8" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth=".6" />
      {dots(9, 21).map((p, i) => {
        const a = (i / 9) * Math.PI * 2 + p.d, rr = 50 + p.s * 3, x = C + Math.cos(a) * rr, y = C + Math.sin(a) * rr, k = 2 + p.s * 2;
        return <path key={i} className="cz-twinkle" style={{ animationDelay: `${-p.d}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - k} L${x + k * 0.25} ${y - k * 0.25} L${x + k} ${y} L${x + k * 0.25} ${y + k * 0.25} L${x} ${y + k} L${x - k * 0.25} ${y + k * 0.25} L${x - k} ${y} L${x - k * 0.25} ${y - k * 0.25} Z`} fill="#fff" />;
      })}
    </>
  );
}

// Молния: электрические разряды бегут по кольцу и вспыхивают
function bolts(seed: number, n: number) {
  let x = seed >>> 0;
  const r = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: n }, () => {
    const a0 = r() * Math.PI * 2, span = 0.7 + r() * 0.8, steps = 9;
    let d = '';
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (span * k) / steps, rr = 44 + (k === 0 || k === steps ? 0 : (r() - 0.5) * 9);
      d += `${k ? 'L' : 'M'}${(C + Math.cos(a) * rr).toFixed(1)} ${(C + Math.sin(a) * rr).toFixed(1)} `;
    }
    return d;
  });
}
function Bolt({ id }: { id: string }) {
  return (
    <>
      <defs><filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#3d7bff" strokeWidth="6" opacity=".35" filter={`url(#${id}g)`} className="cz-breathe" />
      <circle cx={C} cy={C} r="44" fill="none" stroke="#9cc4ff" strokeWidth="2" filter={`url(#${id}g)`} />
      {[0, 1, 2].map((g) => (
        <g key={g} className="cz-zap" style={{ animationDelay: `${g * -0.4}s` }} filter={`url(#${id}g)`}>
          {bolts(31 + g * 7, 3).map((d, i) => <path key={i} d={d} fill="none" stroke={i ? '#d6e6ff' : '#ffffff'} strokeWidth={i ? 1 : 1.5} strokeLinejoin="round" />)}
        </g>
      ))}
      <g className="cz-spin-fast"><circle cx={C} cy="16" r="2" fill="#fff" filter={`url(#${id}g)`} /></g>
    </>
  );
}

// Финиш: два ряда шахматной клетки вращаются навстречу друг другу
function Finish() {
  const row = (r: number, n: number, cls: string, w: number) => {
    const L = ring(r), seg = L / n;
    return (
      <g className={cls}>
        <circle cx={C} cy={C} r={r} fill="none" stroke="#f4f4f6" strokeWidth={w} />
        <circle cx={C} cy={C} r={r} fill="none" stroke="#111114" strokeWidth={w} strokeDasharray={`${seg} ${seg}`} />
      </g>
    );
  };
  return (
    <>
      <circle cx={C} cy={C} r="48.6" fill="none" stroke="#111114" strokeWidth="1.4" />
      {row(46, 36, 'cz-spin-rev', 4)}
      {row(42, 36, 'cz-spin-slow', 4)}
      <circle cx={C} cy={C} r="40" fill="none" stroke="#111114" strokeWidth="1" />
      <circle cx={C} cy={C} r="44" fill="none" stroke="#111114" strokeWidth=".6" />
      <g transform={`translate(${C + 24} 6)`}><g className="cz-wave-flag">
        <line x1="0" y1="0" x2="0" y2="18" stroke="#d6d6dc" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M0 1 Q6 -1 12 1.5 L12 9.5 Q6 7 0 9 Z" fill="#f4f4f6" />
        <path d="M0 1 h4 v4 h-4 Z M8 1.2 h4 v4 h-4 Z M4 5 h4 v4 h-4 Z" fill="#111114" />
      </g></g>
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

const Nitro = ({ id }: { id: string }) => <Fire id={id} pal={NITRO} />;
const FRAMES: Record<string, (p: { id: string }) => ReactNode> = { chrome: Chrome, fire: Fire, pulse: Pulse, rainbow: Rainbow, gold: Gold, legend: Legend,
  tacho: Tacho, tire: Tire, holo: Holo, bolt: Bolt, finish: Finish, nitro: Nitro };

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

// языки пламени в стиле хот-рода: от левого края вправо (viewBox 200×100)
const FLAME_PATHS = [
  'M-5 18 C30 10 60 14 92 4 C80 14 70 18 76 22 C100 14 120 16 150 8 C134 22 112 26 96 32 C70 38 30 34 -5 40 Z',
  'M-5 46 C40 38 80 44 128 36 C116 44 104 48 110 52 C138 46 162 50 196 44 C170 58 140 62 110 64 C70 68 30 62 -5 70 Z',
  'M-5 76 C30 70 56 74 84 68 C76 76 70 80 78 84 C96 80 112 82 136 78 C118 90 92 94 66 94 C40 96 15 92 -5 98 Z',
];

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
    flames: <><i className="heat" /><svg className="decal" viewBox="0 0 200 100" preserveAspectRatio="none">
      <defs><linearGradient id="pbfl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff2a8" /><stop offset=".35" stopColor="#ffc21a" /><stop offset=".7" stopColor="#ff5a00" /><stop offset="1" stopColor="#d10f00" /></linearGradient></defs>
      {FLAME_PATHS.map((d, k) => <path key={k} d={d} fill="url(#pbfl)" stroke="#2a0500" strokeWidth="1.6" strokeLinejoin="round" />)}
      {FLAME_PATHS.map((d, k) => <path key={'p' + k} d={d} fill="none" stroke="#5ad1ff" strokeWidth=".7" strokeDasharray="0" opacity=".85" transform="translate(-2.4 0)" />)}
    </svg><i className="sheen" />{parts(12, 3, 'ember')}</>,
    galaxy: <><i className="neb" /><i className="neb2" />{parts(46, 11, 'star')}<i className="shoot" /></>,
    aurora: <><i className="sky" />{parts(26, 5, 'star')}<i className="rib r1" /><i className="rib r2" /><i className="rib r3" /><i className="mtn" /></>,
    goldrush: <><i className="gold" /><i className="brush" /><i className="sheen" />{parts(14, 9, 'coin')}{parts(20, 13, 'spark')}</>,
    hologram: <><i className="foil" /><i className="lines" /><i className="glare" />{parts(22, 17, 'spark')}</>,
    nightcity: <><i className="sky" />{parts(9, 23, 'bokeh')}<i className="city c2" /><i className="city c1" /><i className="road" />
      {[0, 1, 2, 3, 4, 5].map((k) => <b key={k} className={`trail ${k % 2 ? 'tw' : 'tr'}`} style={{ bottom: `${4 + (k % 3) * 5}%`, animationDelay: `${-k * 0.47}s`, animationDuration: `${1.2 + (k % 3) * 0.35}s` }} />)}</>,
    warp: <><i className="core" />{dots(44, 29).map((p, k) => <s key={k} className="ray" style={{ ['--a' as any]: `${p.x * 3.6}deg`, ['--s' as any]: p.s, animationDelay: `${-p.d * 0.3}s` }} />)}<i className="ring" /></>,
    drift: <><i className="asph" /><svg className="skid" viewBox="0 0 200 100" preserveAspectRatio="none">
      {[0, 9].map((o) => <path key={o} d={`M-10 ${92 - o} C 50 ${88 - o}, 70 ${30 - o}, 130 ${38 - o} S 190 ${70 - o}, 215 ${60 - o}`} fill="none" stroke="rgba(0,0,0,.75)" strokeWidth="5" strokeDasharray="2.6 1.1" />)}
    </svg>{[0, 1, 2, 3, 4].map((k) => <b key={k} className={`smoke s${k % 2}`} style={{ top: `${10 + k * 14}%`, animationDelay: `${-k * 1.3}s` }} />)}<i className="glow" /></>,
    storm: <><i className="clouds" /><i className="clouds c2" /><i className="rain" /><svg className="bolt" viewBox="0 0 100 100" preserveAspectRatio="xMidYMin meet"><path d="M58 0 L44 38 L56 40 L38 78 L48 79 L36 100" fill="none" stroke="#e8f0ff" strokeWidth="2" strokeLinejoin="round" /></svg><i className="flash" /></>,
  };
  return <div className={`pb pb-${id}`} aria-hidden>{layers[id] ?? null}</div>;
}
export const FRAME_IDS = Object.keys(FRAMES);
export const BG_IDS = ['carbon', 'checker', 'neon', 'flames', 'galaxy', 'aurora', 'goldrush', 'hologram', 'nightcity', 'warp', 'drift', 'storm'];
