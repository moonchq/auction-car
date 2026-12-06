// Гонки 1 на 1 (PvP): поиск соперника по ELO, подтверждение, выбор машины под трассу и погоду, проигрывание гонки
// на карте сверху (две точки), итог, навык гонщика (опыт и покупка опыта), вызов друга по ссылке, история.
// Всё решает сервер (app_pvp): здесь только показ и кнопки.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Swords, Search, X, Check, Users, Trophy, Flag, Gauge, Share2, Copy, Clock, ShieldAlert, Zap } from 'lucide-react';
import { call, errorText, haptic, toast, tg } from '../tg';
import { money, RARITY, who } from '../format';
import { CarArt, Sheet, Avatar } from '../components';
import { Li, Nick, Seg, Empty } from '../ui';
import { useApp } from '../App';
import { PvpRace, TrackThumb, trackLength, TRACK, WEATHER } from '../PvpRace';
import { t } from '../i18n';

const api = (action: string, input: Record<string, unknown> = {}) => call('app_pvp', { action, ...input });
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
// класс подбора: по самой редкой машине в гараже; соперник онлайн — только из своего класса
const CLASS_NAME: Record<number, string> = { 1: 'обычные машины', 2: 'редкие и эпические', 3: 'легендарные и мистические' };
const className = (k: number) => t(CLASS_NAME[k] ?? CLASS_NAME[1]);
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
  const [stake, setStake] = useState(5000);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<any>(null);       // завершённая гонка — проигрывание и итог
  const [skill, setSkill] = useState(false);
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
    api('challenge_accept', { code: m[1] }).then(() => { haptic('success'); toast(t('Вызов принят — выбирайте машину')); load(); }, (e) => toast(errorText(e)));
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
          <span className="sm">{t('Гонки на ставку временно недоступны: идёт проверка ({h}). Гонки в режиме ELO доступны.', { h: dur(s.review.waiting_s) })}</span>
        </div>
      )}

      {m ? <MatchCard m={m} busy={busy} act={act} />
        : s.queue ? <Searching q={s.queue} busy={busy} onCancel={() => act(() => api('leave'))} />
        : (
          <div className="card col g12">
            <Seg value={mode} onChange={setMode} options={[['free', 'ELO'], ['stake', t('На ставку')]]} />
            {mode === 'stake' && (
              <>
                <div className="pvp-stakes">{s.stakes.map((v: number) => <button key={v} className={`chip${stake === v ? ' on' : ''}`} disabled={v > me.balance} onClick={() => setStake(v)}>{money(v)}</button>)}</div>
                <div className="xs muted">{t('Ставки равные, ELO не меняется. Победитель забирает банк минус {n}%. Сошли оба — ставки возвращаются. Соперник — онлайн или друг.', { n: 5 })}</div>
                {stakeHint && <div className="xs pvp-hint">{t('Для подбора соперника на ставку используется рейтинг {r} — он может быть выше вашего ELO ({e}) после недавнего снижения.', { r: s.stake_rating, e: p.elo })}</div>}
              </>
            )}
            {mode === 'free' && <div className="xs muted">{t('ELO: соперник онлайн по рейтингу, меняется ELO, начисляется опыт навыка. С друзьями — только на ставку.')}</div>}
            <div className="xs pvp-hint">{t('Ваш класс: {c}. Соперник онлайн — из того же класса, в гонке участвуют машины не выше класса.', { c: className(s.cls) })}</div>
            {s.locked_s > 0
              ? <div className="sm muted center"><Clock size={14} /> {t('Поиск на паузе ещё {t}: три найденных соперника подряд не были подтверждены', { t: mmss(s.locked_s) })}</div>
              : <button className="btn go xl w" disabled={busy || (mode === 'stake' && (review || stake > me.balance))}
                  onClick={() => act(() => api('join', { mode, stake: mode === 'stake' ? stake : 0 }), () => haptic('light'))}>
                  <Search size={19} /> {t('Найти соперника')}
                </button>}
            {mode === 'stake' && <button className="btn w" disabled={busy || review || stake > me.balance} onClick={() => setFriend({ stake })}><Users size={18} /> {t('Вызвать друга на {m}', { m: money(stake) })}</button>}
            {s.challenge && (
              <div className="row between sm">
                <span className="muted">{s.challenge.to
                  ? t('Вызов отправлен: {n} · ещё {t}', { n: who(s.challenge.to), t: mmss(s.challenge.expires_in) })
                  : t('Ссылка-вызов действует ещё {t}', { t: mmss(s.challenge.expires_in) })}{s.challenge.stake ? ' · ' + money(s.challenge.stake) : ''}</span>
                <button className="btn ghost s" onClick={() => act(() => api('challenge_cancel'))}><X size={14} /> {t('Отменить')}</button>
              </div>
            )}
          </div>
        )}

      {!m && s.invites?.length > 0 && (
        <div className="card list pvp-invites">
          {s.invites.map((v: any) => (
            <div key={v.code} className="li">
              <Avatar u={v} size={32} />
              <span className="grow"><b>{who(v)}</b><br /><span className="xs muted">{v.stake ? t('ставка {m} · ещё {t}', { m: money(v.stake), t: mmss(v.expires_in) }) : t('вызывает на гонку 1 на 1 · ещё {t}', { t: mmss(v.expires_in) })}</span></span>
              <button className="btn ghost s" disabled={busy} onClick={() => act(() => api('challenge_decline', { code: v.code }))}><X size={14} /></button>
              <button className="btn go s" disabled={busy || (v.stake > 0 && v.stake > me.balance)} onClick={() => act(() => api('challenge_accept', { code: v.code }), () => haptic('success'))}><Check size={14} /> {t('Принять')}</button>
            </div>
          ))}
        </div>
      )}

      <div className="xs faint pvp-rules">
        {t('Соперник онлайн подбирается по ELO. Трасса и погода объявляются после подбора, на выбор машины 20 секунд — иначе поедет лучшая под эти условия. Гонку считает сервер: решают характеристики, тюнинг и навык, по ходу бывают события. Рейтинг меняют только гонки ELO. С одним соперником — до 10 гонок в сутки. На ставку ELO не меняется; с другом — только на ставку, без опыта. Редко бывает авария: обычная, редкая или эпическая машина разбивается и уходит из гаража (легендарные и мистические — нет). История — во вкладке «История».')}
      </div>

      <Sheet open={skill} onClose={() => setSkill(false)} title={t('Навык гонщика')}>{skill && <SkillSheet p={p} reload={load} />}</Sheet>
      <Sheet open={!!friend} onClose={() => setFriend(null)} title={t('Вызов другу')}>{friend && (friend.link ? <FriendLink f={friend} />
        : <FriendChooser busy={busy} stake={friend.stake} onLink={() => act(() => api('challenge', { stake: friend.stake }), (r) => setFriend(r))}
            onPick={(u) => act(() => api('challenge_friend', { to: u.id, stake: friend.stake }), () => { haptic('success'); toast(t('Вызов отправлен: {n}', { n: who(u) })); setFriend(null); })} />)}</Sheet>
      {view && <PvpRace v={view} onClose={() => { setView(null); load(); }} />}
    </>
  );
}

const dur = (s: number) => (s < 3600 ? t('{n} мин', { n: Math.max(1, Math.floor(s / 60)) }) : s < 172800 ? t('{n} ч', { n: Math.floor(s / 3600) }) : t('{n} дн', { n: Math.floor(s / 86400) }));
const cancelText = (r: string) => ({
  not_confirmed: t('Гонка отменена: соперник не подтвердил'), declined: t('Гонка отменена: соперник отказался'), no_car: t('Гонка отменена: у игрока нет машин'),
  pair_stake_limit: t('Гонка отменена: с этим соперником сегодня уже было 10 гонок на ставку'), pvp_class: t('Гонка отменена: нет машины класса гонки'), stake_review: t('Гонка отменена: ставки временно недоступны'),
} as Record<string, string>)[r] ?? t('Гонка отменена');

function Searching({ q, busy, onCancel }: { q: any; busy: boolean; onCancel: () => void }) {
  const left = useCountdown(q.left_s, q.wait_s);
  const wait = (q.left_s ?? 0) - (left ?? 0) + q.wait_s;
  return (
    <div className="card col g12 center pvp-search">
      <div className="pvp-radar"><Search size={26} /></div>
      <b className="h3">{q.background ? t('Ищем соперника в фоне') : t('Ищем соперника…')}</b>
      <div className="num h2">{mmss(wait)}</div>
      <div className="xs muted">{q.mode === 'stake' ? t('Ставка {m} · рейтинг подбора {r} · окно ±{w}', { m: money(q.stake), r: q.rating, w: q.window }) : t('ELO {r} · окно ±{w}', { r: q.rating, w: q.window })}{q.cls ? ' · ' + className(q.cls) : ''}</div>
      {q.background && <div className="xs muted">{t('Можно закрыть игру — бот напишет, когда соперник найдётся (ещё {t}).', { t: mmss(left ?? 0) })}</div>}
      <button className="btn ghost w" disabled={busy} onClick={onCancel}><X size={16} /> {t('Отменить поиск')}</button>
    </div>
  );
}

function Conditions({ m }: { m: any }) {
  const w = WEATHER[m.weather];
  return (
    <div className="pvp-cond">
      <div className="pvp-cond-track">
        {m.sectors && <TrackThumb track={m.track} sectors={m.sectors} size={58} />}
        <div className="col" style={{ gap: 2, minWidth: 0 }}>
          <span className="xs muted">{t('Трасса')}{m.sectors ? ' · ' + trackLength(m.sectors) : ''}</span>
          <b>{t(TRACK[m.track]?.name ?? m.track)}</b>
          <span className="xs muted">{t('решают: {s}', { s: t(TRACK[m.track]?.stats ?? '') })}</span>
        </div>
      </div>
      <div><span className="xs muted">{t('Погода')}</span><b>{w?.icon} {t(w?.name ?? m.weather)}</b><span className="xs muted">{m.mode === 'stake' ? t('ставка {m}', { m: money(m.stake) }) + (m.friend ? ' · ' + t('вызов друга') : '') : m.mode === 'friend' ? t('вызов друга') : t('режим ELO')}</span></div>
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
        <div className="row between"><b className="h3">{t('Выберите машину')}</b><span className={`num pvp-timer${(left ?? 0) <= 5 ? ' hot' : ''}`}><Clock size={14} /> {Math.ceil(left ?? 0)}</span></div>
        <Opponent u={m.opponent} />
        <Conditions m={m} />
        <div className="xs muted">{m.opponent_picked ? t('Соперник уже выбрал машину.') : t('Соперник выбирает машину.')} {t('Не успеете — поедет лучшая под эту трассу и погоду (первая в списке).')}{m.cls ? ' ' + t('Класс гонки: {c}.', { c: className(m.cls) }) : ''}</div>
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
  const toNext = p.level_next ? p.level_next - p.xp : 0;
  const [n, setN] = useState(Math.min(p.buyable, toNext || 100));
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
      <div className="xs muted">{t('Опыт в гонках: победа 40, поражение 15, близкий финиш +5, сход 5 (первые 40 гонок в сутки, первые 3 с одним соперником). Опыт можно купить: {p} за 1 XP — уровень стоит столько, сколько в нём опыта. Деньги за опыт сгорают.', { p: money(1) })}</div>
      {p.buyable > 0 ? (
        <>
          <div className="chips">
            {toNext > 0 && <button className={`chip${n === toNext ? ' on' : ''}`} onClick={() => setN(toNext)}>{t('до {l} уровня · {n}', { l: p.level + 1, n: toNext })}</button>}
            {[100, 1000, 5000, p.buyable].filter((v, i, a) => v <= p.buyable && v !== toNext && a.indexOf(v) === i).map((v) => <button key={v} className={`chip${n === v ? ' on' : ''}`} onClick={() => setN(v)}>{v === p.buyable ? t('до {l} · {n}', { l: p.max_level, n: v }) : v}</button>)}
          </div>
          <button className="btn go xl w" disabled={busy || !n || !q} onClick={buy}><Zap size={18} /> {q ? t('Купить {n} XP за {m}', { n: q.amount, m: money(q.price) }) : t('Считаем цену…')}</button>
        </>
      ) : <div className="sm muted center">{t('Навык максимальный')}</div>}
    </div>
  );
}

// история гонок 1 на 1 — во вкладке «История» раздела «Гонки»
export function PvpHistory() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api('history').then((r) => setList(r.history), (e) => { toast(errorText(e)); setList([]); }); }, []);
  if (!list) return <div className="card center muted">{t('Загрузка…')}</div>;
  if (!list.length) return <Empty icon={Swords} title={t('Гонок 1 на 1 ещё не было')} />;
  const wins = list.filter((h) => h.result === 'win').length;
  return (
    <>
    <div className="grid2"><div className="card"><div className="h2 num">{list.length}</div><div className="sm muted">{t('последних гонок')}</div></div><div className="card"><div className="h2 num c-green">{wins}</div><div className="sm muted">{t('побед')}</div></div></div>
    <div className="card list">
      {list.map((h) => (
        <Li key={h.id} icon={h.result === 'win' ? Trophy : Flag} tone={h.result === 'win' ? 'green' : h.result === 'draw' ? 'gray' : 'red'}
          title={<span>{t(TRACK[h.track]?.name ?? h.track)} {WEATHER[h.weather]?.icon} · {h.result === 'win' ? t('победа') : h.result === 'draw' ? t('ничья') : t('поражение')}{h.wreck ? ' · 💥 ' + t('авария') : ''}</span>}
          sub={<span className="row g6"><Nick u={h.opponent} size={16} noAva /> · {h.car ?? ''}</span>}
          right={<span className="col" style={{ alignItems: 'flex-end', gap: 0 }}><b className={`num ${h.d_elo > 0 ? 'c-green' : h.d_elo < 0 ? 'c-red' : 'muted'}`}>{h.friend ? t('друг') : sign(h.d_elo ?? 0)}</b>{h.stake ? <span className="xs muted">{money(h.stake)}</span> : null}</span>} />
      ))}
    </div>
    </>
  );
}

// кого позвать: друзья, рефералы и с кем были сделки или гонки (тот же список, что при переводе) — или ссылкой
function FriendChooser({ busy, stake, onPick, onLink }: { busy: boolean; stake: number; onPick: (u: any) => void; onLink: () => void }) {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { call('app_player', { action: 'friends' }).then((r) => setList(r.pick), () => setList([])); }, []);
  return (
    <div className="col g12">
      <div className="sm muted">{t('Ставка {m} у обоих, победитель забирает банк минус {n}%. Другу придёт сообщение в боте. Как только он примет — сразу выбор машин, подтверждать не нужно. Без ELO и опыта.', { m: money(stake), n: 5 })}</div>
      {list && !list.length && <div className="xs faint">{t('Добавьте друзей в их профилях — они появятся здесь для быстрого выбора.')}</div>}
      {!!list?.length && (
        <div className="card list">
          {list.map((u) => (
            <div key={u.id} className="li">
              <Avatar u={u} size={32} />
              <span className="grow"><b>{who(u)}</b>{u.username && <><br /><span className="xs muted">@{u.username}</span></>}</span>
              <button className="btn go s" disabled={busy} onClick={() => onPick(u)}><Swords size={14} /> {t('Вызвать')}</button>
            </div>
          ))}
        </div>
      )}
      <button className="btn w" disabled={busy} onClick={onLink}><Share2 size={16} /> {t('Позвать по ссылке')}</button>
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
      <div className="sm muted">{t('Отправьте ссылку другу. Когда он её примет, сразу начнётся выбор машин. Ставка {m} у обоих, без ELO и опыта. Ссылка действует 1 час.', { m: money(f.stake ?? 0) })}</div>
      <div className="pvp-link num">{f.link}</div>
      <div className="grid2">
        <button className="btn" onClick={copy}><Copy size={16} /> {t('Скопировать')}</button>
        <button className="btn go" onClick={share}><Share2 size={16} /> {t('Отправить')}</button>
      </div>
    </div>
  );
}
