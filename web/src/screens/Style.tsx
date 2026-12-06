import { useCallback, useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { call, errorText, haptic, toast } from '../tg';
import { t } from '../i18n';
import { Avatar, Money, ProfileBg, RarityTag } from '../components';
import { AppBar, Seg } from '../ui';
import { useStarsBuy } from './Shop';
import { useApp } from '../App';

// Оформление профиля: фоны карточки и рамки аватара. Нажатие — примерка, покупка — сразу надевает.
export function StylePage() {
  const { pop } = useApp();
  return (
    <>
      <AppBar title={t('Оформление профиля')} back={pop} help={<StyleHelp />} />
      <div className="page"><StyleBody /></div>
    </>
  );
}
export const StyleHelp = () => <>
  <p>{t('Фоны и рамки покупаются за Telegram Stars — навсегда, сразу надеваются и видны всем игрокам.')}</p>
  <p>{t('Нажмите на оформление, чтобы примерить. Купленное можно снимать и надевать сколько угодно.')}</p>
</>;

// содержимое страницы оформления — и отдельной страницей, и вкладкой магазина
export function StyleBody() {
  const { me, reload } = useApp();
  const [d, setD] = useState<any>(null);
  const [kind, setKind] = useState<'bg' | 'frame'>('bg');
  const [pick, setPick] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call('app_player', { action: 'cosmetics' }).then(setD, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  // оформление продаётся только за Telegram Stars: после оплаты бот выдаёт и сразу надевает его
  const stars = useStarsBuy(() => { load(); reload(); setPick(null); });

  const act = async (input: any, ok: string) => {
    if (busy) return;
    setBusy(true);
    try { setD(await call('app_player', input)); haptic('success'); toast(ok); reload(); } catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const bg = pick?.kind === 'bg' ? pick.id : d?.bg;
  const frame = pick?.kind === 'frame' ? pick.id : d?.frame;
  const items = (d?.items ?? []).filter((i: any) => i.kind === kind);

  return (
    <>
        <div className="card phead" style={{ minHeight: 120 }}>
          <ProfileBg id={bg} />
          <div className="row">
            <Avatar u={{ ...me.user, profile_frame: frame }} size={60} />
            <div className="grow col" style={{ gap: 2 }}>
              <div className="h3 ell">{me.user.first_name || me.user.username}</div>
              <div className="xs muted">{pick && !pick.owned ? t('Примерка — так увидят ваш профиль') : t('Так ваш профиль видят другие игроки')}</div>
            </div>
          </div>
          <Money value={me.balance} className="big-money" />
        </div>

        <Seg value={kind} onChange={(k) => { setKind(k); setPick(null); }} options={[['bg', t('Фоны')], ['frame', t('Рамки')]]} />

        <div className="style-grid">
          {items.map((c: any) => (
            <button key={c.id} className={`style-item press r-${c.rarity ?? 'common'}${pick?.id === c.id ? ' on' : ''}`} onClick={() => setPick(c)}>
              {c.equipped && <span className="eq rtag r-epic"><Check size={11} /> {t('надето')}</span>}
              <div className="sw">
                {c.kind === 'bg' ? <ProfileBg id={c.id} /> : <Avatar u={{ ...me.user, profile_frame: c.id }} size={50} />}
              </div>
              <div className="nm ell">{t(c.name)}</div>
              <RarityTag r={c.rarity ?? 'common'} />
              <div className="ft">
                {c.owned ? <span className="xs c-green b">{t('куплено')}</span> : <span className="sm b num">⭐ {c.stars}</span>}
              </div>
            </button>
          ))}
        </div>

        {pick && (
          <div className="card" style={{ position: 'sticky', bottom: 86, zIndex: 5 }}>
            <div className="row between"><span className="row g6"><b>{t(pick.name)}</b><RarityTag r={pick.rarity ?? 'common'} /></span>{!pick.owned && <span className="num b">⭐ {pick.stars}</span>}</div>
            {!pick.owned ? (
              <button className="btn go xl w" disabled={stars.busy || !pick.product} onClick={() => stars.buy(pick.product)}>
                {t('Купить за ⭐ {n}', { n: pick.stars })}
              </button>
            ) : pick.id === (pick.kind === 'bg' ? d?.bg : d?.frame) ? (
              <button className="btn ghost w" disabled={busy} onClick={() => act({ action: 'equip', id: null, kind: pick.kind }, t('Снято')).then(() => setPick(null))}>{t('Снять')}</button>
            ) : (
              <button className="btn go w" disabled={busy} onClick={() => act({ action: 'equip', id: pick.id }, t('Надето')).then(() => setPick(null))}>{t('Надеть')}</button>
            )}
          </div>
        )}
    </>
  );
}
