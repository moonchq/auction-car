// Tuning.tsx — тюнинг машины: 8 узлов по 5 уровней, сравнение «до/после» перед покупкой.
// Цены, уровни и проверки — на сервере (lib/tuning.js + триггеры tuning_buys); здесь только показ.
import { useEffect, useState } from 'react';
import { Wrench } from 'lucide-react';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money } from '../format';
import { Sheet } from '../components';
import { Sect } from '../ui';
import { carMass, carAero } from '../drive.js';
import { fx } from '../sound';
import { t } from '../i18n';

const pct = (x: number) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}%`;
// прирост силы машины: сила — логарифмическая, разница → проценты
const gain = (a: number, b: number) => Math.exp(b - a) - 1;
const ROWS: [string, string, (c: any) => number, (v: number) => string, boolean][] = [
  ['power', 'Мощность, л.с.', (c) => c.power, (v) => String(v), true],
  ['speed', 'Скорость, км/ч', (c) => c.max_speed, (v) => String(v), true],
  ['accel', 'Разгон 0–100, с', (c) => c.accel_x100 / 100, (v) => v.toFixed(2).replace('.', ','), false],
  ['handling', 'Управляемость', (c) => c.handling, (v) => String(v), true],
  ['rel', 'Надёжность', (c) => c.reliability, (v) => String(v), true],
  ['grip', 'Сцепление шин', (c) => c.tireK, (v) => pct(v - 1), true],
  ['brake', 'Тормоза', (c) => c.brakeK, (v) => pct(v - 1), true],
  ['aero', 'Аэродинамика', (c) => carAero(c), (v) => String(Math.round(v * 100)), true],
  ['mass', 'Масса, кг', (c) => carMass(c), (v) => String(v), false],
];

export function Tuning({ userCarId, onChange }: { userCarId: number; onChange?: () => void }) {
  const [v, setV] = useState<any>(null);
  const [part, setPart] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { call('app_garage', { action: 'tune', id: userCarId }).then(setV, (e) => toast(errorText(e))); }, [userCarId]);
  if (!v) return null;
  const buy = async () => {
    if (!part || busy) return;
    setBusy(true);
    try {
      const r = await call('app_garage', { action: 'tune_buy', id: userCarId, part: part.id, clientId: clientId() });
      haptic('success'); fx.coin(); toast(t('{p}: уровень {l}', { p: t(part.name), l: r.levels[part.id] }));
      setV(r); setPart(r.parts.find((p: any) => p.id === part.id)); onChange?.();
    } catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const g = gain(v.base_strength, v.strength);
  return (
    <>
      <Sect>{t('Тюнинг')}</Sect>
      <div className="card col g10">
        <div className="row between">
          <div className="col g2"><b>{t('Уровень {a} из {b}', { a: v.total, b: v.parts.length * 5 })}</b><span className="xs muted">{t('Вложено {m}', { m: money(v.spent) })}</span></div>
          <div className={`tune-gain${g > 0 ? ' on' : ''}`}>{g > 0 ? pct(g) : '0%'}<span>{t('к силе')}</span></div>
        </div>
        <div className="tune-grid">
          {v.parts.map((p: any) => (
            <button key={p.id} className="tune-part press" onClick={() => { fx.tap(); setPart(p); }}>
              <span className="row g6" style={{ width: '100%' }}><span className="tune-ic">{p.icon}</span><b className="sm">{t(p.name)}</b></span>
              <span className="row between" style={{ width: '100%' }}>
                <span className="tune-dots">{Array.from({ length: p.max }, (_, i) => <i key={i} className={i < p.level ? 'on' : ''} />)}</span>
                <span className={`xs b ${p.price ? '' : 'c-green'}`}>{p.price ? money(p.price) : t('МАКС')}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="xs faint">{t('Тюнинг остаётся на машине при продаже другому игроку. При продаже государству и в апгрейдере он теряется.')}</div>
      </div>

      <Sheet open={!!part} onClose={() => setPart(null)} title={part ? `${part.icon} ${t(part.name)}` : ''}>
        {part && (
          <div className="col g12">
            <div className="sm muted">{t('Улучшает: {w}', { w: t(part.what) })}</div>
            <div className="row g6 tune-dots big">{Array.from({ length: part.max }, (_, i) => <i key={i} className={i < part.level ? 'on' : ''} />)}<span className="sm b">{part.level} / {part.max}</span></div>
            {part.after ? (
              <>
                <div className="tune-cmp">
                  <div className="row between xs muted"><span>{t('Характеристика')}</span><span>{t('сейчас → после')}</span></div>
                  {ROWS.map(([k, label, get, fmt, up]) => {
                    const a = get(v.tuned), b = get(part.after);
                    if (Math.abs(a - b) < 1e-9) return null;
                    const better = up ? b > a : b < a;
                    return <div key={k} className="row between sm"><span>{t(label)}</span><span>{fmt(a)} → <b className={better ? 'c-green' : 'c-red'}>{fmt(b)}</b></span></div>;
                  })}
                </div>
                <button className="btn go xl w" disabled={busy} onClick={buy}><Wrench size={18} /> {t('Улучшить за {m}', { m: money(part.price) })}</button>
              </>
            ) : <div className="h3 c-green">{t('Узел на максимуме')}</div>}
          </div>
        )}
      </Sheet>
    </>
  );
}
