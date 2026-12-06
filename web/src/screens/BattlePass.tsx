import { Unboxing } from '../Unboxing';
import { useCallback, useEffect, useState } from 'react';
import { Trophy, Lock, Check, Crown } from 'lucide-react';
import { call, errorText, haptic, toast } from '../tg';
import { money, RARITY } from '../format';
import { CarArt } from '../components';
import { AppBar, Empty } from '../ui';
import { left } from '../format';
import { useApp } from '../App';
import { t } from '../i18n';
import { useStarsBuy, SeasonCar } from './Shop';

const CAR_R: Record<number, string> = { 1: 'rare', 2: 'epic', 3: 'mythic' };
function rewardText(r: any) {
  if (r.kind === 'money') return money(r.value);
  if (r.kind === 'container') return `${r.container?.emoji ?? '📦'} ${r.container?.name ? t(r.container.name) : t('Контейнер')}`;
  if (r.kind === 'xp') return t('+{n} XP', { n: Number(r.value).toLocaleString('ru-RU') });
  if (r.kind === 'skill') return t('Навык +{n}', { n: r.value });
  if (r.kind === 'car') return t('{r} машина', { r: RARITY[CAR_R[r.value]]?.name });
  if (r.kind === 'model') return `🚗 ${r.car?.name ?? t('Машина')}`;
  return '—';
}

export function BattlePass() {
  const { pop, reload } = useApp();
  const [bp, setBp] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<any>(null);
  const load = useCallback(() => call('app_bp', {}).then(setBp, (e) => toast(errorText(e))), []);
  const stars = useStarsBuy(() => { load(); reload(); });
  useEffect(() => { load(); }, [load]);
  const claim = async (level: number, track: string) => {
    if (busy) return;
    setBusy(true);
    try { const r = await call('app_bp', { action: 'claim', level, track }); setBp(r.bp); haptic('success'); if (r.reward.car) setGot(r.reward.car); else toast(t('Награда получена')); reload(); }
    catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  if (!bp) return <><AppBar title="Battle Pass" back={pop} /><div className="page" /></>;
  if (!bp.season) return <><AppBar title="Battle Pass" back={pop} /><div className="page"><Empty icon={Trophy} title={t('Сезон не идёт')} text={t('Новый сезон скоро начнётся — следите за новостями.')} /></div></>;
  const inLevel = bp.xp % bp.per_level;
  const done = bp.level >= bp.levels.length;
  const claimable = bp.levels.flatMap((l: any) => [
    ...(l.unlocked && !l.free.claimed ? [[l.level, 'free']] : []),
    ...(l.unlocked && bp.premium && !l.premium.claimed ? [[l.level, 'premium']] : []),
  ]) as [number, string][];
  const claimAll = async () => { for (const [lv, tr] of claimable) await claim(lv, tr); };
  return (
    <>
      <AppBar title={bp.name ?? 'Battle Pass'} back={pop} help={<>
        <p>{t('Опыт сезона копится за игру. Каждые {n} опыта — новый уровень и награды.', { n: bp.per_level })}</p>
        <p>{t('За игру можно получить не больше одного уровня в день (новый день — в 21:00 GMT). Лишний опыт за день не засчитывается. Уровни за звёзды лимит не тратят.')}</p>
        {bp.xp_rules.map(([k, v]: any) => <p key={k}>{t(k)} — <b>+{v}</b></p>)}
        <p>{t('Верхняя дорожка — бесплатные награды, нижняя — премиум. Премиум открывает и уже пройденные уровни.')}</p>
      </>} />
      <div className="page">
        <div className="bp2-hero">
          <div className="row g12">
            <div className="bp2-lvl"><span className="xs">{t('уровень')}</span><b>{bp.level}</b></div>
            <div className="grow col g6">
              <div className="row between"><b>{done ? t('Сезон пройден') : t('До уровня {n}', { n: bp.level + 1 })}</b><span className="xs muted">{t('ещё {t}', { t: left(bp.left_s) })}</span></div>
              <div className="xp-bar"><i style={{ width: `${done ? 100 : (inLevel / bp.per_level) * 100}%` }} /></div>
              <span className="xs muted">{done ? t('Все {n} уровней открыты', { n: bp.levels.length }) : `${inLevel} / ${bp.per_level} XP`}</span>
              {!done && bp.today_done && <span className="xs c-gold">{t('Уровень за сегодня получен — следующий через {t}', { t: left(bp.next_day_in) })}</span>}
            </div>
          </div>
          {claimable.length > 0 && <button className="btn go w" disabled={busy} onClick={claimAll}>{t('Забрать награды · {n}', { n: claimable.length })}</button>}
        </div>

        <div className="bp2-track" ref={(el) => { if (el && !el.dataset.s) { el.dataset.s = '1'; const cur = el.querySelector('.bp2-col.cur') as HTMLElement | null; if (cur) el.scrollLeft = cur.offsetLeft - el.clientWidth / 2 + cur.clientWidth / 2; } }}>
          <div className="bp2-rows">
            <span className="bp2-tag">{t('Бесплатно')}</span>
            <span className="bp2-tag prem"><Crown size={12} /> {t('Премиум')}</span>
          </div>
          {bp.levels.map((l: any) => (
            <div key={l.level} className={`bp2-col${l.level === Math.min(bp.levels.length, bp.level + 1) ? ' cur' : ''}${l.unlocked ? ' open' : ''}`}>
              <Reward r={l.free} state={l.free.claimed ? 'got' : l.unlocked ? 'ready' : 'locked'} onClaim={() => claim(l.level, 'free')} />
              <div className="bp2-node"><i /><span>{l.level}</span></div>
              <Reward r={l.premium} prem state={l.premium.claimed ? 'got' : l.unlocked && bp.premium ? 'ready' : 'locked'} onClaim={() => claim(l.level, 'premium')} />
            </div>
          ))}
        </div>

        {!bp.premium && (
          <div className="card col g12">
            <div className="row g8"><Crown size={18} className="c-gold" /><b>{t('Премиум-пропуск')}</b></div>
            {bp.prem_car && <SeasonCar car={bp.prem_car} label={t('Сразу в гараж с премиумом')} />}
            {bp.stars && <button className="btn go xl w" disabled={stars.busy} onClick={() => stars.buy('bp')}>{t('Открыть за ⭐ {n}', { n: bp.stars })}</button>}
          </div>
        )}
        {bp.premium && (bp.deluxe_count ?? 0) < (bp.deluxe_max ?? 1) && bp.deluxe_stars && !done && (
          <div className="card col g12">
            {bp.dx_car && <SeasonCar car={bp.dx_car} label={t('Сразу в гараж с делюксом')} />}
            <button className="btn go w" disabled={stars.busy} onClick={() => stars.buy('bpdx')}>💎 {t('Делюкс: +{n} уровней · ⭐ {s}', { n: bp.deluxe_levels, s: bp.deluxe_stars })}</button>
            <div className="xs muted center">{t('Делюкс можно купить до {m} раз за сезон · куплено {n}', { m: bp.deluxe_max ?? 3, n: bp.deluxe_count ?? 0 })}</div>
          </div>
        )}
        {bp.level_stars && !done && (
          <button className="btn w" disabled={stars.busy} onClick={() => stars.buy('bplvl')}>{t('Открыть следующий уровень · ⭐ {s}', { s: bp.level_stars })}</button>
        )}
      </div>
      {got && (
        <Unboxing car={got} onClose={() => setGot(null)}>
          <div className="sm muted">{t('Награда Battle Pass')}</div>
          <div className="h3">{t('Стоимость {m}', { m: money(got.price) })}</div>
          <button className="btn go xl w" onClick={() => setGot(null)}>{t('В гараж')}</button>
        </Unboxing>
      )}
    </>
  );
}

// клетка награды на дорожке: иконка, название, состояние (забрать / получено / закрыто)
function Reward({ r, prem, state, onClaim }: { r: any; prem?: boolean; state: 'got' | 'ready' | 'locked'; onClaim: () => void }) {
  const icon = r.kind === 'money' ? '💵' : r.kind === 'container' ? (r.container?.emoji ?? '📦') : r.kind === 'xp' || r.kind === 'skill' ? '⚡' : r.kind === 'car' ? '🚗' : null;
  return (
    <button className={`bp2-cell${prem ? ' prem' : ''} ${state}`} onClick={state === 'ready' ? onClaim : undefined}>
      <span className="bp2-ic">{r.kind === 'model' && r.car ? <CarArt car={r.car} height={34} /> : icon}</span>
      <span className={`bp2-name${r.kind === 'car' ? ` r-${CAR_R[r.value]}` : ''}`}>{rewardText(r)}</span>
      <span className="bp2-st">{state === 'got' ? <Check size={13} /> : state === 'ready' ? t('Забрать') : <Lock size={12} />}</span>
    </button>
  );
}
