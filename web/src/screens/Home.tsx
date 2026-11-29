import { useEffect, useState } from 'react';
import { Gift, Store, Trophy, Sparkles, ShoppingBag, ChevronRight, Crown } from 'lucide-react';
import { Avatar, ContainerArt } from '../components';
import * as D from '../drive.js';
import { WICON } from '../Drive';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money, left, short } from '../format';
import { t } from '../i18n';
import { AppBar, Sect, Ic } from '../ui';
import { useApp } from '../App';

// Главная — четыре блока, сверху вниз по важности:
// 1) кто я (уровень и опыт), 2) бонус — только когда его можно забрать,
// 3) аукцион — главное действие игры, 4) что сейчас в гонках и Battle Pass, 5) остальные разделы.
export function Home() {
  const { me, reload, setTab, push } = useApp();
  const [room, setRoom] = useState<any>(undefined);
  const [bp, setBp] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    call('app_room', { action: 'state' }).then((r) => setRoom(r.room), () => setRoom(null));
    call('app_bp', {}).then(setBp, () => {});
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
  const a = room?.auction, live = a?.status === 'active';
  const lv = me.level ?? { level: 1, into: 0, need: 120 };
  const slot = Math.floor(Date.now() / 1000 / D.SLOT_S), f = D.forecast('circuit', slot);
  const lay = (D.LAYOUTS as any).circuit.find((l: any) => l.id === f.layout);

  return (
    <>
      <AppBar title="Car Auction" />
      <div className="page">
        <button className="hello press" onClick={() => push({ name: 'progress' })}>
          <Avatar u={me.user} size={44} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="row between g8"><b className="ell">{me.user.first_name || me.user.username || t('игрок')}</b><span className="xs muted">{t('Уровень {n}', { n: lv.level })}</span></div>
            <div className="xp-bar"><i style={{ width: `${Math.min(100, (lv.into / Math.max(1, lv.need)) * 100)}%` }} /></div>
            <div className="xs faint" style={{ marginTop: 4 }}>{t('{a} машин · гараж {m}', { a: me.garage.owned, m: short(me.garage.value) })}</div>
          </div>
          <ChevronRight size={18} className="faint" />
        </button>

        {b.available && (
          <div className="card" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ic icon={Gift} tone="gold" />
            <div className="grow"><div className="sb">{t('Бонус {m}', { m: money(b.amount) })}</div><div className="xs muted">{t('Можно забрать сейчас')}</div></div>
            <button className="btn go s" disabled={busy} onClick={bonus}>{t('Забрать')}</button>
          </div>
        )}

        <button className="card pad0 press" onClick={() => setTab('auction')}>
          <div className="hero-img short">
            <ContainerArt c={a?.container ?? { id: 3, country: 'США' }} size={130} studio />
            {live && <span className="tag"><span className="live-dot" /> {t('Идут торги')}</span>}
          </div>
          <div className="col g12" style={{ padding: 16 }}>
            <div>
              <div className="h3">{live ? t(a.container.name) : t('Аукцион контейнеров')}</div>
              <div className="sm muted">{live ? t('Ставка {m} · игроков: {n}', { m: money(a.current), n: room.count }) : t('Последняя ставка забирает контейнер с машиной')}</div>
            </div>
            <span className="btn go w">{live ? t('Войти в торги') : t('Играть')}</span>
          </div>
        </button>

        <Sect>{t('Сейчас')}</Sect>
        <div className="card list">
          <button className="li press" onClick={() => setTab('race')}>
            <span className="ev-ic">{WICON[f.weather]}</span>
            <span className="grow"><span className="sb">{t('Гонки')}</span><br /><span className="sm muted">{t(lay?.name ?? '')} · {t(D.WEATHER[f.weather].name).toLowerCase()} · {t('ещё {n} мин', { n: Math.max(1, Math.ceil((f.until - Date.now() / 1000) / 60)) })}</span></span>
            <ChevronRight size={18} className="chev" />
          </button>
          {bp?.season && (
            <button className="li press" onClick={() => push({ name: 'bp' })}>
              <Ic icon={Trophy} tone="gold" size={36} />
              <span className="grow"><span className="sb">Battle Pass</span><br /><span className="sm muted">{t('уровень {a} из {b}', { a: bp.level, b: bp.levels.length })}</span></span>
              <ChevronRight size={18} className="chev" />
            </button>
          )}
          {!b.available && !b.rich && (
            <div className="li">
              <Ic icon={Gift} tone="gray" size={36} />
              <span className="grow"><span className="sb">{t('Бонус {m}', { m: money(b.amount) })}</span><br /><span className="sm muted">{t('через {t}', { t: left(wait) })}</span></span>
            </div>
          )}
        </div>

        <Sect>{t('Разделы')}</Sect>
        <div className="tiles2">
          <button className="tile2 press" onClick={() => push({ name: 'market' })}><Ic icon={Store} tone="green" size={36} /><div><b>{t('Рынок')}</b><br /><span>{t('Машины других игроков')}</span></div></button>
          <button className="tile2 press" onClick={() => push({ name: 'upgrader' })}><Ic icon={Sparkles} tone="gold" size={36} /><div><b>{t('Апгрейдер')}</b><br /><span>{t('Обменяй на машину дороже')}</span></div></button>
          <button className="tile2 press" onClick={() => push({ name: 'leaders' })}><Ic icon={Crown} tone="blue" size={36} /><div><b>{t('Лидеры')}</b><br /><span>{t('Самые богатые игроки')}</span></div></button>
          <button className="tile2 press" onClick={() => push({ name: 'shop' })}><Ic icon={ShoppingBag} size={36} /><div><b>{t('Магазин')}</b><br /><span>{t('Деньги, VIP, оформление')}</span></div></button>
        </div>
      </div>
    </>
  );
}
