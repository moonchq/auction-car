import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Home as HomeIcon, Flag, Gavel, CarFront, UserRound } from 'lucide-react';
import { call, tg, haptic } from './tg';
import { Toasts } from './components';
import { Home } from './screens/Home';
import { Auction } from './screens/Auction';
import { Race } from './screens/Race';
import { Market } from './screens/Market';
import { Garage, CarPage } from './screens/Garage';
import { ProgressPage } from './screens/Progress';
import { Upgrader } from './screens/Upgrader';
import { ShopPage, CatalogPage } from './screens/Shop';
import { StylePage } from './screens/Style';
import { Player, LeadersPage, HistoryPage, FriendsPage, TransferPage, PromoPage, SkillPage, FeedbackPage } from './screens/Profile';
import { BattlePass } from './screens/BattlePass';
import { Admin } from './screens/Admin';
import { SettingsPage } from './screens/Settings';
import { t, setLang, getLang } from './i18n';
import { setFx, select } from './sound';

export type Tab = 'home' | 'garage' | 'auction' | 'race' | 'profile';
export type Route =
  | { name: 'player'; id: number } | { name: 'car'; id: number } | { name: 'catalog'; id: number } | { name: 'transfer'; to?: string }
  | { name: 'garage' | 'market' | 'progress' | 'upgrader' | 'skill' | 'bp' | 'shop' | 'friends' | 'promo' | 'leaders' | 'history' | 'admin' | 'settings' | 'feedback' | 'style' };

type Ctx = {
  me: any; reload: () => Promise<void>; tab: Tab; setTab: (t: Tab) => void;
  push: (r: Route) => void; pop: () => void; open: (userId: number) => void; scope: string | null;
};
const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

// нижнее меню: пять равных разделов, аукцион — в центре, под большой палец
const TABS: [Tab, any, string][] = [['home', HomeIcon, 'Главная'], ['garage', CarFront, 'Гараж'], ['auction', Gavel, 'Аукцион'], ['race', Flag, 'Гонки'], ['profile', UserRound, 'Профиль']];
void select;

function start() {
  const sp = String(tg?.initDataUnsafe?.start_param ?? '');
  const hash = location.hash.replace(/^#/, '');
  const car = /^car-(\d+)$/.exec(hash);
  const tab: Tab = /^g\d+$/.test(sp) || sp === 'play' ? 'auction'
    : (['race', 'garage', 'profile', 'auction'] as string[]).includes(hash) ? hash as Tab : car ? 'garage' : hash === 'top' || hash === 'admin' || hash === 'feedback' ? 'profile' : 'home';
  const routes: Route[] = car ? [{ name: 'car', id: Number(car[1]) }] : hash === 'market' ? [{ name: 'market' }] : hash === 'top' ? [{ name: 'leaders' }] : hash === 'shop' ? [{ name: 'shop' }] : hash === 'admin' ? [{ name: 'admin' }] : hash === 'feedback' ? [{ name: 'feedback' }] : [];
  return { scope: /^g\d+$/.test(sp) ? sp : null, tab, routes };
}

export function App() {
  const s0 = useState(start)[0];
  const [tab, setTabState] = useState<Tab>(s0.tab);
  const [stack, setStack] = useState<Route[]>(s0.routes);
  const [me, setMe] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const r = await call('app_me', {});
      if (r.settings) { if (r.settings.lang !== getLang()) setLang(r.settings.lang); setFx(r.settings); }
      setMe({ ...r, _loaded: Date.now() / 1000 });
    } catch (e: any) { setErr(e?.code === 'NO_TELEGRAM' ? t('Открой игру внутри Telegram') : t('Не удалось загрузить игру')); }
  }, []);
  useEffect(() => {
    tg?.ready?.(); tg?.expand?.();
    try { tg?.setHeaderColor?.('#0b0b0d'); tg?.setBackgroundColor?.('#0b0b0d'); tg?.setBottomBarColor?.('#0b0b0d'); } catch { /* старый клиент */ }
    reload();
  }, [reload]);

  // Аукцион: полностью закрыл Mini App — вышел из комнаты (ставка остаётся, выигрыш — в гараж).
  // Свернул — остаёшься. Приложение раз в 20 с отмечается на сервере; свёрнутое (событие Telegram
  // deactivated) — помечает себя «отошёл». Загрузилось с нуля — значит, его закрывали: выход сразу.
  useEffect(() => {
    let away = false;
    const ping = () => call('app_room', { action: 'ping', away }).catch(() => {});
    call('app_room', { action: 'start' }).catch(() => {});
    const iv = setInterval(ping, 20_000);
    const off = () => { away = true; ping(); }, on = () => { away = false; ping(); };
    tg?.onEvent?.('deactivated', off); tg?.onEvent?.('activated', on);
    return () => { clearInterval(iv); tg?.offEvent?.('deactivated', off); tg?.offEvent?.('activated', on); };
  }, []);

  // Баланс в шапке всегда свежий: после каждого действия с деньгами, при возврате в приложение
  // и раз в 5 секунд, пока приложение открыто (возвраты ставок, итоги вызовов, переводы от друзей).
  useEffect(() => {
    let busy = false, timer: any = 0;
    const pull = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try { const r = await call('app_me', { action: 'balance' }); setMe((m: any) => (m && m.balance !== r.balance ? { ...m, balance: r.balance } : m)); } catch { /* сеть */ }
      busy = false;
    };
    const soon = () => { clearTimeout(timer); timer = setTimeout(pull, 350); };
    const iv = setInterval(pull, 5000);
    window.addEventListener('money-changed', soon);
    document.addEventListener('visibilitychange', soon);
    return () => { clearInterval(iv); clearTimeout(timer); window.removeEventListener('money-changed', soon); document.removeEventListener('visibilitychange', soon); };
  }, []);

  const setTab = useCallback((x: Tab) => { setStack([]); setTabState(x); window.scrollTo({ top: 0 }); select(); }, []);
  const push = useCallback((r: Route) => { setStack((s) => [...s, r]); window.scrollTo({ top: 0 }); }, []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const open = useCallback((id: number) => push({ name: 'player', id }), [push]);

  if (err && !me) return <Splash error={err} />;
  if (!me) return <Splash />;
  if (me.legal && !me.legal.consent) return <Consent legal={me.legal} lang={me.settings?.lang} reload={reload} />;

  const top = stack[stack.length - 1];
  return (
    <AppCtx.Provider value={{ me, reload, tab, setTab, push, pop, open, scope: s0.scope }}>
      <div className="app">
        {top ? <Page r={top} /> : (
          <>
            {tab === 'home' && <Home />}
            {tab === 'race' && <Race />}
            {tab === 'auction' && <Auction />}
            {tab === 'garage' && <Garage root />}
            {tab === 'profile' && <Player id={me.user.id} root />}
          </>
        )}
        <TabBar tab={tab} top={!!top} setTab={setTab} bonus={!!me.bonus.available} />
        <Toasts />
      </div>
    </AppCtx.Provider>
  );
}

// Экран загрузки: логотип Cargoo — две «о» как колёса. Тот же, что в index.html (виден до загрузки скриптов).
// Согласие с условиями использования и политикой конфиденциальности (общее для бота и Mini App)
function Consent({ legal, lang, reload }: { legal: any; lang?: string; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const openDoc = (url: string) => { try { tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'); } catch { window.open(url, '_blank'); } };
  const switchLang = async (l: 'en' | 'ru') => { if (l === lang) return; setLang(l); try { await call('app_player', { action: 'save_settings', settings: { lang: l } }); } catch { /* сеть */ } await reload(); };
  const accept = async () => { setBusy(true); try { await call('app_me', { action: 'consent' }); haptic('success'); await reload(); } catch { setBusy(false); } };
  return (
    <div className="consent">
      <div className="consent-lang">
        <button className={lang !== 'ru' ? 'on' : ''} onClick={() => switchLang('en')}>EN</button>
        <button className={lang === 'ru' ? 'on' : ''} onClick={() => switchLang('ru')}>RU</button>
      </div>
      <div className="splash-logo">carg<span className="w" /><span className="w" /></div>
      <div className="consent-card">
        <div className="h3">{t('Последний шаг')}</div>
        <p className="muted sm">{t('Ознакомься с условиями использования и политикой конфиденциальности бота и Mini App Cargoo. Нажми «Принять», чтобы подтвердить согласие с ними.')}</p>
        <button className="consent-doc" onClick={() => openDoc(legal.terms)}><span>📝</span>{t('Условия использования')}<i>›</i></button>
        <button className="consent-doc" onClick={() => openDoc(legal.privacy)}><span>🔐</span>{t('Политика конфиденциальности')}<i>›</i></button>
        <button className="btn go consent-ok" disabled={busy} onClick={accept}>{t('Принять')}</button>
      </div>
    </div>
  );
}

function Splash({ error }: { error?: string }) {
  return (
    <div className="splash">
      <div className="splash-logo">carg<span className="w" /><span className="w" /></div>
      {error ? <div className="splash-err">{error}</div> : <><div className="splash-tag">{t('машины из контейнеров')}</div><div className="splash-road"><i /></div></>}
    </div>
  );
}

function Page({ r }: { r: Route }) {
  switch (r.name) {
    case 'player': return <Player id={r.id} />;
    case 'car': return <CarPage id={r.id} />;
    case 'catalog': return <CatalogPage id={r.id} />;
    case 'transfer': return <TransferPage to={r.to} />;
    case 'garage': return <Garage />;
    case 'market': return <Market back />;
    case 'progress': return <ProgressPage />;
    case 'upgrader': return <Upgrader />;
    case 'skill': return <SkillPage />;
    case 'bp': return <BattlePass />;
    case 'shop': return <ShopPage />;
    case 'friends': return <FriendsPage />;
    case 'promo': return <PromoPage />;
    case 'leaders': return <LeadersPage />;
    case 'history': return <HistoryPage />;
    case 'admin': return <Admin />;
    case 'settings': return <SettingsPage />;
    case 'feedback': return <FeedbackPage />;
    case 'style': return <StylePage />;
  }
}

// Нижнее меню: нажатие или проведение пальцем по панели — при отпускании открывается раздел под пальцем.
function TabBar({ tab, top, setTab, bonus }: { tab: Tab; top: boolean; setTab: (t: Tab) => void; bonus: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef<{ x0: number; moved: boolean; last: number } | null>(null);
  const suppress = useRef(false);
  const [pos, setPos] = useState<number | null>(null);
  const cur = TABS.findIndex(([k]) => k === tab);
  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    const w = (r.width - 12) / TABS.length;
    return Math.max(0, Math.min(TABS.length - 1, (x - r.left - 6) / w - 0.5));
  };
  const down = (e: React.PointerEvent) => { st.current = { x0: e.clientX, moved: false, last: Math.round(at(e.clientX)) }; };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s) return;
    if (!s.moved && Math.abs(e.clientX - s.x0) < 8) return;
    if (!s.moved) { s.moved = true; ref.current?.setPointerCapture?.(e.pointerId); }
    const p = at(e.clientX);
    setPos(p);
    const i = Math.round(p);
    if (i !== s.last) { s.last = i; select(); }
  };
  const up = () => {
    const s = st.current;
    st.current = null;
    if (s?.moved) {
      suppress.current = true; setTimeout(() => { suppress.current = false; }, 50);
      const i = s.last;
      setPos(null);
      if (TABS[i][0] !== tab || top) setTab(TABS[i][0]);
    }
  };
  const shown = pos ?? cur;
  const hide = pos == null && (top || tab === 'auction');
  return (
    <nav className="tabbar">
      <div ref={ref} className={`in${pos != null ? ' dragging' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="tab-pill" style={{ ['--i' as any]: shown, opacity: hide ? 0 : 1 }} />
        {TABS.map(([k, I, label], i) => {
          const on = pos != null ? Math.round(pos) === i : !top && tab === k;
          return (
            <button key={k} className={on ? 'on' : ''} onClick={() => { if (!suppress.current) setTab(k); }}>
              <I size={23} strokeWidth={on ? 2.3 : 1.9} />
              <span>{t(label)}</span>
              {k === 'home' && bonus && <span className="badge-dot" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
