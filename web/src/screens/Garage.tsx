import { Unboxing } from '../Unboxing';
import { useCallback, useEffect, useState } from 'react';
import { CarFront, Handshake, Zap, Landmark, Check, X, Store, Sparkles, Lock, LockOpen } from 'lucide-react';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money, who, carNo, RARITY } from '../format';
import { CarArt, CarCard, ContainerArt, RarityTag, Sheet, Stat, ExclMark, ExclTag } from '../components';
import { AppBar, Sect, Li, Empty, FriendPicker, Kv, useConfirm, HIGH_RARITY } from '../ui';
import { useApp } from '../App';
import { CarFilterBar, applyCarFilter, F0, type CarF } from '../carfilter';
import { t } from '../i18n';
import { Tuning } from './Tuning';

async function act(name: string, input: any, ok?: (r: any) => string) {
  try { const r = await call(name, { clientId: clientId(), ...input }); haptic('success'); if (ok) toast(ok(r)); return r; }
  catch (e) { haptic('error'); toast(errorText(e)); return null; }
}

export function Garage({ root = false }: { root?: boolean }) {
  const { me, reload, setTab, push, pop } = useApp();
  const [g, setG] = useState<any>(null);
  const [f, setF] = useState<CarF>(F0);
  const [opened, setOpened] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [grow, setGrow] = useState(false);
  const load = useCallback(() => call('app_garage', { action: 'list' }).then(setG, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  const run = async (name: string, input: any, ok?: (r: any) => string) => {
    if (busy) return null;
    setBusy(true); const r = await act(name, input, ok); setBusy(false); load(); reload(); return r;
  };
  if (!g) return <><AppBar title={t('Гараж')} back={root ? undefined : pop} /><div className="page" /></>;
  const shown = applyCarFilter(g.cars, f);
  const fill = g.owned / g.capacity;
  return (
    <>
      <AppBar title={t('Гараж')} back={root ? undefined : pop} help={<>
        <p>{t('В гараже стоят машины, которые вы выиграли, купили или получили наградой.')}</p>
        <p>{t('Когда все места заняты, новые машины сразу продаются по быстрой цене — расширьте гараж заранее.')}</p>
        <p>{t('Рынок — машины других игроков. Апгрейдер — обмен своих машин на более дорогую с шансом.')}</p>
      </>} />
      <div className="page">
        <div className="card">
          <div className="gsum">
            <div className="grow">
              <div className="h3">{t('{a} из {b} мест', { a: g.owned, b: g.capacity })}</div>
              <div className="sm muted">{t('Машин на {m}', { m: money(g.value) })}</div>
            </div>
            {g.next_tier && <button className="btn s" disabled={busy} onClick={() => setGrow(true)}>{t('Расширить')}</button>}
          </div>
          <div className={`bar${fill >= 0.8 ? ' warn' : ''}`}><i style={{ width: `${Math.min(100, fill * 100)}%` }} /></div>
        </div>
        <div className="grid2">
          <button className="btn" onClick={() => push({ name: 'market' })}><Store size={17} /> {t('Рынок')}</button>
          <button className="btn" disabled={!g.cars.length} onClick={() => push({ name: 'upgrader' })}><Sparkles size={17} /> {t('Апгрейдер')}</button>
        </div>

        {g.offers.length > 0 && (
          <>
            <Sect>{t('Предложения')}</Sect>
            <div className="card list">
              {g.offers.map((o: any) => (
                <Li key={o.id} icon={Handshake} tone="gold" title={o.car_name}
                  sub={o.buyer_id === g.me ? t('{w} продаёт за {m}', { w: who({ username: o.seller_username, first_name: o.seller_name }), m: money(o.price) }) : t('Вы предложили за {m}', { m: money(o.price) })}
                  right={o.buyer_id === g.me ? (
                    <div className="row g6">
                      <button className="btn ok s" onClick={() => run('app_garage', { action: 'answer', id: o.id, accept: true }, () => t('Машина ваша'))}><Check size={16} /></button>
                      <button className="btn bad s" onClick={() => run('app_garage', { action: 'answer', id: o.id, accept: false }, () => t('Отклонено'))}><X size={16} /></button>
                    </div>
                  ) : <button className="btn s" onClick={() => run('app_garage', { action: 'answer', id: o.id, accept: false }, () => t('Отменено'))}>{t('Отменить')}</button>} />
              ))}
            </div>
          </>
        )}

        {g.containers.length > 0 && (
          <>
            <Sect>{t('Контейнеры')}</Sect>
            <div className="card list">
              {g.containers.map((c: any) => (
                <Li key={c.id} lead={<ContainerArt c={c} size={30} />} title={t(c.name)} sub={t('{n} шт. · откроется без аукциона', { n: c.qty })}
                  right={<button className="btn go s" disabled={busy} onClick={async () => { const r = await run('app_garage', { action: 'open', id: c.id }); if (r) setOpened({ ...r, container: c }); }}>{t('Открыть')}</button>} />
              ))}
            </div>
          </>
        )}

        {g.cars.length > 0 && <><Sect>{t('Машины · {n}', { n: shown.length })}</Sect><CarFilterBar compact list={g.cars} f={f} onChange={setF} extraSorts={[['new', 'Новые'], ['tune', 'Тюнинг']]} /></>}
        {shown.length ? <div className="grid2">{shown.map((c: any) => <CarCard key={c.user_car_id} car={c} onClick={() => push({ name: 'car', id: c.user_car_id })} />)}</div>
          : g.cars.length ? <Empty icon={CarFront} title={t('Таких машин нет')} />
          : <Empty icon={CarFront} title={t('Гараж пуст')} text={t('Выиграйте контейнер на аукционе — внутри будет машина.')} action={t('К аукциону')} onAction={() => setTab('auction')} />}
      </div>

      <Sheet open={grow} onClose={() => setGrow(false)} title={t('Расширить гараж')}>
        {g.next_tier && (
          <>
            <div className="sm muted">{t('Сейчас {a} мест, станет {b}.', { a: g.capacity, b: g.next_tier.total })}</div>
            <button className="btn go xl w" disabled={busy || g.next_tier.price > me.balance} onClick={async () => { setGrow(false); await run('app_garage', { action: 'upgrade' }, () => t('Гараж расширен')); }}>{t('Расширить за {m}', { m: money(g.next_tier.price) })}</button>
          </>
        )}
      </Sheet>

      {opened && (
        <Unboxing container={opened.container} car={opened.car} onClose={() => setOpened(null)}>
          <div className="h3">{t('Стоимость {m}', { m: money(opened.car.price) })}</div>
          {opened.auto_sold != null && <div className="sm muted">{t('Гараж полон — продана за {m}', { m: money(opened.auto_sold) })}</div>}
          <button className="btn go xl w" onClick={() => setOpened(null)}>{t('Отлично')}</button>
        </Unboxing>
      )}
    </>
  );
}

export function CarPage({ id }: { id: number }) {
  const { me, pop, reload } = useApp();
  const [car, setCar] = useState<any>(null);
  const [mode, setMode] = useState<null | 'player' | 'market'>(null);
  const [to, setTo] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { call('app_garage', { action: 'car', id }).then((c) => { setCar(c); setPrice(String(c.price)); }, (e) => { toast(errorText(e)); pop(); }); }, [id, pop]);
  const run = async (name: string, input: any, ok: (r: any) => string) => {
    setBusy(true); const r = await act(name, input, ok); setBusy(false);
    if (r) { reload(); pop(); }
  };
  const confirm = useConfirm();
  // замок: пока включён — продать, выставить, предложить игроку и вложить в апгрейдер нельзя (проверяет сервер)
  const lock = async () => {
    if (busy) return; setBusy(true);
    try { const r = await call('app_garage', { action: 'lock', id: car.user_car_id, locked: !car.locked }); setCar({ ...car, locked: r.locked }); haptic('success'); toast(r.locked ? t('Машина закреплена — продать нельзя') : t('Замок снят')); reload(); }
    catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const blocked = () => { haptic('error'); toast(t('Машина закреплена замком — сначала снимите замок')); };
  if (!car) return <><AppBar title={t('Машина')} back={pop} /><div className="page" /></>;
  const net = Math.floor((Number(price) || 0) * (1 - me.fees.player / 10000));
  // эпические машины и выше — только после подтверждения
  const sure = async (what: string, sum: number) => !HIGH_RARITY.includes(car.rarity) || confirm.ask({
    title: t('Точно {w}?', { w: what }), ok: t('Да, {w}', { w: what }),
    text: t('{c} — {r} машина. {w} за {m}.', { c: car.name, r: (RARITY[car.rarity]?.name ?? '').toLowerCase(), w: what.charAt(0).toUpperCase() + what.slice(1), m: money(sum) }),
  });
  return (
    <>
      <AppBar title={car.name} back={pop} />
      <div className={`page r-${car.rarity}`}>
        <div className="card pad0">
          <div className="hero-img"><CarArt car={car} height={180} studio />
            {car.sale && <button className={`car-lock press${car.locked ? ' on' : ''}`} disabled={busy} onClick={lock} aria-label={t('Замок')}>{car.locked ? <Lock size={20} /> : <LockOpen size={20} />}</button>}
          </div>
          <div className="col g8" style={{ padding: 14 }}>
            <div className="row between"><span className="row g4"><RarityTag r={car.rarity} />{!!car.exclusive && <ExclMark />}</span><span className="sm muted">{carNo(car)}{car.country ? ` · ${t(car.country)}` : ''}</span></div>
            <div className="h2">{car.name}</div>
            {!!car.exclusive && <ExclTag car={car} />}
            <Kv k={t('Стоимость по каталогу')} v={money(car.price)} />
          </div>
        </div>
        <Sect>{t('Характеристики')}</Sect>
        <div className="card">
          <Stat label={t('Скорость, км/ч')} value={car.max_speed} max={420} />
          <Stat label={t('Мощность, л.с.')} value={car.power} max={1200} />
          <Stat label={t('Управляемость')} value={car.handling} />
          <Stat label={t('Надёжность')} value={car.reliability} />
          <Kv k={t('Разгон 0–100 км/ч')} v={t('{n} с', { n: (car.accel_x100 / 100).toFixed(1).replace('.', ',') })} />
          {car.tune_level > 0 && <div className="xs c-gold">{t('С тюнингом · заводские: {p} л.с., {s} км/ч, {a} с', { p: car.base.power, s: car.base.max_speed, a: (car.base.accel_x100 / 100).toFixed(1).replace('.', ',') })}</div>}
        </div>
        {car.sale && <Tuning userCarId={car.user_car_id} onChange={() => call('app_garage', { action: 'car', id }).then(setCar, () => {})} />}
        {car.sale && (
          <>
            <Sect>{t('Продать')}{car.locked ? <span className="xs muted"> · <Lock size={11} /> {t('закреплена')}</span> : null}</Sect>
            <div className={`card list${car.locked ? ' is-locked' : ''}`}>
              <Li icon={car.sale.quick ? Zap : Landmark} tone={car.sale.quick ? '' : 'blue'}
                title={`${car.sale.quick ? t('Быстрая продажа') : t('Государству')} · ${money(car.sale.amount)}`}
                sub={t('Сразу, комиссия {n}%', { n: car.sale.rate / 100 }) + (car.sale.quick ? t(' · первые {n} после получения', { n: (car.sale.window ?? 900) >= 3600 ? t('{h} ч', { h: car.sale.window / 3600 }) : t('{m} мин', { m: Math.round((car.sale.window ?? 900) / 60) }) }) : '')}
                onClick={async () => { if (car.locked) return blocked(); if (busy || !(await sure(t('продать'), car.sale.amount))) return; run('app_garage', { action: 'sell', id: car.user_car_id }, (r) => t('Продано за {m}', { m: money(r.sold.amount) })); }} />
              {['epic', 'mythic', 'mystic'].includes(car.rarity) && <Li icon={Store} tone="green" title={t('Выставить на рынок')} sub={t('Свою цену увидят все игроки')} onClick={() => (car.locked ? blocked() : setMode('market'))} />}
              <Li icon={Handshake} tone="gold" title={t('Продать игроку')} sub={t('Предложение придёт ему в бот')} onClick={() => (car.locked ? blocked() : setMode('player'))} />
            </div>
          </>
        )}
      </div>

      <Sheet open={!!mode} onClose={() => setMode(null)} title={mode === 'market' ? t('Выставить на рынок') : t('Продать игроку')}>
        {mode === 'player' && (
          <>
            <FriendPicker value={to} onPick={setTo} />
            <input className="inp" placeholder={t('@username или ID')} value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <input className="inp big" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        <div className="chips">{[0.8, 1, 1.2, 1.5].map((k) => <button key={k} className="chip" onClick={() => setPrice(String(Math.round(car.price * k)))}>{k === 1 ? t('по каталогу') : `${k > 1 ? '+' : '−'}${Math.round(Math.abs(k - 1) * 100)}%`}</button>)}</div>
        <div className="sm muted">{t('Комиссия {n}% — получите {m}', { n: me.fees.player / 100, m: money(net) })}{mode === 'player' ? t(' · предложение действует 15 минут') : ''}</div>
        {mode === 'market'
          ? <button className="btn go xl w" disabled={busy || !price} onClick={async () => { if (!(await sure(t('выставить на рынок'), Number(price) || 0))) return; run('app_market', { action: 'sell', userCarId: car.user_car_id, price: Number(price) }, () => t('Машина выставлена на рынок')); }}>{t('Выставить за {m}', { m: money(Number(price) || 0) })}</button>
          : <button className="btn go xl w" disabled={busy || !to || !price} onClick={async () => { if (!(await sure(t('продать игроку'), Number(price) || 0))) return; run('app_garage', { action: 'offer', id: car.user_car_id, to, price: Number(price) }, () => t('Предложение отправлено')); }}>{t('Предложить за {m}', { m: money(Number(price) || 0) })}</button>}
      </Sheet>
      {confirm.el}
    </>
  );
}
