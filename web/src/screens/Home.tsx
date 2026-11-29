import { useEffect, useState } from 'react';
import { Gift, Store, Trophy, Clock, Sparkles, ShoppingBag, ChevronRight } from 'lucide-react';
import { Avatar } from '../components';
import * as D from '../drive.js';
import { WICON } from '../Drive';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money, left } from '../format';
import { t } from '../i18n';
import { ContainerArt } from '../components';
import { AppBar, Sect, Nick, Ic } from '../ui';
import { useApp } from '../App';

// Главная: кто я (уровень, баланс, гараж), бонус, живой аукцион, события сейчас, быстрые действия, лидеры.
export function Home() {
  const { me, reload, setTab, push } = useApp();
  const [room, setRoom] = useState<any>(undefined);
  const [bp, setBp] = useState<any>(null);
  const [top, setTop] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    call('app_room', { action: 'state' }).then((r) => setRoom(r.room), () => setRoom(null));
    call('app_bp', {}).then(setBp, () => {});
    call('app_shop', { action: 'top', kind: 'balance' }).then((x) => setTop(x.list.slice(0, 3)), () => setTop([]));
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);

  const bonus = async () => {
    if (busy || !me.bonus.available) return;
    setBusy(true);
    try { const r = await call('app_me', { action: 'bonus', clientId: clientId() }); haptic('success'); toast(t('Бонус +{m}', { m: money(r.result.amount) })); await reload(); }
    catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const b = me.bonus;
  const wait = Math.max(0, b.next_at - (b.now + (Date.now() / 1000 - (me._loaded ?? Date.now() / 1000))));
  const a = room?.auction;

  return (
    <>
      <AppBar title="Car Auction" />
      <div className="page">
        <button className="card me-card press" onClick={() => push({ name: 'progress' })}>
          <div className="row g10">
            <Avatar u={me.user} size={46} />
            <div className="grow col g4" style={{ minWidth: 0, textAlign: 'left' }}>
              <div className="row between"><b className="ell">{me.user.first_name || me.user.username || t('игрок')}</b><span className="lvl-badge">{t('Ур. {n}', { n: me.level?.level ?? 1 })}</span></div>
              <div className="xp-bar"><i style={{ width: `${Math.min(100, ((me.level?.into ?? 0) / Math.max(1, me.level?.need ?? 1)) * 100)}%` }} /></div>
              <span className="xs muted">{t('{a} / {b} опыта до уровня {n}', { a: me.level?.into ?? 0, b: me.level?.need ?? 120, n: (me.level?.level ?? 1) + 1 })}</span>
            </div>
            <ChevronRight size={18} className="muted" />
          </div>
          <div className="me-stats">
            <div><span className="xs muted">{t('Баланс')}</span><b>{money(me.balance)}</b></div>
            <div><span className="xs muted">{t('Машин')}</span><b>{me.garage.owned} / {me.garage.capacity}</b></div>
            <div><span className="xs muted">{t('Гараж стоит')}</span><b>{money(me.garage.value)}</b></div>
          </div>
        </button>
        <button className={`card press${b.available ? ' accent' : ''}`} onClick={bonus} disabled={busy || !b.available} style={{ padding: 12 }}>
          <div className="row">
            <Ic icon={b.available ? Gift : Clock} tone={b.available ? '' : 'gray'} />
            <div className="grow">
              <div className="h3">{t('Бонус {m}', { m: money(b.amount) })}</div>
              <div className="sm muted">{b.rich ? t('Доступен при балансе меньше {m}', { m: money(b.cap) }) : b.available ? t('В 00:00 и 12:00 по Москве · +100 опыта') : t('Через {t}', { t: left(wait) })}</div>
            </div>
            {b.available && <span className="btn go s">{t('Забрать')}</span>}
          </div>
        </button>

        <button className={`card pad0 press${a?.status === 'active' ? ' accent' : ''}`} onClick={() => setTab('auction')}>
          <div className="hero-img short">
            <ContainerArt c={a?.container ?? { id: 3, country: 'США' }} size={130} studio />
            <span className="tag">{a?.status === 'active' ? <><span className="live-dot" /> {t('Идут торги')}</> : t('Аукцион')}</span>
          </div>
          <div className="row" style={{ padding: '10px 14px' }}>
            <div className="grow">
              <div className="h3 ell">{a?.status === 'active' ? a.container.name : t('Аукцион контейнеров')}</div>
              <div className="sm muted">{a?.status === 'active' ? t('Ставка {m} · игроков: {n}', { m: money(a.current), n: room.count }) : t('Последняя ставка забирает машину')}</div>
            </div>
            <span className="btn go s">{t('Играть')}</span>
          </div>
        </button>

        <Sect>{t('Сейчас в игре')}</Sect>
        <div className="card list">
          {(() => { const slot = Math.floor(Date.now() / 1000 / D.SLOT_S), f = D.forecast('circuit', slot), lay = D.LAYOUTS.circuit.find((l: any) => l.id === f.layout);
            return <div className="li press" onClick={() => setTab('race')}><span className="ev-ic">{WICON[f.weather]}</span><span className="grow"><b className="sm">{t('Гонки: {l}', { l: t(lay?.name ?? '') })} · {t(D.WEATHER[f.weather].name)}</b><br /><span className="xs muted">{t('Условия сменятся через {n} мин', { n: Math.max(1, Math.ceil((f.until - Date.now() / 1000) / 60)) })}</span></span><ChevronRight size={16} className="muted" /></div>; })()}
          {bp?.season && <div className="li press" onClick={() => push({ name: 'bp' })}><span className="ev-ic">🏆</span><span className="grow"><b className="sm">Battle Pass · {t('уровень {a} из {b}', { a: bp.level, b: bp.levels.length })}</b><br /><span className="xs muted">{t('Сезон идёт — забирай награды')}</span></span><ChevronRight size={16} className="muted" /></div>}
          {!b.available && !b.rich && <div className="li"><span className="ev-ic">🎁</span><span className="grow"><b className="sm">{t('Следующий бонус')}</b><br /><span className="xs muted">{t('Через {t}', { t: left(wait) })}</span></span></div>}
        </div>

        <div className="quick4">
          <button className="press" onClick={() => push({ name: 'market' })}><Ic icon={Store} tone="green" size={40} /><span>{t('Рынок')}</span></button>
          <button className="press" onClick={() => push({ name: 'upgrader' })}><Ic icon={Sparkles} tone="gold" size={40} /><span>{t('Апгрейдер')}</span></button>
          <button className="press" onClick={() => push({ name: 'bp' })}><Ic icon={Trophy} tone="gold" size={40} /><span>Battle Pass</span></button>
          <button className="press" onClick={() => push({ name: 'shop' })}><Ic icon={ShoppingBag} tone="blue" size={40} /><span>{t('Магазин')}</span></button>
        </div>

        <Sect action={t('Все')} onAction={() => push({ name: 'leaders' })}>{t('Лидеры')}</Sect>
        <div className="card list">
          {top?.map((u, i) => (
            <div key={u.id} className="li"><span className="b" style={{ width: 22 }}>{['🥇', '🥈', '🥉'][i]}</span><span className="grow"><Nick u={u} /></span><b className="num">{money(u.value)}</b></div>
          ))}
        </div>
      </div>
    </>
  );
}
