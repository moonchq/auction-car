import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Bot, Link2, Users, Check, Target } from 'lucide-react';
import { call, errorText, haptic, toast, tg, share } from '../tg';
import { money } from '../format';
import { AppBar, Ic } from '../ui';
import { useApp } from '../App';
import { t, getLang } from '../i18n';

const ICON: Record<string, any> = { channel: Megaphone, bot: Bot, link: Link2, refs: Users };
const TONE: Record<string, string> = { channel: 'blue', bot: 'green', link: 'gray', refs: 'gold' };

// Задания: подписаться на канал, открыть бота или ссылку, пригласить друзей — награда деньгами, один раз.
export function TasksPage() {
  const { pop, reload } = useApp();
  const [ref, setRef] = useState<any>(null);
  useEffect(() => { call('app_me', { action: 'referrals' }).then(setRef, () => {}); }, []);
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const load = useCallback(() => call('app_player', { action: 'tasks' }).then(setD, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  // обратный отсчёт после открытия ссылки
  useEffect(() => { const i = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  const [openedAt] = useState(() => new Map<number, number>());

  const title = (x: any) => (getLang() === 'en' && x.title_en ? x.title_en : x.title);
  const open = async (x: any) => {
    if (x.kind === 'refs') { if (ref?.link) share(ref.link, t('Залетайте на аукцион машин!')); return; }
    try {
      const r = await call('app_player', { action: 'task_open', id: x.id });
      setD(r); openedAt.set(x.id, Date.now());
    } catch (e) { toast(errorText(e)); return; }
    if (/^https:\/\/t\.me\//i.test(x.url)) tg?.openTelegramLink?.(x.url); else if (tg?.openLink) tg.openLink(x.url); else window.open(x.url, '_blank', 'noopener');
  };
  const claim = async (x: any) => {
    if (busy) return;
    setBusy(x.id);
    try {
      const r = await call('app_player', { action: 'task_claim', id: x.id });
      setD(r); haptic('success'); toast(t('+{m} за задание!', { m: money(r.claimed) })); reload();
    } catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(null);
  };
  const left = (x: any) => {
    if (x.kind !== 'bot' && x.kind !== 'link') return 0;
    if (!x.opened) return x.wait_s;
    const since = openedAt.has(x.id) ? Math.floor((Date.now() - openedAt.get(x.id)!) / 1000) : 0;
    return Math.max(0, x.wait_s - since);
  };
  void tick;
  const todo = d?.items?.filter((x: any) => !x.done) ?? [];
  const done = d?.items?.filter((x: any) => x.done) ?? [];
  return (
    <>
      <AppBar title={t('Задания')} back={pop} help={<>
        <p>{t('Выполняйте задания — получайте деньги. Каждая награда выдаётся один раз.')}</p>
        <p>{t('Подписку на канал бот проверяет сам. Для бота и ссылки — откройте, выполните и через несколько секунд нажмите «Проверить».')}</p>
      </>} />
      <div className="page">
        <div className="card row g12">
          <Ic icon={Target} tone="red" size={46} />
          <div className="grow col"><b>{t('Заработано на заданиях')}</b><span className="h3 num">{money(d?.earned ?? 0)}</span></div>
        </div>
        {d && !todo.length && <div className="card center muted">{t('Сейчас заданий нет — загляните позже.')}</div>}
        {todo.map((x: any) => {
          const I = ICON[x.kind] ?? Link2, w = left(x);
          return (
            <div key={x.id} className="card col g10">
              <div className="row g12">
                <Ic icon={I} tone={TONE[x.kind]} size={40} />
                <div className="grow col" style={{ minWidth: 0 }}>
                  <b className="ell2">{title(x)}</b>
                  <span className="sm c-green b num">+{money(x.reward)}</span>
                  {x.kind === 'refs' && <span className="xs muted">{t('Приглашено {a} из {b}', { a: Math.min(d.refs, x.target), b: x.target })}</span>}
                </div>
              </div>
              {x.kind === 'refs' && <div className="bar"><i style={{ width: `${Math.min(100, (d.refs / x.target) * 100)}%` }} /></div>}
              {x.full ? <div className="xs faint">{t('Награды закончились')}</div> : (
                <div className="row g8">
                  <button className="btn ghost grow" onClick={() => open(x)}>{x.kind === 'refs' ? t('Пригласить') : x.kind === 'channel' ? t('Подписаться') : t('Открыть')}</button>
                  <button className="btn go grow" disabled={busy === x.id || (x.kind !== 'channel' && x.kind !== 'refs' && (!x.opened || w > 0))} onClick={() => claim(x)}>
                    {x.kind !== 'channel' && x.kind !== 'refs' && x.opened && w > 0 ? t('Проверить через {s} с', { s: w }) : t('Проверить')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {done.length > 0 && <>
          <div className="sect"><span className="t">{t('Выполнено')}</span></div>
          <div className="card list">
            {done.map((x: any) => (
              <div key={x.id} className="row g10" style={{ padding: '8px 0' }}>
                <Check size={18} className="c-green" /><span className="grow ell">{title(x)}</span><span className="sm muted num">+{money(x.reward)}</span>
              </div>
            ))}
          </div>
        </>}
      </div>
    </>
  );
}
