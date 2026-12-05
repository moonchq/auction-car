// Гонки 1 на 1 (PvP): поиск соперника по ELO, подтверждение, выбор машины под трассу и погоду, проигрывание гонки
// на карте сверху (две точки), итог, навык гонщика (опыт и покупка опыта), вызов друга по ссылке, история.
// Всё решает сервер (app_pvp): здесь только показ и кнопки.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Swords, Search, X, Check, Users, Trophy, Flag, Gauge, Share2, Copy, Clock, ShieldAlert, Zap } from 'lucide-react';
import { call, errorText, haptic, toast, tg } from '../tg';
import { money, RARITY } from '../format';
import { CarArt, Sheet } from '../components';
import { Li, Nick, Seg, Empty } from '../ui';
import { useApp } from '../App';
import { t } from '../i18n';
import { fx } from '../sound';

const api = (action: string, input: Record<string, unknown> = {}) => call('app_pvp', { action, ...input });
export const TRACK: Record<string, { name: string; stats: string }> = {
  drag: { name: 'Драг', stats: 'разгон · мощность · скорость' },
  highway: { name: 'Шоссе', stats: 'скорость · мощность · аэродинамика' },
  city: { name: 'Город', stats: 'управляемость · разгон · лёгкость' },
  mountain: { name: 'Горы', stats: 'мощность · управляемость · лёгкость' },
  rally: { name: 'Ралли', stats: 'надёжность · управляемость · лёгкость' },
};
export const WEATHER: Record<string, { name: string; icon: string }> = { sun: { name: 'Солнце', icon: '☀️' }, rain: { name: 'Дождь', icon: '🌧️' }, fog: { name: 'Туман', icon: '🌫️' } };
const EVENT: Record<string, string> = {
  skid: 'Занос', speedloss: 'Потеря скорости', exit: 'Вылет с траектории', overheat: 'Перегрев', overtake: 'Обгон', puncture: 'Прокол',
  collision: 'Столкновение', spin: 'Разворот', suspension: 'Подвеска', engine: 'Отказ двигателя — сход',
};
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const secs = (ms: number | null | undefined) => (ms == null ? t('сход') : (ms / 1000).toFixed(2).replace('.', ',') + t(' с'));
const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);

// таймер от значения сервера: сколько осталось сейчас
function useCountdown(left: number | null | undefined, key: unknown) {
  const [now, setNow] = useState(Date.now());
  const at = useRef(Date.now());
  useEffect(() => { at.current = Date.now(); setNow(Date.now()); }, [left, key]);
  useEffect(() => { const iv = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(iv); }, []);
  return left == null ? null : Math.max(0, left - (now - at.current) / 1000);
}

let challengeHandled = false;

export function Pvp() {
  const { me, reload } = useApp();
  const [s, setS] = useState<any>(null);
  const [mode, setMode] = useState<'free' | 'stake'>('free');
  const [stake, setStake] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<any>(null);       // завершённая гонка — проигрывание и итог
  const [skill, setSkill] = useState(false);
  const [hist, setHist] = useState<any[] | null>(null);
  const [friend, setFriend] = useState<any>(null);
  const active = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api('state');
      setS(r);
      let seen = 0, known = false;
      try { const v = localStorage.getItem('pvp_seen'); known = v != null; seen = Number(v) || 0; } catch { /* нет хранилища */ }
      const mark = (id: number) => { try { localStorage.setItem('pvp_seen', String(id)); } catch { /* нет хранилища */ } };
      if (r.match?.status === 'done') { active.current = null; mark(r.match.id); setView(r.match); reload(); }
      else if (r.match) active.current = r.match.id;
      else if (r.last_match_id && r.last_match_id > seen) {
        // матч закончился, пока ждали (или пока игра была закрыта): показать итог или причину отмены
        const waited = active.current != null || known; active.current = null; mark(r.last_match_id);
        if (waited) {
          const v = await api('match', { id: r.last_match_id });
          if (v.status === 'done') setView(v);
          else if (v.status === 'cancelled') toast(cancelText(v.cancel_reason));
          reload();
        }
      } else active.current = null;
    } catch (e) { toast(errorText(e)); }
  }, [reload]);
  useEffect(() => { load(); }, [load]);
  // пока идёт поиск или матч — опрос каждые 2 с, иначе раз в 10 с
  const fast = !!(s?.queue || s?.match);
  useEffect(() => {
    const iv = setInterval(() => { if (document.visibilityState === 'visible') load(); }, fast ? 2000 : 10000);
    return () => clearInterval(iv);
  }, [fast, load]);

  // вызов друга по ссылке t.me/<бот>?startapp=pvp_<код>
  useEffect(() => {
    const sp = String(tg?.initDataUnsafe?.start_param ?? '');
    const m = /^pvp_([a-z0-9]+)$/i.exec(sp);
    if (!m || challengeHandled) return;
    challengeHandled = true;
    api('challenge_accept', { code: m[1] }).then(() => { haptic('success'); toast(t('Вызов принят — ждём подтверждения друга')); load(); }, (e) => toast(errorText(e)));
  }, [load]);

  const act = async (fn: () => Promise<any>, after?: (r: any) => void) => {
    if (busy) return;
    setBusy(true);
    try { const r = await fn(); after?.(r); await load(); } catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };

  if (!s) return <div className="card center muted">{t('Загрузка…')}</div>;
  const p = s.profile;
  const m = s.match && s.match.status !== 'done' ? s.match : null;
  const review = !!s.review;
  const stakeHint = mode === 'stake' && s.stake_rating > p.elo;

  return (
    <>
      <button className="card pvp-profile press" onClick={() => setSkill(true)}>
        <div className="col" style={{ gap: 2 }}>
          <span className="xs muted">ELO</span>
          <b className="h2 num">{p.elo}</b>
        </div>
        <div className="grow col g6">
          <div className="row between"><span className="sb">{t('Навык гонщика · {n} из {max}', { n: p.level, max: p.max_level })}</span><Gauge size={16} className="muted" /></div>
          <div className="bar"><i style={{ width: `${p.level_next ? Math.min(100, ((p.xp - p.level_from) / (p.level_next - p.level_from)) * 100) : 100}%` }} /></div>
          <span className="xs muted">{t('{w} побед из {n} гонок', { w: p.wins, n: p.races })}</span>
        </div>
      </button>

      {review && (
        <div className="card pvp-note"><ShieldAlert size={18} />
          <span className="sm">{t('Гонки на ставку временно недоступны: идёт проверка ({h}). Гонки без ставки доступны.', { h: dur(s.review.waiting_s) })}</span>
        </div>
      )}

      {m ? <MatchCard m={m} busy={busy} act={act} />
        : s.queue ? <Searching q={s.queue} busy={busy} onCancel={() => act(() => api('leave'))} />
        : (
          <div className="card col g12">
            <Seg value={mode} onChange={setMode} options={[['free', t('Без ставки')], ['stake', t('На ставку')]]} />
            {mode === 'stake' && (
              <>
                <div className="chips">{s.stakes.map((v: number) => <button key={v} className={`chip${stake === v ? ' on' : ''}`} disabled={v > me.balance} onClick={() => setStake(v)}>{money(v)}</button>)}</div>
                <div className="xs muted">{t('Ставки равные. Победитель забирает банк минус {n}%. Сошли оба — ставки возвращаются.', { n: 5 })}</div>
                {stakeHint && <div className="xs pvp-hint">{t('Для подбора соперника на ставку используется рейтинг {r} — он может быть выше вашего ELO ({e}) после недавнего снижения.', { r: s.stake_rating, e: p.elo })}</div>}
              </>
            )}
            {mode === 'free' && <div className="xs muted">{t('Без ставки: меняется ELO, начисляется опыт навыка.')}</div>}
            {s.locked_s > 0
              ? <div className="sm muted center"><Clock size={14} /> {t('Поиск на паузе ещё {t}: три найденных соперника подряд не были подтверждены', { t: mmss(s.locked_s) })}</div>
              : <button className="btn go xl w" disabled={busy || (mode === 'stake' && (review || stake > me.balance))}
                  onClick={() => act(() => api('join', { mode, stake: mode === 'stake' ? stake : 0 }), () => haptic('light'))}>
                  <Search size={19} /> {t('Найти соперника')}
                </button>}
            <button className="btn w" disabled={busy} onClick={() => act(() => api('challenge'), (r) => setFriend(r))}><Users size={18} /> {t('Вызвать друга')}</button>
            {s.challenge && (
              <div className="row between sm">
                <span className="muted">{t('Ссылка-вызов действует ещё {t}', { t: mmss(s.challenge.expires_in) })}</span>
                <button className="btn ghost s" onClick={() => act(() => api('challenge_cancel'))}><X size={14} /> {t('Отменить')}</button>
              </div>
            )}
          </div>
        )}

      <div className="card list">
        <Li icon={Trophy} title={t('История гонок 1 на 1')} sub={t('Итоги, ELO и опыт')} onClick={async () => { try { setHist((await api('history')).history); } catch (e) { toast(errorText(e)); } }} />
      </div>
      <div className="xs faint pvp-rules">
        {t('Соперник подбирается по ELO. Трасса и погода объявляются после подбора, на выбор машины 20 секунд — иначе поедет лучшая под эти условия. Гонку считает сервер: решают характеристики, тюнинг и навык, по ходу бывают события. Рейтинг меняют первые 2 гонки с одним соперником за сутки.')}
      </div>

      <Sheet open={skill} onClose={() => setSkill(false)} title={t('Навык гонщика')}>{skill && <SkillSheet p={p} reload={load} />}</Sheet>
      <Sheet open={!!hist} onClose={() => setHist(null)} title={t('История гонок 1 на 1')}>{hist && <History list={hist} />}</Sheet>
      <Sheet open={!!friend} onClose={() => setFriend(null)} title={t('Вызов другу')}>{friend && <FriendLink f={friend} />}</Sheet>
      {view && <PvpReplay v={view} onClose={() => { setView(null); load(); }} />}
    </>
  );
}

const dur = (s: number) => (s < 3600 ? t('{n} мин', { n: Math.max(1, Math.floor(s / 60)) }) : s < 172800 ? t('{n} ч', { n: Math.floor(s / 3600) }) : t('{n} дн', { n: Math.floor(s / 86400) }));
const cancelText = (r: string) => ({
  not_confirmed: t('Гонка отменена: соперник не подтвердил'), declined: t('Гонка отменена: соперник отказался'), no_car: t('Гонка отменена: у игрока нет машин'),
  pair_stake_limit: t('Гонка отменена: с этим соперником сегодня уже было 2 гонки на ставку'), stake_review: t('Гонка отменена: ставки временно недоступны'),
} as Record<string, string>)[r] ?? t('Гонка отменена');

function Searching({ q, busy, onCancel }: { q: any; busy: boolean; onCancel: () => void }) {
  const left = useCountdown(q.left_s, q.wait_s);
  const wait = (q.left_s ?? 0) - (left ?? 0) + q.wait_s;
  return (
    <div className="card col g12 center pvp-search">
      <div className="pvp-radar"><Search size={26} /></div>
      <b className="h3">{q.background ? t('Ищем соперника в фоне') : t('Ищем соперника…')}</b>
      <div className="num h2">{mmss(wait)}</div>
      <div className="xs muted">{q.mode === 'stake' ? t('Ставка {m} · рейтинг подбора {r} · окно ±{w}', { m: money(q.stake), r: q.rating, w: q.window }) : t('Рейтинг {r} · окно ±{w}', { r: q.rating, w: q.window })}</div>
      {q.background && <div className="xs muted">{t('Можно закрыть игру — бот напишет, когда соперник найдётся (ещё {t}).', { t: mmss(left ?? 0) })}</div>}
      <button className="btn ghost w" disabled={busy} onClick={onCancel}><X size={16} /> {t('Отменить поиск')}</button>
    </div>
  );
}

function Conditions({ m }: { m: any }) {
  const w = WEATHER[m.weather];
  return (
    <div className="pvp-cond">
      <div><span className="xs muted">{t('Трасса')}</span><b>{t(TRACK[m.track]?.name ?? m.track)}</b><span className="xs muted">{t('решают: {s}', { s: t(TRACK[m.track]?.stats ?? '') })}</span></div>
      <div><span className="xs muted">{t('Погода')}</span><b>{w?.icon} {t(w?.name ?? m.weather)}</b><span className="xs muted">{m.mode === 'stake' ? t('ставка {m}', { m: money(m.stake) }) : m.mode === 'friend' ? t('вызов друга') : t('без ставки')}</span></div>
    </div>
  );
}

function Opponent({ u }: { u: any }) {
  return <div className="row between"><Nick u={u} size={26} /><span className="sm muted">ELO <b className="num">{u.elo}</b> · {t('навык {n}', { n: u.level })}</span></div>;
}

function MatchCard({ m, busy, act }: { m: any; busy: boolean; act: (fn: () => Promise<any>, after?: (r: any) => void) => Promise<void> }) {
  const left = useCountdown(m.deadline_in, `${m.id}:${m.status}`);
  if (m.status === 'confirm') {
    return (
      <div className="card col g12">
        <div className="row between"><b className="h3">{t('Соперник найден!')}</b><span className="num pvp-timer"><Clock size={14} /> {Math.ceil(left ?? 0)}</span></div>
        <Opponent u={m.opponent} />
        <Conditions m={m} />
        {m.confirmed.me
          ? <div className="sm muted center">{t('Ждём подтверждения соперника…')}</div>
          : <div className="grid2">
              <button className="btn ghost" disabled={busy} onClick={() => act(() => api('confirm', { id: m.id, yes: false }))}><X size={16} /> {t('Отказаться')}</button>
              <button className="btn go" disabled={busy} onClick={() => act(() => api('confirm', { id: m.id }), () => haptic('success'))}><Check size={16} /> {t('Принять')}</button>
            </div>}
      </div>
    );
  }
  if (m.status === 'picking') {
    return (
      <div className="card col g12">
        <div className="row between"><b className="h3">{t('Выбери машину')}</b><span className={`num pvp-timer${(left ?? 0) <= 5 ? ' hot' : ''}`}><Clock size={14} /> {Math.ceil(left ?? 0)}</span></div>
        <Opponent u={m.opponent} />
        <Conditions m={m} />
        <div className="xs muted">{m.opponent_picked ? t('Соперник уже выбрал машину.') : t('Соперник выбирает машину.')} {t('Не успеешь — поедет лучшая под эту трассу и погоду (первая в списке).')}</div>
        <div className="pvp-cars">
          {(m.cars ?? []).slice(0, 40).map((c: any, i: number) => (
            <button key={c.user_car_id} className={`pvp-car press r-${c.rarity}${m.my_car === c.user_car_id ? ' on' : ''}`} disabled={busy}
              onClick={() => act(() => api('pick', { id: m.id, car: c.user_car_id }), () => haptic('light'))}>
              <div className="pvp-car-art"><CarArt car={c} height={40} /></div>
              <div className="grow col" style={{ gap: 2, minWidth: 0 }}>
                <span className="sb ell">{c.name}</span>
                <span className="xs muted" style={{ color: RARITY[c.rarity]?.color }}>{t(RARITY[c.rarity]?.name ?? '')}{i === 0 ? ' · ' + t('лучшая здесь') : ''}{c.tune && Object.values(c.tune).some(Boolean) ? ' · ' + t('тюнинг') : ''}</span>
              </div>
              <div className="pvp-pts"><b className="num">{c.pts.toFixed(1).replace('.', ',')}</b><span className="xs muted">{t('сила')}</span></div>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return <div className="card center muted">{t('Гонка идёт…')}</div>;
}

function SkillSheet({ p, reload }: { p: any; reload: () => Promise<void> }) {
  const [n, setN] = useState(Math.min(p.buyable, 100));
  const [q, setQ] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!n) { setQ(null); return; }
    const tm = setTimeout(() => api('xp_quote', { amount: n }).then(setQ, () => setQ(null)), 250);
    return () => clearTimeout(tm);
  }, [n]);
  const buy = async () => {
    setBusy(true);
    try { const r = await api('xp_buy', { amount: n }); haptic('success'); toast(t('Куплено {n} опыта за {m}', { n: r.bought, m: money(r.price) })); await reload(); setN(0); }
    catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  return (
    <div className="col g12">
      <div className="row between"><span className="sb">{t('Уровень {n} из {max}', { n: p.level, max: p.max_level })}</span><span className="sm muted num">{p.xp} / {p.level_next ?? p.xp} XP</span></div>
      <div className="bar"><i style={{ width: `${p.level_next ? Math.min(100, ((p.xp - p.level_from) / (p.level_next - p.level_from)) * 100) : 100}%` }} /></div>
      <div className="sm muted">{t('Навык немного ускоряет в поворотах и на прямых, снижает потери от ошибок и помогает обгонять. Максимальный навык против новичка на равных машинах побеждает примерно в 6 гонках из 10 — машина и трасса важнее.')}</div>
      <div className="kv"><span>{t('Заработано в гонках')}</span><b className="num">{p.xp_earned} XP</b></div>
      <div className="kv"><span>{t('Куплено')}</span><b className="num">{p.xp_paid} XP</b></div>
      <div className="xs muted">{t('Опыт: победа 40, поражение 15, близкий финиш +5, сход 5 (первые 40 гонок в сутки, первые 3 с одним соперником). Купить можно не больше, чем заработано в гонках; деньги за опыт сгорают.')}</div>
      {p.buyable > 0 ? (
        <>
          <div className="chips">{[50, 100, 500, 1000, p.buyable].filter((v, i, a) => v <= p.buyable && a.indexOf(v) === i).map((v) => <button key={v} className={`chip${n === v ? ' on' : ''}`} onClick={() => setN(v)}>{v === p.buyable ? t('всё · {n}', { n: v }) : v}</button>)}</div>
          <button className="btn go xl w" disabled={busy || !n || !q} onClick={buy}><Zap size={18} /> {q ? t('Купить {n} XP за {m}', { n: q.amount, m: money(q.price) }) : t('Считаем цену…')}</button>
        </>
      ) : <div className="sm muted center">{p.level >= p.max_level ? t('Навык максимальный') : t('Покупка откроется, когда заработаешь опыт в гонках')}</div>}
    </div>
  );
}

function History({ list }: { list: any[] }) {
  if (!list.length) return <Empty icon={Swords} title={t('Гонок 1 на 1 ещё не было')} />;
  return (
    <div className="list">
      {list.map((h) => (
        <Li key={h.id} icon={h.result === 'win' ? Trophy : Flag} tone={h.result === 'win' ? 'green' : h.result === 'draw' ? 'gray' : 'red'}
          title={<span>{t(TRACK[h.track]?.name ?? h.track)} {WEATHER[h.weather]?.icon} · {h.result === 'win' ? t('победа') : h.result === 'draw' ? t('ничья') : t('поражение')}</span>}
          sub={<span className="row g6"><Nick u={h.opponent} size={16} noAva /> · {h.car ?? ''}</span>}
          right={<span className="col" style={{ alignItems: 'flex-end', gap: 0 }}><b className={`num ${h.d_elo > 0 ? 'c-green' : h.d_elo < 0 ? 'c-red' : 'muted'}`}>{h.mode === 'friend' ? t('друг') : sign(h.d_elo ?? 0)}</b>{h.stake ? <span className="xs muted">{money(h.stake)}</span> : null}</span>} />
      ))}
    </div>
  );
}

function FriendLink({ f }: { f: any }) {
  const text = t('Гонка 1 на 1 в Cargoo — кто быстрее?');
  const share = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(f.link)}&text=${encodeURIComponent(text)}`;
    try { tg?.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, '_blank'); } catch { window.open(url, '_blank'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(f.link); toast(t('Ссылка скопирована')); } catch { toast(f.link); } };
  return (
    <div className="col g12">
      <div className="sm muted">{t('Отправь ссылку другу. Когда он её откроет, тебе придёт сообщение — подтверди, и начнётся выбор машин. Без ставки, без ELO и опыта. Ссылка действует 1 час.')}</div>
      <div className="pvp-link num">{f.link}</div>
      <div className="grid2">
        <button className="btn" onClick={copy}><Copy size={16} /> {t('Скопировать')}</button>
        <button className="btn go" onClick={share}><Share2 size={16} /> {t('Отправить')}</button>
      </div>
    </div>
  );
}

// ---------- проигрывание гонки: вид сверху, две точки по участкам трассы
type Pt = { x: number; y: number };
function buildPath(track: string, sectors: [string, number][]) {
  // каждый участок — отрезок своей длины; прямые — прямо, быстрые повороты — пологая дуга, медленные — крутая, грунт — волной
  const pts: Pt[] = [{ x: 0, y: 0 }]; const marks: number[] = [0];
  let a = 0, x = 0, y = 0, dir = 1;
  for (const [type, len] of sectors) {
    const turn = track === 'drag' ? 0 : type === 'slow' ? 1.9 : type === 'fast' ? 0.8 : 0;
    const n = Math.max(6, Math.round(len / 12));
    for (let i = 1; i <= n; i++) {
      const step = len / n;
      if (turn) a += (turn * dir) / n;
      const wob = type === 'rough' ? Math.sin(i * 1.7) * 0.25 : 0;
      x += Math.cos(a + wob) * step; y += Math.sin(a + wob) * step;
      pts.push({ x, y });
    }
    marks.push(pts.length - 1);
    if (turn) dir = Math.abs(a) > 2.4 ? -Math.sign(a) : -dir;
  }
  // длина пути до каждой точки
  const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x)), minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  return { pts, d, marks, box: { minX, maxX, minY, maxY } };
}
function at(path: ReturnType<typeof buildPath>, dist: number) {
  const { pts, d } = path; let i = 1;
  while (i < d.length - 1 && d[i] < dist) i++;
  const k = d[i] === d[i - 1] ? 0 : Math.max(0, Math.min(1, (dist - d[i - 1]) / (d[i] - d[i - 1])));
  const p = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
  return { ...p, nx: -(pts[i].y - pts[i - 1].y), ny: pts[i].x - pts[i - 1].x };
}

export function PvpReplay({ v, onClose }: { v: any; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  const [feed, setFeed] = useState<{ k: string; text: string; mine: boolean }[]>([]);
  const skip = useRef(false);
  const r = v.race, me = v.side, op = 1 - me;
  useEffect(() => {
    const cv = ref.current!; const ctx = cv.getContext('2d')!;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; ctx.scale(dpr, dpr);
    const sectors: [string, number][] = v.sectors;
    const path = buildPath(v.track, sectors);
    const { minX, maxX, minY, maxY } = path.box, pad = 22;
    const sc = Math.min((W - 2 * pad) / Math.max(1, maxX - minX), (H - 2 * pad) / Math.max(1, maxY - minY));
    const ox = (W - (maxX - minX) * sc) / 2 - minX * sc, oy = (H - (maxY - minY) * sc) / 2 - minY * sc;
    const P = (p: Pt) => ({ x: ox + p.x * sc, y: oy + p.y * sc });
    const lens = sectors.map(([, l]) => l), cum = [0]; for (const l of lens) cum.push(cum[cum.length - 1] + l);
    const total = cum[cum.length - 1], scaleD = path.d[path.d.length - 1] / total;
    // время на конце каждого участка (мс) → пройденное расстояние в момент T
    const distAt = (car: number, T: number) => {
      const sp: (number | null)[] = r.splits[car];
      let prev = 0;
      for (let i = 0; i < sp.length; i++) {
        const end = sp[i];
        if (end == null) return (cum[i] + lens[i] * 0.35) * scaleD; // сход на этом участке
        if (T <= end) return (cum[i] + lens[i] * Math.max(0, (T - prev) / Math.max(1, end - prev))) * scaleD;
        prev = end;
      }
      return total * scaleD;
    };
    const finish = Math.max(...r.splits.map((s: (number | null)[]) => Math.max(0, ...s.filter((x) => x != null) as number[])));
    const speed = Math.max(1, finish / 9000); // вся гонка — примерно за 9 секунд
    const evs = r.log.map((e: any, i: number) => ({ ...e, k: String(i), shown: false }));
    const sectorStart = (car: number, i: number) => (i === 0 ? 0 : r.splits[car][i - 1] ?? Infinity);
    const sectorEnd = (car: number, i: number) => r.splits[car][i] ?? sectorStart(car, i) + 1500;
    const t0 = performance.now(); let raf = 0;
    const draw = (T: number) => {
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = '#262c3a'; ctx.lineWidth = 16; ctx.beginPath();
      path.pts.forEach((p, i) => { const q = P(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.stroke();
      // границы участков
      ctx.fillStyle = '#3a3a42';
      for (const mk of path.marks.slice(1, -1)) { const q = P(path.pts[mk]); ctx.beginPath(); ctx.arc(q.x, q.y, 2.5, 0, 7); ctx.fill(); }
      const s = P(path.pts[0]), f = P(path.pts[path.pts.length - 1]);
      ctx.fillStyle = '#9a9aa3'; ctx.fillRect(s.x - 3, s.y - 9, 6, 18);
      for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#f5f5f7' : '#0b0b0d'; ctx.fillRect(f.x - 4 + (i % 2) * 4, f.y - 9 + Math.floor(i / 2) * 6, 4, 6); }
      for (const car of [op, me]) {
        const q = at(path, distAt(car, T)); const n = Math.hypot(q.nx, q.ny) || 1; const off = (car === 0 ? -4 : 4) / n;
        const c = P({ x: q.x + q.nx * off / sc * 1, y: q.y + q.ny * off / sc * 1 });
        const dnf = r.dnf[car] && T > sectorStart(car, r.splits[car].indexOf(null));
        ctx.fillStyle = dnf ? '#64646c' : car === me ? '#ff6b2c' : '#2f8cff';
        ctx.beginPath(); ctx.arc(c.x, c.y, car === me ? 7 : 6, 0, 7); ctx.fill();
        ctx.strokeStyle = '#0b0b0d'; ctx.lineWidth = 2; ctx.stroke();
      }
    };
    const loop = (now: number) => {
      const T = skip.current ? finish + 1 : (now - t0) * speed;
      draw(Math.min(T, finish));
      const fresh: { k: string; text: string; mine: boolean }[] = [];
      for (const e of evs) {
        if (e.shown) continue;
        const car = e.car ?? 0;
        const when = (sectorStart(car, e.i) + Math.min(sectorEnd(car, e.i), sectorStart(car, e.i) + 4000)) / 2;
        if (T < when) continue;
        e.shown = true;
        if (skip.current) continue;
        const who = e.ev === 'weather' ? '' : e.car === me ? t('Ты') : t('Соперник');
        const text = e.ev === 'weather' ? `${WEATHER[e.to]?.icon ?? ''} ${t('Погода меняется: {w}', { w: t(WEATHER[e.to]?.name ?? e.to).toLowerCase() })}`
          : `${who}: ${t(EVENT[e.ev] ?? e.ev)}${e.lose ? ` −${e.lose.toFixed(1).replace('.', ',')}${t(' с')}` : e.gain ? ` +${e.gain.toFixed(1).replace('.', ',')}${t(' с')}` : ''}`;
        fresh.push({ k: e.k, text, mine: e.car === me });
      }
      if (fresh.length) setFeed((f) => [...fresh.reverse(), ...f].slice(0, 4));
      if (T >= finish) { setDone(true); (v.won ? fx.win : fx.error)(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [v]);

  const myMs = r.ms[me], opMs = r.ms[op];
  return (
    <div className="pvp-replay">
      <div className="pvp-rp-head">
        <span className="sb">{t(TRACK[v.track]?.name ?? v.track)} · {WEATHER[v.weather]?.icon} {t(WEATHER[v.weather]?.name ?? v.weather)}</span>
        <span className="row g6 xs"><i className="dot me" /> {t('Ты')} <i className="dot op" /> {String(v.opponent?.first_name || v.opponent?.username || t('Соперник')).slice(0, 14)}</span>
      </div>
      <canvas ref={ref} className="pvp-canvas" />
      <div className="pvp-feed">{feed.map((f) => <div key={f.k} className={`pvp-ev${f.mine ? ' mine' : ''}`}>{f.text}</div>)}</div>
      {!done ? <button className="btn ghost w" onClick={() => { skip.current = true; }}>{t('Пропустить')}</button> : (
        <div className={`drive-card ${v.won ? 'win' : v.draw ? '' : 'lose'}`}>
          <div className={`h1 ${v.won ? 'c-green' : v.draw ? '' : 'c-red'}`}>{v.won ? t('Победа!') : v.draw ? t('Ничья — сошли оба') : t('Поражение')}</div>
          <div className="grid2">
            <div><div className="xs muted">{t('Ты')} · {v.cars[me]?.name}</div><b className="num big-time">{secs(myMs)}</b></div>
            <div><div className="xs muted">{t('Соперник')} · {v.cars[op]?.name}</div><b className="num big-time">{secs(opMs)}</b></div>
          </div>
          <div className="pvp-res-row">
            <span>{v.ranked ? <>ELO <b className={`num ${v.d_elo[me] > 0 ? 'c-green' : v.d_elo[me] < 0 ? 'c-red' : ''}`}>{sign(v.d_elo[me])}</b></> : <span className="muted">{v.mode === 'friend' ? t('вызов друга') : t('без изменения ELO')}</span>}</span>
            {v.xp > 0 && <span>{t('опыт')} <b className="num c-green">+{v.xp}</b></span>}
            {v.stake > 0 && <span>{v.payout > 0 ? <b className="num c-green">+{money(v.payout)}</b> : <b className="num c-red">−{money(v.stake)}</b>}</span>}
          </div>
          <button className="btn go w" onClick={onClose}>{t('Готово')}</button>
        </div>
      )}
    </div>
  );
}
