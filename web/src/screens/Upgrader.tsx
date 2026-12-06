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
import { fx, select } from '../sound';
import { t } from '../i18n';
import { fpsGate } from '../fps';

const pct = (ppm: number) => (ppm / 10_000).toFixed(ppm >= 100_000 ? 1 : 2).replace('.', ',') + '%';
const MULTS = [1.5, 2, 3, 5, 10];
const CASH = [0, 0.25, 0.5, 1];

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
  const [slide, setSlide] = useState<number | null>(null); // значение ползунка, пока его тянут
  const [f, setF] = useState<CarF>(F0);
  const [tf, setTf] = useState<CarF>({ ...F0, sort: 'cheap' });
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [hist, setHist] = useState<any[]>([]);

  const load = useCallback(() => call('app_garage', { action: 'list' }).then(setG, (e) => toast(errorText(e))), []);
  const loadHist = useCallback(() => call('app_garage', { action: 'up_history' }).then((r: any) => setHist(r.history), () => {}), []);
  useEffect(() => { load(); loadHist(); }, [load, loadHist]);

  const cars = useMemo(() => (g?.cars ?? []).filter((c: any) => !c.listed && !c.locked), [g]);
  const carsValue = cars.filter((c: any) => sel.includes(c.user_car_id)).reduce((s: number, c: any) => s + c.price, 0);
  const cash = Math.min(me.balance, Math.round((carsValue * cashK) / 100) * 100);

  // цели и шансы — с сервера, при каждом изменении ставки
  useEffect(() => {
    if (!sel.length) { setTg(null); setTarget(null); return; }
    let live = true;
    const h = setTimeout(() => call('app_garage', { action: 'up_targets', items: sel, cash }).then((r: any) => {
      if (!live) return;
      setTg(r);
      // выбранная цель остаётся; если она стала дешевле ставки (добавили доплату) — ближайшая по шансу
      setTarget((cur: any) => !cur ? null : r.targets.find((c: any) => c.id === cur.id)
        ?? (r.targets.length ? r.targets.reduce((a: any, c: any) => (Math.abs(c.chance_ppm - cur.chance_ppm) < Math.abs(a.chance_ppm - cur.chance_ppm) ? c : a)) : null));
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

  // Вращение: колесо разгоняется и плавно тормозит (последние обороты — медленно, для напряжения),
  // стрелка щёлкает на каждой засечке — звук и лёгкая вибрация. Итог показывается, когда колесо встало.
  const wheel = useRef<SVGSVGElement>(null);
  const arrow = useRef<HTMLElement>(null);
  const spin = async () => {
    if (!target || spinning) return;
    setSpinning(true); setRes(null);
    fx.engine();
    // разгон сразу по нажатию: колесо крутится с постоянной скоростью, пока сервер бросает число
    const V = 0.75; // градусов в миллисекунду
    let a = angle, last = performance.now(), lastTick = Math.floor(a / 9), lastSound = 0, stop: null | { a0: number; a1: number; t0: number; T: number } = null, r: any = null;
    const P = 3.2; // торможение: 1 − (1 − k)^P, начальная скорость совпадает с V — без рывка
    const ease = (x: number) => 1 - Math.pow(1 - x, P);
    const tickAt = (now: number, slow: boolean) => {
      const tk = Math.floor(a / 9);
      if (tk === lastTick) return;
      lastTick = tk;
      if (arrow.current) { arrow.current.classList.remove('kick'); void arrow.current.offsetWidth; arrow.current.classList.add('kick'); }
      if (now - lastSound > 45) { lastSound = now; fx.tick(); if (slow) select(); }
    };
    const due = fpsGate();
    const frame = (now: number) => {
      if (!due(now)) { requestAnimationFrame(frame); return; }
      if (!stop) a += V * (now - last);
      else {
        const k = Math.min(1, (now - stop.t0) / stop.T);
        a = stop.a0 + (stop.a1 - stop.a0) * ease(k);
        if (k >= 1) {
          if (wheel.current) wheel.current.style.transform = `rotate(${stop.a1}deg)`;
          setAngle(stop.a1); setSpinning(false);
          if (!r) return; // ошибка сервера — колесо просто остановилось, ставка не списана
          setRes(r);
          if (r.won) { haptic('success'); fx.reveal(r.car.rarity); } else { haptic('error'); fx.error(); }
          setSel([]); setTarget(null); setCashK(0); load(); loadHist(); reload();
          return;
        }
      }
      last = now;
      if (wheel.current) wheel.current.style.transform = `rotate(${a}deg)`;
      tickAt(now, !!stop && (now - stop.t0) / stop.T > 0.5);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    try { r = await call('app_garage', { action: 'up_spin', items: sel, target: target.id, cash, clientId: clientId() }); }
    catch (e) {
      // ошибка — колесо мягко останавливается на месте, ставка не списана
      haptic('error'); toast(errorText(e));
      r = null;
      stop = { a0: a, a1: a + 120, t0: performance.now(), T: (P * 120) / V };
      return;
    }
    // остановка: не меньше 4 оборотов от текущего положения, выпавшее число — под стрелкой (сверху)
    const want = -(r.roll / 1_000_000) * 360;
    let a1 = Math.ceil((a + 360 * 4 - want) / 360) * 360 + want;
    if (a1 - a < 360 * 4) a1 += 360;
    stop = { a0: a, a1, t0: performance.now(), T: (P * (a1 - a)) / V };
  };

  if (!g) return <><AppBar title={t('Апгрейдер')} back={pop} /><div className="page" /></>;
  // после броска сектор остаётся на колесе — видно, где встала стрелка
  const chance = target?.chance_ppm ?? res?.chance_ppm ?? 0;
  const R = 100, C = 2 * Math.PI * R;
  const lo = tg?.targets?.length ? Math.min(...tg.targets.map((c: any) => c.chance_ppm)) : 0;
  const hi = tg?.targets?.length ? Math.max(...tg.targets.map((c: any) => c.chance_ppm)) : 0;
  const selCars = cars.filter((c: any) => sel.includes(c.user_car_id));
  return (
    <>
      <AppBar title={t('Апгрейдер')} back={pop} help={<>
        <p>{t('Поставьте от 1 до {n} своих машин и выберите машину дороже. Колесо крутится — если стрелка остановится на зелёном, машина ваша.', { n: max })}</p>
        <p>{t('Шанс = стоимость ставки / цена цели − {e}% комиссии, но не больше {m}.', { e: (tg?.edge_bps ?? 1000) / 100, m: pct(tg?.max_ppm ?? 750_000) })}</p>
        <p>{t('Доплата деньгами добавляется к ставке и поднимает шанс. Проиграете — машины и доплата сгорят.')}</p>
        <p>{t('Тюнинг поставленных машин теряется.')}</p>
      </>} />
      {/* один экран без прокрутки: колесо сверху, ставка и цель — внизу, рядом с кнопкой */}
      <div className={`up3${spinning ? ' spinning' : ''}${res ? (res.won ? ' won' : ' lost') : ''}`}>
        <div className="up3-wheel">
          <div className="up4-wheel">
            {res?.won && <><div className="up4-rays" /><div className="up4-sparks">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--a' as any]: `${i * (360 / 14)}deg`, ['--d' as any]: `${(i % 4) * 0.06}s` }} />)}</div></>}
            <i ref={arrow} className="up2-arrow" />
            <svg ref={wheel} viewBox="0 0 240 240" style={{ transform: `rotate(${angle}deg)` }}>
              <defs>
                <linearGradient id="upwin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5df0a0" /><stop offset="1" stopColor="#1fae62" /></linearGradient>
              </defs>
              <circle cx="120" cy="120" r={R} className="up2-track" />
              {chance > 0 && <circle cx="120" cy="120" r={R} className="up2-win" stroke="url(#upwin)" strokeDasharray={`${(C * chance) / 1_000_000} ${C}`} transform="rotate(-90 120 120)" />}
              {Array.from({ length: 40 }, (_, i) => <line key={i} x1="120" y1="6" x2="120" y2={i % 5 ? 12 : 16} transform={`rotate(${i * 9} 120 120)`} className="up2-tick" />)}
            </svg>
            <div className="up2-center">
              {res ? (res.won
                ? <div className="up4-win"><div className="up4-car"><CarArt car={res.car} height={54} /></div><div className="up4-title">{t('АПГРЕЙД!')}</div><div className="xs muted">{money(res.car.price)}</div></div>
                : <div className="up4-lose"><div className="up4-title c-red">{t('МИМО')}</div><div className="xs muted">{t('шанс был {p}', { p: pct(res.chance_ppm) })}</div></div>)
                : target ? <><div className="up2-pct">{pct(chance)}</div><div className="xs muted">×{(target.price / (tg?.value || 1)).toFixed(2).replace('.', ',')}</div></>
                : <div className="sm muted center" style={{ maxWidth: 100 }}>{sel.length ? t('Выберите цель') : t('Поставьте машины')}</div>}
            </div>
          </div>
          {hist.length > 0 && <button className="up3-hist" onClick={() => setHistOpen(true)}>{hist.slice(0, 5).map((h) => <i key={h.id} className={`up2-dot ${h.won ? 'won' : 'lost'}`} />)}</button>}
        </div>

        <div className="up3-ctl">
          <div className="up4-pair">
            <button className="up4-tile press" disabled={spinning} onClick={() => cars.length ? setMine(true) : setTab('auction')}>
              <div className="up4-img">{selCars.length ? selCars.slice(0, 2).map((c: any) => <CarArt key={c.user_car_id} car={c} height={34} />) : <CarFront size={22} className="faint" />}</div>
              <div className="up4-txt"><span className="xs muted">{t('Ставите')}</span><b className="sm num ell">{sel.length ? money(tg?.value ?? carsValue) : t('Выбрать')}</b><span className="xs faint ell">{sel.length ? t('машин: {n}', { n: sel.length }) + (cash ? ` + ${short(cash)}` : '') : t('из гаража')}</span></div>
            </button>
            <ArrowRight size={16} className="faint" style={{ flex: 'none' }} />
            <button className="up4-tile press" disabled={!sel.length || spinning} onClick={() => setPick(true)}>
              <div className="up4-img">{target ? <CarArt car={target} height={34} /> : <Target size={22} className="faint" />}</div>
              <div className="up4-txt"><span className="xs muted">{t('Получите')}</span><b className="sm num ell">{target ? money(target.price) : t('Выбрать')}</b><span className="xs faint ell">{target ? target.name : t('машина дороже')}</span></div>
            </button>
          </div>
          <input type="range" className="up2-range" min={lo} max={hi || 1} step={1} value={slide ?? (target?.chance_ppm ?? lo)} disabled={spinning || !tg?.targets?.length || tg.targets.length < 2}
            onChange={(e) => { const v = Number(e.target.value); setSlide(v); byChance(v); }} onPointerUp={() => setSlide(null)} onTouchEnd={() => setSlide(null)} onBlur={() => setSlide(null)} />
          <div className="up3-chips">
            {MULTS.map((m) => <button key={m} className="chip" disabled={spinning || !tg?.targets?.length} onClick={() => byMult(m)}>×{String(m).replace('.', ',')}</button>)}
          </div>
          <div className="up3-chips">
            {CASH.map((k) => <button key={k} className={`chip${cashK === k ? ' on' : ''}`} disabled={spinning || !sel.length || (k > 0 && me.balance < 100)} onClick={() => { fx.tap(); setCashK(k); setRes(null); }}>
              {k ? (carsValue ? `+${short(Math.min(me.balance, Math.round((carsValue * k) / 100) * 100))}` : `+${Math.round(k * 100)}%`) : t('Без доплаты')}</button>)}
          </div>
          <button className="btn go xl w up4-go" disabled={!target || spinning} onClick={spin}>
            <Sparkles size={18} /> {spinning ? t('Крутим…') : target ? t('Апгрейд · {p}', { p: pct(chance) }) : sel.length ? t('Выберите цель') : t('Выберите машины')}
          </button>
        </div>
      </div>

      <Sheet open={mine} onClose={() => setMine(false)} title={t('Ваши машины · {a} из {b}', { a: sel.length, b: max })}>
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
