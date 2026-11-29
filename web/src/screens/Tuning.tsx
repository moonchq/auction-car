// Tuning.tsx — тюнинг машины: 8 узлов по 5 ступеней реальных доработок, сравнение «до/после» перед покупкой.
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
      haptic('success'); fx.coin(); toast(t('Установлено: {s}', { s: t(part.steps[r.levels[part.id] - 1] ?? part.name) }));
      setV(r); setPart(r.parts.find((p: any) => p.id === part.id)); onChange?.();
    } catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const g = gain(v.base_strength, v.strength);
  const cap = Math.round((v.max_gain ?? 0.2) * 100);
  return (
    <>
      <Sect help={<>
        <p>{t('Каждый узел — 5 ступеней настоящих доработок: от прошивки Stage 1 до гибридной турбины, от спортивных колодок до карбон-керамики.')}</p>
        <p>{t('Полный тюнинг даёт столько, сколько и в жизни: мощность до +{c} %, разгон до 0–100 быстрее до {c} %, тормоза до +{c} %, сцепление до +15 %.', { c: cap })}</p>
        <p>{t('Ступень стоит процент от цены машины: чем дороже машина, тем дороже детали.')}</p>
        <p>{t('Тюнинг остаётся на машине при продаже другому игроку. При продаже государству и в апгрейдере он теряется.')}</p>
      </>}>{t('Тюнинг')}</Sect>
      <div className="card list">
        <div className="li">
          <div className="grow"><div className="sb">{t('Ступеней {a} из {b}', { a: v.total, b: v.parts.length * 5 })}</div><div className="xs muted">{t('Вложено {m}', { m: money(v.spent) })}</div></div>
          <div className={`tune-gain${g > 0 ? ' on' : ''}`}>{g > 0 ? pct(g) : '0%'}<span>{t('к силе')}</span></div>
        </div>
        {v.parts.map((p: any) => (
          <button key={p.id} className="li press" onClick={() => { fx.tap(); setPart(p); }}>
            <span className="ev-ic">{p.icon}</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="sb">{t(p.name)}</span><br />
              <span className="xs muted ell" style={{ display: 'block' }}>{p.level ? t(p.steps[p.level - 1]) : t('Заводское')}</span>
            </span>
            <span className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
              <span className="tune-dots">{Array.from({ length: p.max }, (_, i) => <i key={i} className={i < p.level ? 'on' : ''} />)}</span>
              <span className={`xs b ${p.price ? '' : 'c-green'}`}>{p.price ? money(p.price) : t('максимум')}</span>
            </span>
          </button>
        ))}
      </div>

      <Sheet open={!!part} onClose={() => setPart(null)} title={part ? `${part.icon} ${t(part.name)}` : ''}>
        {part && (
          <div className="col g12">
            <div className="tune-steps">
              {part.steps.map((name: string, i: number) => (
                <div key={i} className={`tune-step${i < part.level ? ' done' : i === part.level ? ' next' : ''}`}>
                  <span className="n">{i < part.level ? '✓' : i + 1}</span>
                  <span className="grow">{t(name)}</span>
                  <span className="xs muted">{i < part.level ? t('стоит') : i === part.level ? money(part.price) : ''}</span>
                </div>
              ))}
            </div>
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
                <button className="btn go xl w" disabled={busy} onClick={buy}><Wrench size={18} /> {t('Поставить за {m}', { m: money(part.price) })}</button>
              </>
            ) : <div className="h3 c-green center">{t('Узел на максимуме')}</div>}
          </div>
        )}
      </Sheet>
    </>
  );
}
