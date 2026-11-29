// Апгрейдер: ставишь от 1 до 6 своих машин, выбираешь машину дороже — стрелка на кольце решает.
// Зелёная дуга — шанс выигрыша; сервер бросает число, клиент только показывает, где остановилась стрелка.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CarFront, Check, History, Sparkles, Target } from 'lucide-react';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money } from '../format';
import { CarArt, CarCard, CarInfo, RarityTag, Sheet } from '../components';
import { AppBar, Sect, Li, Empty, Ic } from '../ui';
import { useApp } from '../App';
import { CarFilterBar, applyCarFilter, F0, type CarF } from '../carfilter';
import { fx } from '../sound';
import { t } from '../i18n';

const pct = (ppm: number) => (ppm / 10_000).toFixed(ppm >= 100_000 ? 1 : 2) + '%';
const MULTS = [1.5, 2, 3, 5, 10];
const SPIN_MS = 4600;

export function Upgrader() {
  const { reload, setTab, pop } = useApp();
  const [g, setG] = useState<any>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [tg, setTg] = useState<any>(null);
  const [target, setTarget] = useState<any>(null);
  const [pick, setPick] = useState(false);
  const [f, setF] = useState<CarF>(F0);
  const [tf, setTf] = useState<CarF>({ ...F0, sort: 'cheap' });
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [hist, setHist] = useState<any[]>([]);
  const turns = useRef(0);

  const load = useCallback(() => call('app_garage', { action: 'list' }).then(setG, (e) => toast(errorText(e))), []);
  const loadHist = useCallback(() => call('app_garage', { action: 'up_history' }).then((r: any) => setHist(r.history), () => {}), []);
  useEffect(() => { load(); loadHist(); }, [load, loadHist]);

  // цели и шансы — с сервера, при каждом изменении ставки
  useEffect(() => {
    if (!sel.length) { setTg(null); setTarget(null); return; }
    let live = true;
    call('app_garage', { action: 'up_targets', items: sel }).then((r: any) => {
      if (!live) return;
      setTg(r);
      setTarget((cur: any) => (cur && r.targets.find((c: any) => c.id === cur.id)) || null);
    }, (e) => toast(errorText(e)));
    return () => { live = false; };
  }, [sel]);

  const cars = useMemo(() => (g?.cars ?? []).filter((c: any) => !c.listed), [g]);
  const shown = applyCarFilter(cars, f);
  const max = tg?.max_items ?? 6;
  const toggle = (id: number) => {
    if (spinning) return;
    fx.tap();
    setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length >= max ? (toast(t('Не больше {n} машин', { n: max })), s) : [...s, id]);
  };
  const byMult = (m: number) => {
    if (!tg?.targets?.length) return;
    const want = tg.value * m;
    const best = tg.targets.reduce((a: any, c: any) => (Math.abs(c.price - want) < Math.abs(a.price - want) ? c : a));
    fx.tap(); setTarget(best);
  };

  const spin = async () => {
    if (!target || spinning) return;
    setSpinning(true); setRes(null);
    let r: any;
    try { r = await call('app_garage', { action: 'up_spin', items: sel, target: target.id, clientId: clientId() }); }
    catch (e) { haptic('error'); toast(errorText(e)); setSpinning(false); return; }
    // стрелка: несколько оборотов и остановка там, где выпало число (0 — верх, по часовой)
    turns.current += 5;
    setAngle(turns.current * 360 + (r.roll / 1_000_000) * 360);
    fx.engine();
    setTimeout(() => {
      setSpinning(false); setRes(r);
      if (r.won) fx.reveal(r.car.rarity); else fx.error();
      setSel([]); setTarget(null); load(); loadHist(); reload();
    }, SPIN_MS + 200);
  };

  if (!g) return <><AppBar title={t('Апгрейдер')} back={pop} /><div className="page" /></>;
  const chance = target?.chance_ppm ?? 0;
  const R = 92, C = 2 * Math.PI * R;
  return (
    <>
      <AppBar title={t('Апгрейдер')} back={pop} />
      <div className="page">
        <div className="card up-stage">
          <div className="up-side">
            <div className="xs muted">{t('Ставка')}</div>
            <div className="b num">{money(tg?.value ?? 0)}</div>
            <div className="xs muted">{t('{n} из {m} машин', { n: sel.length, m: max })}</div>
          </div>
          <div className={`up-ring${res ? (res.won ? ' won' : ' lost') : ''}`}>
            <svg viewBox="0 0 220 220">
              <circle cx="110" cy="110" r={R} className="up-track" />
              {chance > 0 && <circle cx="110" cy="110" r={R} className="up-win" strokeDasharray={`${(C * chance) / 1_000_000} ${C}`} transform="rotate(-90 110 110)" />}
            </svg>
            <div className="up-needle" style={{ transform: `rotate(${angle}deg)`, transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(.15,.75,.12,1)` : 'none' }}><i /></div>
            <div className="up-center">
              {target ? <><div className="up-pct">{pct(chance)}</div><div className="xs muted">{t('шанс')}</div></> : <Target size={34} className="muted" />}
            </div>
          </div>
          <div className="up-side r">
            <div className="xs muted">{t('Цель')}</div>
            <div className="b num">{target ? money(target.price) : '—'}</div>
            <div className="xs muted">{target ? `×${(target.price / (tg?.value || 1)).toFixed(2)}` : t('не выбрана')}</div>
          </div>
        </div>

        {sel.length > 0 && (
          <div className="card col g8">
            <div className="row between"><span className="sb">{t('Цель апгрейда')}</span><button className="btn s" disabled={spinning} onClick={() => setPick(true)}>{t('Все машины')}</button></div>
            <div className="row wrap g6">
              {MULTS.map((m) => <button key={m} className="chip" disabled={spinning || !tg?.targets?.length} onClick={() => byMult(m)}>×{m}</button>)}
            </div>
            {target ? (
              <button className={`up-target press r-${target.rarity}`} disabled={spinning} onClick={() => setPick(true)}>
                <CarArt car={target} height={84} />
                <div className="grow col g4" style={{ textAlign: 'left' }}>
                  <div className="sb l2">{target.name}</div>
                  <div className="row g6"><RarityTag r={target.rarity} /><span className="price sm">{money(target.price)}</span></div>
                </div>
              </button>
            ) : <div className="sm muted">{tg?.targets?.length ? t('Выбери множитель или машину из списка') : t('Нет машин дороже с шансом от {p}', { p: pct(tg?.min_ppm ?? 10_000) })}</div>}
            <button className="btn go xl w" disabled={!target || spinning} onClick={spin}>
              <Sparkles size={18} /> {spinning ? t('Крутим…') : target ? t('Апгрейд · {p}', { p: pct(chance) }) : t('Выбери цель')}
            </button>
            <div className="xs muted">{t('Проиграешь — поставленные машины сгорят. Шанс = ставка / цена цели − {e}%, не больше {m}.', { e: (tg?.edge_bps ?? 1000) / 100, m: pct(tg?.max_ppm ?? 750_000) })}</div>
          </div>
        )}

        <Sect>{t('Твои машины')}</Sect>
        {cars.length ? (
          <>
            <CarFilterBar list={cars} f={f} onChange={setF} compact />
            <div className="grid2">
              {shown.map((c: any) => (
                <CarCard key={c.user_car_id} car={c} onClick={() => toggle(c.user_car_id)}
                  ribbon={sel.includes(c.user_car_id) ? <span className="up-check"><Check size={14} /></span> : undefined} />
              ))}
            </div>
          </>
        ) : <Empty icon={CarFront} title={t('Гараж пуст')} text={t('Выиграй контейнер на аукционе — внутри будет машина.')} action={t('К аукциону')} onAction={() => setTab('auction')} />}

        {hist.length > 0 && (
          <>
            <Sect>{t('Последние апгрейды')}</Sect>
            <div className="card list">
              {hist.map((h) => (
                <Li key={h.id} icon={h.won ? ArrowUpRight : History} tone={h.won ? 'green' : 'red'} title={h.name}
                  sub={t('{a} → {b} · шанс {p}', { a: money(h.in_value), b: money(h.target_value), p: pct(h.chance_ppm) })}
                  right={<b className={h.won ? 'c-green' : 'c-red'}>{h.won ? t('Выигрыш') : t('Мимо')}</b>} />
              ))}
            </div>
          </>
        )}
      </div>

      <Sheet open={pick} onClose={() => setPick(false)} title={t('Цель апгрейда')}>
        <div className="col g12">
          {tg?.targets?.length ? (
            <>
              <CarFilterBar list={tg.targets} f={tf} onChange={setTf} compact />
              <div className="grid2">
                {applyCarFilter(tg.targets, tf).map((c: any) => (
                  <CarCard key={c.id} car={c} ribbon={pct(c.chance_ppm)} onClick={() => { fx.tap(); setTarget(c); setPick(false); }} />
                ))}
              </div>
            </>
          ) : <Empty icon={Target} title={t('Нет подходящих машин')} />}
        </div>
      </Sheet>

      <Sheet open={!!res} onClose={() => setRes(null)} title={res?.won ? t('Апгрейд удался!') : t('Не повезло')}>
        {res && (res.won ? (
          <CarInfo car={res.car} priceLabel={t('Стоимость')}>
            <div className="sm muted">{t('Шанс был {p} — машина уже в гараже', { p: pct(res.chance_ppm) })}</div>
            <button className="btn go xl w" onClick={() => setRes(null)}>{t('Отлично')}</button>
          </CarInfo>
        ) : (
          <div className="col g12" style={{ textAlign: 'center' }}>
            <Ic icon={History} tone="red" size={56} />
            <div className="h3">{t('Стрелка остановилась мимо')}</div>
            <div className="sm muted">{t('Шанс был {p}. Машины на {m} сгорели.', { p: pct(res.chance_ppm), m: money(res.in_value) })}</div>
            <button className="btn w" onClick={() => setRes(null)}>{t('Ещё раз')}</button>
          </div>
        ))}
      </Sheet>
    </>
  );
}
