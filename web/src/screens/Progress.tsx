// Progress.tsx — прогресс игрока: уровень и опыт, достижения (бронза / серебро / золото), коллекция
// машин по контейнерам, статистика, выигранные аукционы. Всё считает сервер (lib/progress.js).
import { useEffect, useState } from 'react';
import { call, errorText, toast } from '../tg';
import { money, ago, RARITY } from '../format';
import { AppBar, Sect, Kv } from '../ui';
import { useApp } from '../App';
import { t } from '../i18n';

const TIER = ['', 'Бронза', 'Серебро', 'Золото'];
export function ProgressPage() {
  const { pop, push } = useApp();
  const [p, setP] = useState<any>(null);
  useEffect(() => { call('app_me', { action: 'progress' }).then(setP, (e) => toast(errorText(e))); }, []);
  if (!p) return <><AppBar title={t('Прогресс')} back={pop} /><div className="page" /></>;
  const done = p.achievements.filter((a: any) => a.tier > 0).length;
  return (
    <>
      <AppBar title={t('Прогресс')} back={pop} />
      <div className="page">
        <div className="card col g8">
          <div className="row between"><span className="h2">{t('Уровень {n}', { n: p.level })}</span><span className="lvl-badge">{p.xp} XP</span></div>
          <div className="xp-bar"><i style={{ width: `${Math.min(100, (p.into / Math.max(1, p.need)) * 100)}%` }} /></div>
          <span className="xs muted">{t('{a} / {b} опыта до уровня {n}', { a: p.into, b: p.need, n: p.level + 1 })}</span>
          <span className="xs faint">{t('Опыт дают ставки, победы, контейнеры, гонки, тюнинг, апгрейды и достижения. Деньгами достижения не награждают — только значками и опытом.')}</span>
        </div>

        <Sect>{t('Достижения · {a} из {b}', { a: done, b: p.achievements.length })}</Sect>
        <div className="ach-grid">
          {p.achievements.map((a: any) => (
            <div key={a.id} className={`ach t${a.tier}`}>
              <span className="ach-ic">{a.icon}</span>
              <b className="sm">{t(a.name)}</b>
              <span className="xs muted">{t(a.desc)}</span>
              <span className="xs b">{a.tier ? t(TIER[a.tier]) : t('Не открыто')}{a.next ? ` · ${a.value} / ${a.next}` : ''}</span>
              {a.next && <div className="xp-bar thin"><i style={{ width: `${Math.min(100, (a.value / a.next) * 100)}%` }} /></div>}
            </div>
          ))}
        </div>

        <Sect>{t('Коллекция · {a} из {b} моделей', { a: p.collection.got, b: p.collection.total })}</Sect>
        <div className="card list">
          {p.collection.by_container.map((c: any) => (
            <div key={c.id} className="li press" onClick={() => push({ name: 'catalog', id: c.id })}>
              <span className="ev-ic">{c.emoji}</span>
              <span className="grow"><b className="sm">{t(c.name)}</b><div className="xp-bar thin"><i style={{ width: `${(c.got / Math.max(1, c.total)) * 100}%` }} /></div></span>
              <span className="xs b">{c.got} / {c.total}</span>
            </div>
          ))}
        </div>

        <Sect>{t('Статистика')}</Sect>
        <div className="card">
          <Kv k={t('Ставок')} v={p.stats.bids} /><Kv k={t('Выиграно контейнеров')} v={p.stats.wins} /><Kv k={t('Открыто контейнеров')} v={p.stats.opens} />
          <Kv k={t('Заездов / побед')} v={`${p.stats.races} / ${p.stats.race_wins}`} /><Kv k={t('Уровней тюнинга')} v={p.stats.tunes} />
          <Kv k={t('Апгрейдов')} v={p.stats.upgrades} /><Kv k={t('Продано машин')} v={p.stats.sales} />
        </div>

        {p.auctions.length > 0 && (
          <>
            <Sect action={t('Все операции')} onAction={() => push({ name: 'history' })}>{t('Выигранные аукционы')}</Sect>
            <div className="card list">
              {p.auctions.map((a: any) => (
                <div key={a.id} className="li"><span className="grow"><b className="sm" style={{ color: RARITY[a.rarity]?.color }}>{a.car ?? t(a.container)}</b><br /><span className="xs muted">{t(a.container ?? '')} · {ago(a.ended_at)}</span></span><b className="num">{money(a.current_bid)}</b></div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
