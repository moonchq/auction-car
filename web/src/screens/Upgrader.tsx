// Апгрейдер: ставишь свои машины (1–6) и, если хочешь, доплачиваешь деньгами — колесо решает,
// получишь ли машину дороже. Цель выбирается ползунком шанса или множителем, зелёный сектор на колесе —
// шанс выигрыша. Число бросает сервер, колесо только показывает, где оно остановилось.
// Всё на одном экране без прокрутки; машины для ставки и цель выбираются в шторках.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CarFront, Check, Sparkles, Target } from 'lucide-react';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money, short } from '../format';
import { CarArt, Sheet } from '../components';
import { AppBar, Empty } from '../ui';
import { useApp } from '../App';
import { CarFilterBar, applyCarFilter, F0, type CarF } from '../carfilter';
import { fx } from '../sound';
import { t } from '../i18n';

const pct = (ppm: number) => (ppm / 10_000).toFixed(ppm >= 100_000 ? 1 : 2).replace('.', ',') + '%';
const MULTS = [1.5, 2, 3, 5, 10];
const CASH = [0, 0.25, 0.5, 1];
const SPIN_MS = 5200;

export function Upgrader() {
  const { me, reload, setTab, pop } = useApp();
  const [g, setG] = useState<any>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [cashK, setCashK] = useState(0);
  const [tg, setTg] = useState<any>(null);
  const [target, setTarget] = useState<any>(null);
  const [pick, setPick] = useState(false);
  const [mine, setMine] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [f, setF] = useState<CarF>(F0);
  const [tf, setTf] = useState<CarF>({ ...F0, sort: 'cheap' });
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [hist, setHist] = useState<any[]>([]);
  const base = useRef(0);

  const load = useCallback(() => call('app_garage', { action: 'list' }).then(setG, (e) => toast(errorText(e))), []);
  const loadHist = useCallback(() => call('app_garage', { action: 'up_history' }).then((r: any) => setHist(r.history), () => {}), []);
  useEffect(() => { load(); loadHist(); }, [load, loadHist]);

  const cars = useMemo(() => (g?.cars ?? []).filter((c: any) => !c.listed), [g]);
  const carsValue = cars.filter((c: any) => sel.includes(c.user_car_id)).reduce((s: number, c: any) => s + c.price, 0);
  const cash = Math.min(me.balance, Math.round((carsValue * cashK) / 100) * 100);

  // цели и шансы — с сервера, при каждом изменении ставки
  useEffect(() => {
    if (!sel.length) { setTg(null); setTarget(null); return; }
    let live = true;
    const h = setTimeout(() => call('app_garage', { action: 'up_targets', items: sel, cash }).then((r: any) => {
      if (!live) return;
      setTg(r);
      setTarget((cur: any) => (cur && r.targets.find((c: any) => c.id === cur.id)) || null);
    }, (e) => toast(errorText(e))), 150);
    return () => { live = false; clearTimeout(h); };
  }, [sel, cash]);

  const shown = applyCarFilter(cars, f);
  const max = tg?.max_items ?? 6;
  const toggle = (id: number) => {
    if (spinning) return;
    fx.tap(); setRes(null);
    setSel((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length >= max ? (toast(t('Не больше {n} машин', { n: max })), s) : [...s, id]);
  };
  const nearest = (key: (c: any) => number, want: number) => tg?.targets?.length
    ? tg.targets.reduce((a: any, c: any) => (Math.abs(key(c) - want) < Math.abs(key(a) - want) ? c : a)) : null;
  const byMult = (m: number) => { const c = nearest((x) => x.price, (tg?.value ?? 0) * m); if (c) { fx.tap(); setTarget(c); setRes(null); } };
  const byChance = (ppm: number) => { const c = nearest((x) => x.chance_ppm, ppm); if (c && c.id !== target?.id) { fx.tap(); setTarget(c); setRes(null); } };

  const spin = async () => {
    if (!target || spinning) return;
    setSpinning(true); setRes(null);
    let r: any;
    try { r = await call('app_garage', { action: 'up_spin', items: sel, target: target.id, cash, clientId: clientId() }); }
    catch (e) { haptic('error'); toast(errorText(e)); setSpinning(false); return; }
    // колесо: 6 оборотов и остановка так, чтобы выпавшее число оказалось под стрелкой (стрелка сверху)
    base.current += 360 * 6;
    setAngle(base.current - (r.roll / 1_000_000) * 360);
    fx.engine();
    setTimeout(() => {
      setSpinning(false); setRes(r);
      if (r.won) { haptic('success'); fx.reveal(r.car.rarity); } else { haptic('error'); fx.error(); }
      setSel([]); setTarget(null); setCashK(0); load(); loadHist(); reload();
    }, SPIN_MS + 250);
  };

  if (!g) return <><AppBar title={t('Апгрейдер')} back={pop} /><div className="page" /></>;
  const chance = target?.chance_ppm ?? 0;
  const R = 100, C = 2 * Math.PI * R;
  const lo = tg?.targets?.length ? Math.min(...tg.targets.map((c: any) => c.chance_ppm)) : 0;
  const hi = tg?.targets?.length ? Math.max(...tg.targets.map((c: any) => c.chance_ppm)) : 0;
  const selCars = cars.filter((c: any) => sel.includes(c.user_car_id));
  const showCar = res?.won ? res.car : target;
  return (
    <>
      <AppBar title={t('Апгрейдер')} back={pop} help={<>
        <p>{t('Поставь от 1 до {n} своих машин и выбери машину дороже. Колесо крутится — если стрелка остановится на зелёном, машина твоя.', { n: max })}</p>
        <p>{t('Шанс = стоимость ставки / цена цели − {e}% комиссии, но не больше {m}.', { e: (tg?.edge_bps ?? 1000) / 100, m: pct(tg?.max_ppm ?? 750_000) })}</p>
        <p>{t('Доплата деньгами добавляется к ставке и поднимает шанс. Проиграешь — машины и доплата сгорят.')}</p>
        <p>{t('Тюнинг поставленных машин теряется.')}</p>
      </>} />
      {/* один экран без прокрутки: ставка и цель сверху, колесо, управление, кнопка */}
      <div className={`up3${res ? (res.won ? ' won' : ' lost') : ''}`}>
        <div className="up2-pair">
          <button className="up2-side press" disabled={spinning} onClick={() => cars.length ? setMine(true) : setTab('auction')}>
            <span className="xs muted">{t('Ставишь')}</span>
            <div className="up2-stack">{selCars.length ? selCars.slice(0, 3).map((c: any) => <CarArt key={c.user_car_id} car={c} height={36} />) : <CarFront size={26} className="faint" />}</div>
            <b className="num sm">{sel.length ? money(tg?.value ?? carsValue) : t('Выбрать машины')}</b>
            <span className="xs muted">{sel.length ? t('машин: {n}', { n: sel.length }) + (cash ? ` + ${short(cash)}` : '') : t('из гаража')}</span>
          </button>
          <ArrowRight size={18} className="faint" />
          <button className="up2-side press" disabled={!sel.length || spinning} onClick={() => setPick(true)}>
            <span className="xs muted">{res?.won ? t('Выиграл') : t('Получишь')}</span>
            <div className="up2-stack">{showCar ? <CarArt car={showCar} height={36} /> : <Target size={26} className="faint" />}</div>
            <b className="num sm">{showCar ? money(showCar.price) : t('Выбрать цель')}</b>
            <span className="xs muted ell" style={{ maxWidth: '100%' }}>{showCar ? showCar.name : sel.length ? t('машина дороже') : t('сначала ставка')}</span>
          </button>
        </div>

        <div className="up3-wheel">
          <div className="up2-wheel">
            <i className="up2-arrow" />
            <svg viewBox="0 0 240 240" style={{ transform: `rotate(${angle}deg)`, transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(.12,.7,.08,1)` : 'none' }}>
              <circle cx="120" cy="120" r={R} className="up2-track" />
              {chance > 0 && <circle cx="120" cy="120" r={R} className="up2-win" strokeDasharray={`${(C * chance) / 1_000_000} ${C}`} transform="rotate(-90 120 120)" />}
              {Array.from({ length: 40 }, (_, i) => <line key={i} x1="120" y1="8" x2="120" y2={i % 5 ? 14 : 18} transform={`rotate(${i * 9} 120 120)`} className="up2-tick" />)}
            </svg>
            <div className="up2-center">
              {res ? <><div className={`up2-res ${res.won ? 'c-green' : 'c-red'}`}>{res.won ? t('АПГРЕЙД!') : t('МИМО')}</div><div className="xs muted">{t('шанс был {p}', { p: pct(res.chance_ppm) })}</div></>
                : target ? <><div className="up2-pct">{pct(chance)}</div><div className="xs muted">×{(target.price / (tg?.value || 1)).toFixed(2).replace('.', ',')}</div></>
                : <div className="sm muted center" style={{ maxWidth: 110 }}>{sel.length ? t('Выбери цель') : t('Поставь машины')}</div>}
            </div>
          </div>
          {hist.length > 0 && <button className="up3-hist" onClick={() => setHistOpen(true)}>{hist.slice(0, 5).map((h) => <i key={h.id} className={`up2-dot ${h.won ? 'won' : 'lost'}`} />)}</button>}
        </div>

        <div className="up3-ctl">
          <input type="range" className="up2-range" min={lo} max={hi || 1} step={1000} value={chance || lo} disabled={spinning || !tg?.targets?.length || tg.targets.length < 2} onChange={(e) => byChance(Number(e.target.value))} />
          <div className="up3-chips">
            {MULTS.map((m) => <button key={m} className="chip" disabled={spinning || !tg?.targets?.length} onClick={() => byMult(m)}>×{String(m).replace('.', ',')}</button>)}
          </div>
          <div className="up3-chips">
            {CASH.map((k) => <button key={k} className={`chip${cashK === k ? ' on' : ''}`} disabled={spinning || !sel.length || (k > 0 && me.balance < 100)} onClick={() => { fx.tap(); setCashK(k); setRes(null); }}>
              {k ? (carsValue ? `+${short(Math.min(me.balance, Math.round((carsValue * k) / 100) * 100))}` : `+${Math.round(k * 100)}%`) : t('Без доплаты')}</button>)}
          </div>
          <button className="btn go xl w" disabled={!target || spinning} onClick={spin}>
            <Sparkles size={18} /> {spinning ? t('Крутим…') : target ? t('Апгрейд · {p}', { p: pct(chance) }) : sel.length ? t('Выбери цель') : t('Выбери машины')}
          </button>
        </div>
      </div>

      <Sheet open={mine} onClose={() => setMine(false)} title={t('Твои машины · {a} из {b}', { a: sel.length, b: max })}>
        <div className="col g12">
          <CarFilterBar list={cars} f={f} onChange={setF} compact />
          <div className="grid3 up3-grid">
            {shown.map((c: any) => (
              <button key={c.user_car_id} className={`up3-car press r-${c.rarity}${sel.includes(c.user_car_id) ? ' on' : ''}`} onClick={() => toggle(c.user_car_id)}>
                {sel.includes(c.user_car_id) && <span className="up-check"><Check size={13} /></span>}
                <CarArt car={c} height={44} />
                <span className="xs sb ell" style={{ maxWidth: '100%' }}>{c.name}</span>
                <span className="xs muted">{short(c.price)}</span>
              </button>
            ))}
          </div>
          {!cars.length && <Empty icon={CarFront} title={t('Гараж пуст')} />}
          <div className="sheet-actions"><button className="btn go w" onClick={() => setMine(false)}>{sel.length ? t('Готово · {m}', { m: money(carsValue) }) : t('Закрыть')}</button></div>
        </div>
      </Sheet>

      <Sheet open={pick} onClose={() => setPick(false)} title={t('Цель апгрейда')}>
        <div className="col g12">
          {tg?.targets?.length ? (
            <>
              <CarFilterBar list={tg.targets} f={tf} onChange={setTf} compact />
              <div className="grid3 up3-grid">
                {applyCarFilter(tg.targets, tf).map((c: any) => (
                  <button key={c.id} className={`up3-car press r-${c.rarity}${target?.id === c.id ? ' on' : ''}`} onClick={() => { fx.tap(); setTarget(c); setRes(null); setPick(false); }}>
                    <span className="up3-ch">{pct(c.chance_ppm)}</span>
                    <CarArt car={c} height={44} />
                    <span className="xs sb ell" style={{ maxWidth: '100%' }}>{c.name}</span>
                    <span className="xs muted">{short(c.price)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : <Empty icon={Target} title={t('Нет подходящих машин')} />}
        </div>
      </Sheet>

      <Sheet open={histOpen} onClose={() => setHistOpen(false)} title={t('Последние апгрейды')}>
        <div className="card list">
          {hist.map((h) => (
            <div key={h.id} className="li">
              <span className={`up2-dot ${h.won ? 'won' : 'lost'}`} />
              <span className="grow" style={{ minWidth: 0 }}><span className="sb ell" style={{ display: 'block' }}>{h.name}</span><span className="xs muted">{money(h.in_value)} → {money(h.target_value)} · {pct(h.chance_ppm)}</span></span>
              <b className={`sm ${h.won ? 'c-green' : 'c-red'}`}>{h.won ? t('Выигрыш') : t('Мимо')}</b>
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}
