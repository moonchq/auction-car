import { useCallback, useEffect, useState } from 'react';
import { call, clientId, errorText, haptic, toast } from '../tg';
import { money, who, RARITY, RARITIES, LEDGER, ago } from '../format';
import { CarArt, ContainerArt, Sheet, dropImageVersions } from '../components';
import { AppBar } from '../ui';
import { useApp } from '../App';

const LABELS: Record<string, string> = {
  min_bid: 'Аукцион: минимальная ставка', bid_extend_s: 'Аукцион: продление при поздней ставке, с',
  upgrade_edge_bps: 'Апгрейдер: комиссия, б.п. (1000 = 10 %)', upgrade_edge_vip_bps: '…для VIP', upgrade_max_ppm: 'Апгрейдер: макс. шанс, из 1 000 000', upgrade_min_ppm: 'Апгрейдер: мин. шанс, из 1 000 000', upgrade_max_items: 'Апгрейдер: машин в ставке',
  start_balance: 'Стартовый баланс', bet_step: 'Шаг ставки', auction_timer_s: 'Таймер контейнера, с', next_delay_s: 'Пауза между контейнерами, с',
  kick_after: 'Кик после N пропусков', max_players: 'Игроков в комнате', quick_sell_window_s: 'Окно быстрой продажи, с',
  chance_common: 'Шанс ⚪ обычной', chance_rare: 'Шанс 🔵 редкой', chance_epic: 'Шанс 🟣 эпической', chance_mythic: 'Шанс 🟡 легендарной', chance_mystic: 'Шанс 🔴 мистической',
  comm_quick_bps: 'Комиссия быстрой продажи, б.п.', comm_quick_vip_bps: '…для VIP', comm_state_bps: 'Комиссия продажи государству, б.п.', comm_state_vip_bps: '…для VIP',
  comm_player_bps: 'Комиссия продажи игроку, б.п.', comm_player_vip_bps: '…для VIP', comm_transfer_bps: 'Комиссия перевода, б.п.', comm_transfer_vip_bps: '…для VIP',
  daily_bonus: 'Бонус (раз в период)', daily_bonus_vip: 'Бонус VIP', bonus_period_s: 'Период бонуса, с (43200 = дважды в сутки)', bonus_tz_s: 'Часовой пояс бонуса, с от UTC (10800 → 09:00 / 21:00 GMT)', bonus_cap: 'Бонус только при балансе меньше', bonus_cap_vip: '…для VIP', vip_price: 'Цена VIP', garage_start: 'Гараж на старте', garage_max: 'Максимум гаража без VIP',
  garage_vip_bonus: 'Мест за VIP', ref_inviter: 'Бонус пригласившему', ref_invited: 'Бонус приглашённому', ref_first_purchase: 'За первую покупку друга',
  ref_epic_every: 'Эпик за каждые N друзей',
  pvp_fee_bps: '1 на 1: комиссия ставки, б.п. (1000 = 10%)', pvp_fee_vip_bps: '1 на 1: комиссия ставки VIP, б.п. (500 = 5%)', race_min_stake: 'Гонка: мин. ставка', race_max_stake: 'Гонка: макс. ставка', race_bot_win_bps: 'Гонка с ботом: выигрыш, б.п.', race_pvp_fee_bps: 'Гонка PvP: комиссия, б.п.',
  bp_price: 'Battle Pass: цена премиума', bp_xp_level: 'Battle Pass: опыта на уровень', bp_levels: 'Battle Pass: уровней', bp_season: 'Battle Pass: сезон',
  price_floor_pct: 'Цена контейнера: минимум, % базы', price_cap_pct: 'Цена контейнера: максимум, % базы', price_step_pct: 'Цена контейнера: шаг за раз, %', sale_offer_ttl_s: 'Срок предложения игроку, с', min_transfer: 'Минимальный перевод', shop_enabled: 'Магазин включён (1/0)',
};

async function resizeImage(file: File): Promise<{ mime: string; data: string }> {
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
  const k = Math.min(1, 720 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const out = c.toDataURL('image/jpeg', 0.82);
  return { mime: 'image/jpeg', data: out.split(',')[1] };
}

export function Admin() {
  const { pop: onBack, me } = useApp();
  const [tab, setTab] = useState('stats');
  // открыть по адресу #admin может любой, но без прав здесь пусто: все действия проверяет сервер
  if (!me?.user?.is_admin) return <><AppBar title="Cargoo" back={onBack} /><div className="page"><div className="card center muted">403</div></div></>;
  const tabs = [['stats', 'Обзор'], ['economy', 'Экономика'], ['feedback', 'Отзывы'], ['stars', 'Stars'], ['settings', 'Настройки'], ['cars', 'Машины'], ['containers', 'Контейнеры'], ['users', 'Игроки'], ['promo', 'Промо'], ['tasks', 'Задания'], ['lots', 'Магазин'], ['bp', 'Battle Pass'], ['rooms', 'Комнаты'], ['pvp', 'PvP']];
  return (
    <>
    <AppBar title="Админ-панель" back={onBack} />
    <div className="page">
      <div className="chips">{tabs.map(([k, l]) => <button key={k} className={`chip${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'stats' && <Stats />}
      {tab === 'settings' && <Settings />}
      {tab === 'economy' && <Economy />}
      {(tab === 'cars' || tab === 'containers') && <Catalog mode={tab} />}
      {tab === 'users' && <Users />}
      {tab === 'promo' && <Promo />}
      {tab === 'tasks' && <Tasks />}
      {tab === 'lots' && <Lots />}
      {tab === 'bp' && <BpSeasons />}
      {tab === 'feedback' && <Feedback />}
      {tab === 'stars' && <Stars />}
      {tab === 'rooms' && <Rooms />}
      {tab === 'pvp' && <PvpFlags />}
    </div>
    </>
  );
}

const adm = (input: any) => call('app_admin', { clientId: clientId(), ...input });
async function doAdm(input: any, ok = 'Сохранено') {
  try { const r = await adm(input); haptic('success'); toast(ok); return r; } catch (e) { haptic('error'); toast(errorText(e)); return null; }
}

const LANG_NAME: Record<string, string> = { ru: 'Русский', en: 'Английский', uk: 'Украинский', be: 'Белорусский', kk: 'Казахский', uz: 'Узбекский', tr: 'Турецкий', es: 'Испанский',
  pt: 'Португальский', de: 'Немецкий', fr: 'Французский', it: 'Итальянский', pl: 'Польский', ar: 'Арабский', fa: 'Персидский', hi: 'Хинди', id: 'Индонезийский',
  ms: 'Малайский', vi: 'Вьетнамский', zh: 'Китайский', ja: 'Японский', ko: 'Корейский', az: 'Азербайджанский', hy: 'Армянский', ka: 'Грузинский', ky: 'Киргизский',
  tg: 'Таджикский', ro: 'Румынский', nl: 'Нидерландский', cs: 'Чешский', he: 'Иврит', th: 'Тайский', '?': 'Неизвестно' };

function Stats() {
  const [s, setS] = useState<any>(null);
  useEffect(() => { adm({ action: 'stats' }).then(setS, (e) => toast(errorText(e))); }, []);
  if (!s) return <div className="hint">Загрузка…</div>;
  return (
    <>
      <div className="grid stats-grid">
        {[['Игроков', s.users], ['Активны за сутки', s.active_day], ['Денег у игроков', money(s.money)], ['Машин в гаражах', s.cars_owned],
          ['Открытых комнат', s.rooms_open], ['Контейнеров за сутки', s.auctions_day], ['Продано за сутки', `${s.won_day.n} · ${money(s.won_day.sum)}`]]
          .map(([l, v]) => <div key={String(l)} className="glass tile"><div className="hint small">{l}</div><b>{v}</b></div>)}
      </div>
      {s.languages?.length ? <div><h3>Языки Telegram</h3>
        <div className="hint small" style={{ margin: '-4px 0 8px' }}>Язык приложения Telegram у игроков — по нему видно, какие языки добавлять в игру. «?» — язык ещё не известен (обновится при следующем входе).</div>
        <div className="glass list">
          <div className="top-row small hint"><span className="grow">Язык</span><span style={{ width: 56, textAlign: 'right' }}>Игроков</span><span style={{ width: 56, textAlign: 'right' }}>За неделю</span><span style={{ width: 56, textAlign: 'right' }}>Сегодня</span><span style={{ width: 70, textAlign: 'right' }}>Выбрали RU/EN</span></div>
          {s.languages.map((l: any) => <div key={l.lang} className="top-row small"><span className="grow"><b>{LANG_NAME[l.lang.split('-')[0]] ?? l.lang}</b> <span className="hint">{l.lang}{l.premium ? ` · ⭐ ${l.premium}` : ''}</span></span>
            <b style={{ width: 56, textAlign: 'right' }}>{l.n}</b><span style={{ width: 56, textAlign: 'right' }}>+{l.new_week}</span><span style={{ width: 56, textAlign: 'right' }}>{l.active_day}</span><span className="hint" style={{ width: 70, textAlign: 'right' }}>{l.chose_ru}/{l.chose_en}</span></div>)}
        </div></div> : null}
      <div><h3>Журнал действий</h3>
        <div className="glass list">{s.log.map((l: any) => <div key={l.id} className="top-row small"><span className="grow" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{l.action} <span className="hint">{l.details}</span></span><span className="hint" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{who({ username: l.username })} · {ago(l.created_at)}</span></div>)}</div>
      </div>
    </>
  );
}

// Мониторинг экономики: денежная масса, эмиссия и стоки по группам операций, скорость накопления.
function Economy() {
  const [e, setE] = useState<any>(null);
  const [p, setP] = useState<'day' | 'week' | 'all'>('week');
  useEffect(() => { adm({ action: 'economy' }).then(setE, (er) => toast(errorText(er))); }, []);
  if (!e) return <div className="hint">Загрузка…</div>;
  const per = e[p];
  const card = (k: string, v: string, hint?: string) => <div className="eco-kv"><span className="small muted">{k}</span><b>{v}</b>{hint && <span className="small muted">{hint}</span>}</div>;
  return (
    <div className="col g12">
      <div className="glass eco-grid">
        {card('Денежная масса', money(e.supply.total), `${e.supply.players} игроков`)}
        {card('Средний баланс', money(e.supply.avg))}
        {card('Медиана', money(e.supply.median), `90% — до ${money(e.supply.p90)}`)}
        {card('Активных за 7 дней', String(e.supply.active7))}
        {card('Машин у игроков', String(e.garage.cars), `на ${money(e.garage.value)}`)}
        {card('Средняя машина', money(e.garage.avg))}
        {card('Аукционов за 7 дней', String(e.auctions7.n), `средний ${money(e.auctions7.avg)}`)}
        {card('Накопление', `${e.per_player_day >= 0 ? '+' : ''}${money(e.per_player_day)}`, 'на активного игрока в день')}
      </div>
      <div className="chips">{([['day', '24 часа'], ['week', '7 дней'], ['all', 'Всё время']] as const).map(([k, l]) => <button key={k} className={`chip${p === k ? ' on' : ''}`} onClick={() => setP(k)}>{l}</button>)}</div>
      <div className="glass list">
        <div className="set-row"><span className="grow">Создано</span><b className="c-green">+{money(per.created)}</b></div>
        <div className="set-row"><span className="grow">Выведено из игры</span><b className="c-red">−{money(per.removed)}</b></div>
        <div className="set-row"><span className="grow">Итог: масса {per.net >= 0 ? 'выросла' : 'уменьшилась'}</span><b className={per.net > 0 ? 'c-gold' : 'c-green'}>{per.net >= 0 ? '+' : '−'}{money(Math.abs(per.net))}</b></div>
        {per.created > 0 && <div className="hint small">Стоки покрывают {Math.round((per.removed / per.created) * 100)}% эмиссии{per.removed < per.created * 0.7 ? ' — денег становится заметно больше, проверьте бонусы и продажи государству' : ''}</div>}
      </div>
      <div className="glass list">
        {per.groups.map((g: any) => (
          <div key={g.group} className="set-row">
            <span className="grow small">{g.group}<br /><span className="muted">{g.kinds.map((k: any) => `${LEDGER[k.kind] ?? k.kind}: ${money(k.sum)}`).join(' · ')}</span></span>
            <b className={g.sum >= 0 ? 'c-green' : 'c-red'}>{g.sum >= 0 ? '+' : '−'}{money(Math.abs(g.sum))}</b>
          </div>
        ))}
      </div>
      <div className="glass list">
        <div className="set-head"><b>Самые богатые</b></div>
        {e.top.map((u: any) => <div key={u.id} className="set-row"><span className="grow small">{who(u)} · {u.id}</span><b>{money(u.balance)}</b></div>)}
      </div>
    </div>
  );
}

// Группы настроек: одна таблица settings на сервере — её читают и бот, и Mini App, и триггеры базы.
const GROUPS: [string, RegExp][] = [
  ['Аукционы', /^(bet_step|min_bid|bid_extend_s|auction_timer_s|next_delay_s|kick_after|max_players)$/],
  ['Контейнеры', /^(chance_|price_)/],
  ['Экономика', /^(start_balance|comm_|quick_sell|vip_|sale_offer|min_transfer|shop_enabled)/],
  ['Бонусы и рефералы', /^(daily_bonus|bonus_|ref_)/],
  ['Гараж', /^garage_/],
  ['Гонки', /^race_/],
  ['Апгрейдер', /^upgrade_/],
  ['Battle Pass', /^bp_/],
];
const groupOf = (k: string) => GROUPS.find(([, re]) => re.test(k))?.[0] ?? 'Прочее';

function Settings() {
  const [s, setS] = useState<any>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [hist, setHist] = useState<any[] | null>(null);
  const [open, setOpen] = useState<string>('Аукционы');
  const load = () => adm({ action: 'settings' }).then(setS, (e) => toast(errorText(e)));
  const loadHist = () => adm({ action: 'settings_history' }).then((r: any) => setHist(r.history), () => {});
  useEffect(() => { load(); loadHist(); }, []);
  if (!s) return <div className="hint">Загрузка…</div>;
  const save = async (k: string) => {
    const v = Number(edit[k]), old = Number(s.values[k] ?? 0);
    // крупное изменение (в 3+ раза или до нуля) — переспросить
    if ((v === 0 && old !== 0) || (old > 0 && (v / old >= 3 || v / old <= 1 / 3))) {
      if (!window.confirm(`${LABELS[k] ?? k}: ${old} → ${v}. Это сильное изменение, применить для всей игры?`)) return;
    }
    if (await doAdm({ action: 'set', k, v })) { s.values[k] = v; const e2 = { ...edit }; delete e2[k]; setEdit(e2); toast('Сохранено — действует в боте и Mini App'); loadHist(); }
  };
  const groups = [...GROUPS.map(([g]) => g), 'Прочее'].map((g) => [g, s.keys.filter((k: string) => groupOf(k) === g)] as [string, string[]]).filter(([, l]) => l.length);
  return (
    <div className="col g12">
      <div className="hint small">Настройки общие для бота, Mini App и сервера: новое значение применяется сразу (в течение 5 с). Длительность уже идущего контейнера не меняется — продление и шаг берутся на момент ставки. 1 б.п. = 0,01%.</div>
      {groups.map(([g, keys]) => (
        <div key={g} className="glass list">
          <button className="set-head" onClick={() => setOpen(open === g ? '' : g)}><b className="grow">{g}</b><span className="small muted">{keys.length} · {open === g ? '▲' : '▼'}</span></button>
          {open === g && keys.map((k: string) => (
            <div key={k} className="set-row">
              <span className="grow small">{LABELS[k] ?? k}</span>
              <input className="field mini" inputMode="numeric" value={edit[k] ?? String(s.values[k] ?? '')} onChange={(e) => setEdit({ ...edit, [k]: e.target.value.replace(/\D/g, '') })} />
              {edit[k] != null && edit[k] !== String(s.values[k]) && <button className="btn small primary" onClick={() => save(k)}>✓</button>}
            </div>
          ))}
        </div>
      ))}
      <div className="glass list">
        <div className="set-head"><b className="grow">Журнал изменений</b></div>
        {!hist?.length && <div className="hint small">Пока ничего не меняли</div>}
        {hist?.map((h) => (
          <div key={h.id} className="set-row">
            <span className="grow small">{LABELS[h.k] ?? h.k}: {h.old ?? '—'} → <b>{h.v}</b><br /><span className="muted">{who(h)} · {ago(h.created_at)}{h.revert_of ? ' · откат' : ''}</span></span>
            {h.old != null && <button className="btn small" onClick={async () => { if (!window.confirm(`Вернуть ${LABELS[h.k] ?? h.k} = ${h.old}?`)) return; if (await doAdm({ action: 'settings_revert', id: h.id })) { toast('Откатили'); load(); loadHist(); } }}>Откатить</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Catalog({ mode }: { mode: string }) {
  const [c, setC] = useState<any>(null);
  const [car, setCar] = useState<any>(null);
  const [ct, setCt] = useState<any>(null);
  const [pool, setPool] = useState<Record<number, number>>({});
  const load = useCallback(() => adm({ action: 'catalog' }).then(setC, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  if (!c) return <div className="hint">Загрузка…</div>;

  const upload = async (kind: string, id: number, file?: File | null) => {
    if (!file || !id) return;
    try {
      const img = await resizeImage(file);
      if (await doAdm({ action: 'image', kind, id, ...img }, 'Фото загружено')) { dropImageVersions(); load(); }
    } catch { toast('Не удалось прочитать фото'); }
  };
  const editCt = (x: any) => {
    setCt({ ...x });
    setPool(Object.fromEntries(c.pools.filter((p: any) => p.container_id === x.id).map((p: any) => [p.car_id, p.weight])));
  };

  if (mode === 'cars') return (
    <>
      <button className="btn primary wide" onClick={() => setCar({ name: '', rarity: 'common', max_speed: 200, accel_x100: 900, power: 150, handling: 60, reliability: 80, price: 3000, body: 'sedan', color: '#888888', is_active: 1, factory: 3 })}>+ Новая машина</button>
      <div className="glass list">
        {c.cars.map((x: any) => (
          <button key={x.id} className="top-row btn-reset" onClick={() => setCar({ ...x })}>
            <span>{RARITY[x.rarity]?.icon}</span><span className="grow">{x.exclusive ? '💎 ' : ''}{x.name}{x.is_active ? '' : ' (выкл)'}<span className="hint small"> №{String(x.code ?? x.id).padStart(3, '0')}{x.edition ? ` · ${x.issued}/${x.edition}` : ''}</span></span><b>{money(x.price)}</b>
          </button>
        ))}
      </div>
      <Sheet open={!!car} onClose={() => setCar(null)} title={car?.id ? `Машина №${String(car.code ?? car.id).padStart(3, '0')}` : 'Новая машина'}>
        {car && <CarForm car={car} setCar={setCar} c={c} upload={upload} onSaved={() => { setCar(null); load(); }} />}
      </Sheet>
    </>
  );

  return (
    <>
      <button className="btn primary wide" onClick={() => editCt({ name: '', price: 5000, emoji: '📦', is_enabled: 1 })}>+ Новый контейнер</button>
      {c.containers.map((x: any) => (
        <button key={x.id} className="glass row-card btn-reset" onClick={() => editCt(x)}>
          <ContainerArt c={x} size={40} />
          <div className="grow"><b>{x.name}{x.is_enabled ? '' : ' (выкл)'}</b><div className="hint small">старт {money(x.price)} · машин: {c.pools.filter((p: any) => p.container_id === x.id).length}</div></div>
        </button>
      ))}
      <Sheet open={!!ct} onClose={() => setCt(null)} title={ct?.id ? 'Контейнер' : 'Новый контейнер'}>
        {ct && (
          <div className="form">
            {ct.id && <label className="btn ghost wide">📷 Загрузить фото<input type="file" accept="image/*" hidden onChange={(e) => upload('container', ct.id, e.target.files?.[0])} /></label>}
            <F label="Название" v={ct.name} on={(v) => setCt({ ...ct, name: v })} />
            <F label="Страна" v={ct.country ?? ''} on={(v) => setCt({ ...ct, country: v })} />
            <F label="Эмодзи" v={ct.emoji ?? ''} on={(v) => setCt({ ...ct, emoji: v })} />
            <div className="chips">{[['us', 'США'], ['ru', 'Россия'], ['jp', 'Япония'], ['cn', 'Китай'], ['de', 'Германия'], ['fr', 'Франция'], ['it', 'Италия'], ['uk', 'Великобритания'], ['world', 'Мир']].map(([f, l]) => (
              <button key={f} className={`chip${ct.flag === f ? ' on' : ''}`} onClick={() => setCt({ ...ct, flag: f })}>{l}</button>))}</div>
            <F label="Стартовая цена" v={ct.price} num on={(v) => setCt({ ...ct, price: v })} />
            <div className="hint small">Свои шансы (пусто — общие из настроек):</div>
            {RARITIES.map((r) => <F key={r} label={`${RARITY[r].icon} ${RARITY[r].name}`} v={ct['chance_' + r] ?? ''} num on={(v) => setCt({ ...ct, ['chance_' + r]: v === '' ? null : v })} />)}
            <label className="frow"><span>Включён</span><input type="checkbox" checked={ct.is_enabled !== 0} onChange={(e) => setCt({ ...ct, is_enabled: e.target.checked ? 1 : 0 })} /></label>
            <div className="hint small">Машины в контейнере (вес внутри своей редкости):</div>
            <div className="list">
              {c.cars.map((x: any) => (
                <div key={x.id} className="set-row">
                  <input type="checkbox" checked={pool[x.id] != null} onChange={(e) => { const p = { ...pool }; if (e.target.checked) p[x.id] = 1; else delete p[x.id]; setPool(p); }} />
                  <span className="grow small">{RARITY[x.rarity]?.icon} {x.name}</span>
                  {pool[x.id] != null && <input className="field mini" inputMode="numeric" value={pool[x.id]} onChange={(e) => setPool({ ...pool, [x.id]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />}
                </div>
              ))}
            </div>
            <button className="btn primary wide" onClick={async () => {
              if (await doAdm({ action: 'save_container', container: ct, pool: Object.entries(pool).map(([car_id, weight]) => ({ car_id: Number(car_id), weight })) })) { setCt(null); load(); }
            }}>Сохранить</button>
          </div>
        )}
      </Sheet>
    </>
  );
}

const BODIES: [string, string][] = [['sedan', 'Седан'], ['hatch', 'Хэтчбек'], ['wagon', 'Универсал'], ['coupe', 'Купе'], ['roadster', 'Родстер'], ['super', 'Суперкар'], ['suv', 'Внедорожник'], ['van', 'Минивэн']];
// машина целиком: фото (можно выбрать до сохранения — загрузится сразу после), все характеристики, редкость, кузов,
// цвет в гонке, заводские данные, эксклюзив и тираж, в каких контейнерах выпадает и с каким весом
function CarForm({ car, setCar, c, upload, onSaved }: { car: any; setCar: (x: any) => void; c: any; upload: (kind: string, id: number, file?: File | null) => Promise<void>; onSaved: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pools, setPools] = useState<Record<number, number>>(() => Object.fromEntries(c.pools.filter((p: any) => car.id && p.car_id === car.id).map((p: any) => [p.container_id, p.weight])));
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const set = (k: string) => (v: any) => setCar({ ...car, [k]: v });
  const hasPhoto = !!car.id && c.images.some((i: any) => i.kind === 'car' && i.ref_id === car.id);
  const countries = [...new Set(c.cars.map((x: any) => x.country).filter(Boolean))].sort() as string[];
  const fac = car.factory ?? 0;
  const pick = (f?: File | null) => { if (!f) return; setFile(f); setPreview(URL.createObjectURL(f)); };
  const errs = [
    !String(car.name ?? '').trim() && 'название',
    !(car.price > 0) && 'цена',
    !(car.max_speed >= 1 && car.max_speed <= 600) && 'скорость 1–600',
    !(car.accel_x100 >= 50 && car.accel_x100 <= 5000) && 'разгон 50–5000',
    !(car.power >= 1 && car.power <= 3000) && 'мощность 1–3000',
    !(car.handling >= 0 && car.handling <= 100) && 'управляемость 0–100',
    !(car.reliability >= 0 && car.reliability <= 100) && 'надёжность 0–100',
  ].filter(Boolean) as string[];
  const save = async () => {
    if (errs.length) { toast('Проверьте: ' + errs.join(', ')); return; }
    setBusy(true);
    const r: any = await doAdm({ action: 'save_car', car, pools: Object.entries(pools).map(([k, w]) => ({ container_id: Number(k), weight: w || 1 })) });
    if (r?.id && file) await upload('car', r.id, file);
    setBusy(false);
    if (r) onSaved();
  };
  return (
    <div className="form">
      {preview ? <div className="car-photo" style={{ height: 120, backgroundImage: `url(${preview})` }} /> : <CarArt car={car} height={120} />}
      <div className="grid2">
        <label className="btn ghost">📷 {hasPhoto || file ? 'Заменить фото' : 'Загрузить фото'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={(e) => (car.id ? upload('car', car.id, e.target.files?.[0]) : pick(e.target.files?.[0]))} /></label>
        {hasPhoto ? <button className="btn ghost" onClick={async () => { if (window.confirm('Убрать фото? Вернётся рисунок машины.') && await doAdm({ action: 'delete_image', kind: 'car', id: car.id }, 'Фото убрано')) { dropImageVersions(); onSaved(); } }}>🗑 Убрать фото</button>
          : file ? <button className="btn ghost" onClick={() => { setFile(null); setPreview(null); }}>✕ Не загружать</button> : <span />}
      </div>
      {!car.id && file && <div className="hint small">Фото загрузится сразу после сохранения машины.</div>}
      <div className="hint small">Фото — JPEG, PNG или WebP; уменьшается до 720 px. Без фото показывается рисунок по кузову и цвету.</div>

      <b className="small">Основное</b>
      <F label="Название" v={car.name} on={set('name')} />
      <label className="frow"><span>Страна</span>
        <input className="field" list="car-countries" value={car.country ?? ''} onChange={(e) => set('country')(e.target.value)} />
        <datalist id="car-countries">{countries.map((x) => <option key={x} value={x} />)}</datalist>
      </label>
      <div className="chips">{RARITIES.map((r) => <button key={r} className={`chip${car.rarity === r ? ' on' : ''}`} onClick={() => set('rarity')(r)}>{RARITY[r].icon} {RARITY[r].name}</button>)}</div>
      <div className="chips">{BODIES.map(([b, l]) => <button key={b} className={`chip${car.body === b ? ' on' : ''}`} onClick={() => set('body')(b)}>{l}</button>)}</div>
      <F label="Цена, $" v={car.price} num on={set('price')} />

      <b className="small">Характеристики</b>
      <F label="Скорость, км/ч (1–600)" v={car.max_speed} num on={set('max_speed')} />
      <F label="Разгон 0–100 ×100 (450 = 4,5 с)" v={car.accel_x100} num on={set('accel_x100')} />
      <F label="Мощность, л.с. (1–3000)" v={car.power} num on={set('power')} />
      <F label="Управляемость 0–100" v={car.handling} num on={set('handling')} />
      <F label="Надёжность 0–100" v={car.reliability} num on={set('reliability')} />
      <label className="frow"><span>Скорость — заводская</span><input type="checkbox" checked={!!(fac & 1)} onChange={(e) => set('factory')(e.target.checked ? fac | 1 : fac & ~1)} /></label>
      <label className="frow"><span>Разгон — заводской</span><input type="checkbox" checked={!!(fac & 2)} onChange={(e) => set('factory')(e.target.checked ? fac | 2 : fac & ~2)} /></label>
      <div className="hint small">Не заводское значение показывается игрокам со знаком «≈».</div>
      <label className="frow"><span>Цвет (в гонке и на рисунке)</span><input type="color" value={car.color ?? '#888888'} onChange={(e) => set('color')(e.target.value)} /></label>

      <b className="small">Выпадение</b>
      <label className="frow"><span>Активна (выпадает)</span><input type="checkbox" checked={car.is_active !== 0} onChange={(e) => set('is_active')(e.target.checked ? 1 : 0)} /></label>
      <button className={`btn wide ${car.exclusive ? 'excl-on' : 'ghost'}`} onClick={() => setCar({ ...car, exclusive: car.exclusive ? 0 : 1 })}>
        💎 Эксклюзив: {car.exclusive ? 'ВКЛ' : 'выкл'}
      </button>
      {!!car.exclusive && <F label="Тираж, шт. (пусто — без ограничения)" v={car.edition ?? ''} num on={(v) => set('edition')(v === '' ? null : v)} />}
      {!!car.exclusive && car.id && <div className="hint small">Выдано: {car.issued ?? 0}{car.edition ? ` из ${car.edition} — когда тираж закончится, машина перестанет выпадать` : ''}</div>}
      <div className="hint small">Контейнеры, в которых выпадает машина. Вес — шанс среди машин той же редкости в контейнере (1 — обычный).</div>
      <div className="glass list">
        {c.containers.map((k: any) => {
          const on = pools[k.id] != null;
          return (
            <div key={k.id} className="set-row">
              <label className="grow small row g6"><input type="checkbox" checked={on} onChange={(e) => { const p = { ...pools }; if (e.target.checked) p[k.id] = 1; else delete p[k.id]; setPools(p); }} /> {k.emoji} {k.name}</label>
              {on && <input className="field mini" inputMode="numeric" value={pools[k.id]} onChange={(e) => setPools({ ...pools, [k.id]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />}
            </div>
          );
        })}
      </div>
      <button className="btn primary wide" disabled={busy} onClick={save}>{busy ? 'Сохраняем…' : car.id ? 'Сохранить' : 'Добавить машину'}</button>
    </div>
  );
}

function F({ label, v, on, num }: { label: string; v: any; on: (v: any) => void; num?: boolean }) {
  return (
    <label className="frow"><span>{label}</span>
      <input className="field" inputMode={num ? 'numeric' : undefined} value={v ?? ''} onChange={(e) => on(num ? (e.target.value === '' ? '' : Number(e.target.value.replace(/\D/g, ''))) : e.target.value)} />
    </label>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const [list, setList] = useState<any[]>([]);
  const [u, setU] = useState<any>(null);
  const [delta, setDelta] = useState('');
  const [catalog, setCatalog] = useState<any>(null);
  const search = useCallback(() => adm({ action: 'users', q }).then((r) => setList(r.list), (e) => toast(errorText(e))), [q]);
  useEffect(() => { search(); adm({ action: 'catalog' }).then(setCatalog, () => {}); }, []); // eslint-disable-line
  const open = (id: number) => adm({ action: 'user', id }).then(setU, (e) => toast(errorText(e)));
  return (
    <>
      <div className="glass row-card">
        <input className="field grow" placeholder="ID, @username или имя" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        <button className="btn primary" onClick={search}>Найти</button>
      </div>
      <div className="glass list">
        {list.map((x) => (
          <button key={x.id} className="top-row btn-reset" onClick={() => open(x.id)}>
            <span className="grow">{who(x)} {x.is_vip ? '👑' : ''}{x.is_banned ? ' ⛔' : ''}{x.is_admin ? ' 🛠' : ''}<div className="hint small">{x.id}</div></span><b>{money(x.balance)}</b>
          </button>
        ))}
      </div>
      <Sheet open={!!u} onClose={() => setU(null)} title={u ? who(u.user) : ''}>
        {u && (
          <div className="form">
            <div className="hint small">ID {u.user.id} · баланс {money(u.user.balance)} · гараж {u.cars.length}/{u.user.garage_capacity}</div>
            <div className="row-gap">
              <input className="field grow" inputMode="numeric" placeholder="+/- сумма" value={delta} onChange={(e) => setDelta(e.target.value.replace(/[^\d-]/g, ''))} />
              <button className="btn primary" onClick={async () => { if (await doAdm({ action: 'adjust', id: u.user.id, delta: Number(delta), reason: 'админка' })) { setDelta(''); open(u.user.id); } }}>Изменить баланс</button>
            </div>
            <div className="row-gap">
              <button className="btn" onClick={async () => { await doAdm({ action: 'vip', id: u.user.id, grant: !u.user.is_vip }); open(u.user.id); }}>{u.user.is_vip ? 'Снять VIP' : 'Выдать VIP'}</button>
              <button className="btn" onClick={async () => { await doAdm({ action: 'ban', id: u.user.id, ban: !u.user.is_banned, reason: 'админка' }); open(u.user.id); }}>{u.user.is_banned ? 'Разбанить' : 'Забанить'}</button>
              <button className="btn" onClick={async () => { await doAdm({ action: 'set_admin', to: String(u.user.id), admin: !u.user.is_admin }); open(u.user.id); }}>{u.user.is_admin ? 'Снять админа' : 'Сделать админом'}</button>
            </div>
            {!u.user.is_admin && (
              <div className="row-gap">
                <button className="btn danger" onClick={async () => {
                  const ok = window.prompt('Удалить аккаунт по запросу игрока? Машины, деньги, прогресс, друзья, настройки и обращения удалятся безвозвратно; платежи и журнал денег останутся обезличенными. Напишите УДАЛИТЬ:');
                  if (ok?.trim().toUpperCase() !== 'УДАЛИТЬ') return;
                  if (await doAdm({ action: 'delete_user', id: u.user.id, confirm: 'DELETE' }, 'Аккаунт удалён')) { setU(null); }
                }}>Удалить аккаунт (по запросу)</button>
              </div>
            )}
            {catalog && (
              <div className="row-gap">
                <select className="field grow" id="give-car">{catalog.cars.map((x: any) => <option key={x.id} value={x.id}>{RARITY[x.rarity]?.icon} {x.name}</option>)}</select>
                <button className="btn" onClick={async () => { const v = (document.getElementById('give-car') as HTMLSelectElement).value; await doAdm({ action: 'give_car', id: u.user.id, car_id: Number(v) }, 'Машина выдана'); open(u.user.id); }}>Выдать машину</button>
              </div>
            )}
            {catalog && (
              <div className="row-gap">
                <select className="field grow" id="give-ct">{catalog.containers.map((x: any) => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}</select>
                <button className="btn" onClick={async () => { const v = (document.getElementById('give-ct') as HTMLSelectElement).value; await doAdm({ action: 'give_container', id: u.user.id, container_id: Number(v), qty: 1 }, 'Контейнер выдан'); }}>Выдать контейнер</button>
              </div>
            )}
            <h3>Машины</h3>
            <div className="list">{u.cars.map((x: any) => <div key={x.id} className="top-row small"><span className="grow">{RARITY[x.rarity]?.icon} {x.name}</span><b>{money(x.price)}</b></div>)}</div>
            <h3>Операции</h3>
            <div className="list">{u.ledger.map((x: any, i: number) => <div key={i} className="top-row small"><span className="grow">{LEDGER[x.kind] ?? x.kind}<span className="hint"> · {ago(x.created_at)}</span></span><b className={x.delta > 0 ? 'up' : 'down'}>{money(x.delta)}</b></div>)}</div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Promo() {
  const [list, setList] = useState<any[]>([]);
  const [p, setP] = useState<any>({ code: '', money: 1000, container_id: '', container_qty: 0, vip: false, max_uses: 100, days: 30 });
  const load = useCallback(() => adm({ action: 'promos' }).then((r) => setList(r.list), (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <div className="glass form">
        <F label="Код" v={p.code} on={(v) => setP({ ...p, code: String(v).toUpperCase() })} />
        <F label="Деньги" v={p.money} num on={(v) => setP({ ...p, money: v })} />
        <F label="ID контейнера" v={p.container_id} num on={(v) => setP({ ...p, container_id: v })} />
        <F label="Сколько контейнеров" v={p.container_qty} num on={(v) => setP({ ...p, container_qty: v })} />
        <F label="Активаций (пусто — без лимита)" v={p.max_uses} num on={(v) => setP({ ...p, max_uses: v })} />
        <F label="Действует дней (пусто — бессрочно)" v={p.days} num on={(v) => setP({ ...p, days: v })} />
        <label className="frow"><span>Выдаёт VIP</span><input type="checkbox" checked={p.vip} onChange={(e) => setP({ ...p, vip: e.target.checked })} /></label>
        <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'save_promo', promo: p }, 'Промокод создан')) load(); }}>Создать</button>
      </div>
      <div className="glass list">
        {list.map((x) => (
          <div key={x.code} className="top-row">
            <span className="grow"><b>{x.code}</b>{x.is_active ? '' : ' (выкл)'}<div className="hint small">{x.money ? money(x.money) : ''} {x.container_qty ? `📦×${x.container_qty}` : ''} {x.vip ? '👑' : ''} · {x.uses}/{x.max_uses ?? '∞'}</div></span>
            <button className="btn small ghost" onClick={async () => { await doAdm({ action: 'toggle_promo', code: x.code, active: !x.is_active }); load(); }}>{x.is_active ? 'Выкл' : 'Вкл'}</button>
          </div>
        ))}
      </div>
    </>
  );
}

const TASK_KIND: Record<string, string> = { channel: '📣 Подписка на канал', bot: '🤖 Запустить бота', link: '🔗 Открыть ссылку', refs: '👥 Пригласить друзей' };
function Tasks() {
  const [list, setList] = useState<any[]>([]);
  const [x, setX] = useState<any>(null);
  const load = useCallback(() => adm({ action: 'tasks' }).then((r) => setList(r.list), (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <button className="btn primary wide" onClick={() => setX({ kind: 'channel', title: '', title_en: '', url: '', chat: '', reward: 5000, target: 3, max_claims: '', sort: 0, is_active: 1 })}>+ Новое задание</button>
      <div className="hint small">Канал: бот должен быть админом канала — иначе подписку не проверить. Бот и ссылка проверить нельзя: награда через несколько секунд после открытия. Друзья — считаются все приглашённые игроком.</div>
      <div className="glass list">
        {list.map((t) => (
          <div key={t.id} className="top-row">
            <button className="grow btn-reset" style={{ textAlign: 'left' }} onClick={() => setX({ ...t, max_claims: t.max_claims ?? '' })}>
              <b>{t.title}</b>{t.is_active ? '' : ' (выкл)'}
              <div className="hint small">{TASK_KIND[t.kind]} · {money(t.reward)} · выполнили {t.claims}{t.max_claims ? `/${t.max_claims}` : ''}</div>
            </button>
            <button className="btn small ghost" onClick={async () => { await doAdm({ action: 'toggle_task', id: t.id, active: !t.is_active }); load(); }}>{t.is_active ? 'Выкл' : 'Вкл'}</button>
          </div>
        ))}
      </div>
      <Sheet open={!!x} onClose={() => setX(null)} title={x?.id ? 'Задание' : 'Новое задание'}>
        {x && (
          <div className="form">
            <label className="frow"><span>Вид</span>
              <select className="field" value={x.kind} onChange={(e) => setX({ ...x, kind: e.target.value })}>
                {Object.entries(TASK_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <F label="Название (рус.)" v={x.title} on={(v) => setX({ ...x, title: v })} />
            <F label="Название (англ., необязательно)" v={x.title_en ?? ''} on={(v) => setX({ ...x, title_en: v })} />
            {x.kind !== 'refs' && <F label="Ссылка (https://… или @username)" v={x.url ?? ''} on={(v) => setX({ ...x, url: v })} />}
            {x.kind === 'channel' && <F label="Канал для проверки (@username или -100…; пусто — из ссылки)" v={x.chat ?? ''} on={(v) => setX({ ...x, chat: v })} />}
            {x.kind === 'refs' && <F label="Сколько друзей пригласить" v={x.target} num on={(v) => setX({ ...x, target: v })} />}
            <F label="Награда, $" v={x.reward} num on={(v) => setX({ ...x, reward: v })} />
            <F label="Сколько наград всего (пусто — без лимита)" v={x.max_claims} num on={(v) => setX({ ...x, max_claims: v })} />
            <F label="Порядок (меньше — выше)" v={x.sort} num on={(v) => setX({ ...x, sort: v })} />
            <label className="frow"><span>Включено</span><input type="checkbox" checked={!!x.is_active} onChange={(e) => setX({ ...x, is_active: e.target.checked ? 1 : 0 })} /></label>
            <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'save_task', task: x }, 'Задание сохранено')) { setX(null); load(); } }}>Сохранить</button>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Lots() {
  const [list, setList] = useState<any[]>([]);
  const [l, setL] = useState<any>(null);
  const load = useCallback(() => adm({ action: 'lots' }).then((r) => setList(r.list), (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <button className="btn primary wide" onClick={() => setL({ title: '', price: 10000, money: 0, container_id: '', container_qty: 1, vip: false, is_available: 1, sort: 0 })}>+ Новый лот</button>
      <div className="glass list">
        {list.map((x) => <button key={x.id} className="top-row btn-reset" onClick={() => setL({ ...x, vip: !!x.vip })}><span className="grow">{x.title}{x.is_available ? '' : ' (скрыт)'}</span><b>{money(x.price)}</b></button>)}
      </div>
      <Sheet open={!!l} onClose={() => setL(null)} title="Лот магазина">
        {l && (
          <div className="form">
            <F label="Название" v={l.title} on={(v) => setL({ ...l, title: v })} />
            <F label="Описание" v={l.description ?? ''} on={(v) => setL({ ...l, description: v })} />
            <F label="Цена" v={l.price} num on={(v) => setL({ ...l, price: v })} />
            <F label="Деньги в лоте" v={l.money} num on={(v) => setL({ ...l, money: v })} />
            <F label="ID контейнера" v={l.container_id ?? ''} num on={(v) => setL({ ...l, container_id: v })} />
            <F label="Сколько контейнеров" v={l.container_qty} num on={(v) => setL({ ...l, container_qty: v })} />
            <F label="ID машины" v={l.car_id ?? ''} num on={(v) => setL({ ...l, car_id: v })} />
            <F label="Лимит на игрока" v={l.per_user_limit ?? ''} num on={(v) => setL({ ...l, per_user_limit: v })} />
            <F label="Порядок" v={l.sort} num on={(v) => setL({ ...l, sort: v })} />
            <label className="frow"><span>Выдаёт VIP</span><input type="checkbox" checked={!!l.vip} onChange={(e) => setL({ ...l, vip: e.target.checked })} /></label>
            <label className="frow"><span>В продаже</span><input type="checkbox" checked={l.is_available !== 0} onChange={(e) => setL({ ...l, is_available: e.target.checked ? 1 : 0 })} /></label>
            <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'save_lot', lot: l })) { setL(null); load(); } }}>Сохранить</button>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Rooms() {
  const [list, setList] = useState<any[]>([]);
  const load = useCallback(() => adm({ action: 'rooms' }).then((r) => setList(r.list), (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="glass list">
      {!list.length && <div className="hint">Открытых комнат нет</div>}
      {list.map((r) => (
        <div key={r.id} className="top-row">
          <span className="grow">№{r.number} · {r.scope === 'group' ? 'группа' : 'общая'}<div className="hint small">{r.players} игроков{r.bid ? ` · ставка ${money(r.bid)}` : ''}{r.stop_requested ? ' · остановка' : ''}</div></span>
          {r.bid != null && <button className="btn small ghost" onClick={async () => { await doAdm({ action: 'cancel_auction', roomId: r.id }, 'Контейнер отменён, ставка возвращена'); load(); }}>Отменить</button>}
          <button className="btn small ghost" onClick={async () => { await doAdm({ action: 'stop_room', roomId: r.id }, 'Комната остановится'); load(); }}>Стоп</button>
        </div>
      ))}
    </div>
  );
}

const KINDS: [string, string][] = [['money', 'Деньги'], ['container', 'Контейнер (ID)'], ['xp', 'Опыт 1 на 1 (XP)'], ['car', 'Случайная (1 редкая · 2 эпическая)'], ['model', 'Конкретная машина (ID)']];
function BpSeasons() {
  const [d, setD] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [lv, setLv] = useState<any>(null);
  const load = useCallback(() => adm({ action: 'bp_seasons' }).then(setD, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="hint">Загрузка…</div>;
  const cur = d.current;
  const daysLeft = cur ? Math.max(0, Math.ceil((cur.ends_at - d.now) / 86400)) : 0;
  const cname = (id: number) => d.containers.find((c: any) => c.id === id)?.name ?? `#${id}`;
  const carName = (id: number) => d.cars.find((c: any) => c.id === id)?.name ?? `#${id}`;
  const rw = (k: string, v: number) => k === 'money' ? money(v) : k === 'container' ? `📦 ${cname(v)}` : k === 'xp' ? `+${v} XP` : k === 'skill' ? `навык +${v}` : k === 'model' ? `🚗 ${carName(v)}` : `🚗 ${['', 'редкая', 'эпик', 'легенд'][v]}`;

  return (
    <>
      <div className="glass list">
        {cur ? <div className="top-row"><span className="grow"><b>{cur.name}</b><div className="hint small">идёт · осталось {daysLeft} дн. · {cur.levels} ур. · премиум {money(cur.price)}</div></span>
          <button className="btn small ghost" onClick={async () => { if (confirm('Завершить сезон сейчас?') && await doAdm({ action: 'bp_end', season: cur.id }, 'Сезон завершён')) load(); }}>Завершить</button></div>
          : <div className="hint">Сезон сейчас не идёт</div>}
      </div>
      {cur && (
        <div><h3>Машины сезона</h3>
          <div className="hint small">Выдаются сразу при покупке. За премиум — до эпической, легендарная — только за делюкс.</div>
          {([['premium', 'За премиум', cur.prem_car_id, (c: any) => c.rarity !== 'mythic'], ['deluxe', 'За делюкс', cur.dx_car_id, (c: any) => c.rarity === 'mythic']] as const).map(([track, label, val, ok]) => (
            <label key={track} className="frow"><span>{label}</span>
              <select className="field" value={val ?? ''} onChange={async (e) => { if (await doAdm({ action: 'bp_car', season: cur.id, track, car_id: e.target.value ? Number(e.target.value) : null }, 'Машина сезона сохранена')) load(); }}>
                <option value="">— без машины —</option>
                {d.cars.filter(ok).map((c: any) => <option key={c.id} value={c.id}>{RARITY[c.rarity]?.icon} {c.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      <button className="btn primary wide" onClick={() => setForm({ name: `Сезон ${(d.seasons[0]?.id ?? 0) + 1}`, days: 21, price: cur?.price ?? 150000, levels: 14, xp_level: cur?.xp_level ?? 1000 })}>+ Новый сезон (21 день)</button>
      {cur && <div><h3>Награды текущего сезона</h3>
        <div className="glass list">{d.levels.map((l: any) => (
          <button key={l.level} className="top-row btn-reset small" onClick={() => setLv({ ...l, track: 'free', kind: l.free_kind, value: l.free_value })}>
            <b style={{ width: 24 }}>{l.level}</b><span className="grow">{rw(l.free_kind, l.free_value)}</span><span className="c-gold">{rw(l.prem_kind, l.prem_value)}</span>
          </button>))}</div></div>}
      <div><h3>История</h3>
        <div className="glass list">{d.seasons.map((x: any) => <div key={x.id} className="top-row small"><span className="grow">{x.name}</span><span className="hint">{new Date(x.starts_at * 1000).toLocaleDateString('ru-RU')} — {new Date(x.ends_at * 1000).toLocaleDateString('ru-RU')}</span></div>)}</div>
      </div>
      <Sheet open={!!form} onClose={() => setForm(null)} title="Новый сезон">
        {form && (
          <div className="form">
            <div className="hint small">Текущий сезон завершится, награды скопируются из него — потом их можно поменять.</div>
            <F label="Название" v={form.name} on={(v) => setForm({ ...form, name: v })} />
            <F label="Длительность, дней" v={form.days} num on={(v) => setForm({ ...form, days: v })} />
            <F label="Цена премиума" v={form.price} num on={(v) => setForm({ ...form, price: v })} />
            <F label="Уровней" v={form.levels} num on={(v) => setForm({ ...form, levels: v })} />
            <F label="Опыта на уровень" v={form.xp_level} num on={(v) => setForm({ ...form, xp_level: v })} />
            <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'bp_create', ...form }, 'Сезон запущен')) { setForm(null); load(); } }}>Запустить сезон</button>
          </div>
        )}
      </Sheet>
      <Sheet open={!!lv} onClose={() => setLv(null)} title={lv ? `Уровень ${lv.level}` : ''}>
        {lv && (
          <div className="form">
            <div className="chips">{[['free', 'Бесплатно'], ['premium', 'Премиум']].map(([k, l]) => <button key={k} className={`chip${lv.track === k ? ' on' : ''}`}
              onClick={() => setLv({ ...lv, track: k, kind: k === 'free' ? lv.free_kind : lv.prem_kind, value: k === 'free' ? lv.free_value : lv.prem_value })}>{l}</button>)}</div>
            <div className="chips">{KINDS.map(([k, l]) => <button key={k} className={`chip${lv.kind === k ? ' on' : ''}`} onClick={() => setLv({ ...lv, kind: k })}>{l}</button>)}</div>
            <F label="Значение" v={lv.value} num on={(v) => setLv({ ...lv, value: v })} />
            {lv.kind === 'container' && <div className="hint small">{d.containers.map((c: any) => `${c.id} — ${c.name}`).join(' · ')}</div>}
            {lv.kind === 'model' && (
              <select className="field" value={lv.value ?? ''} onChange={(e) => setLv({ ...lv, value: Number(e.target.value) })}>
                <option value="">— выберите машину —</option>
                {d.cars.filter((c: any) => c.rarity !== 'mythic').map((c: any) => <option key={c.id} value={c.id}>{RARITY[c.rarity]?.icon} {c.name}</option>)}
              </select>
            )}
            <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'bp_reward', season: cur.id, level: lv.level, track: lv.track, kind: lv.kind, value: lv.value })) { setLv(null); load(); } }}>Сохранить</button>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Feedback() {
  const [status, setStatus] = useState('new');
  const [d, setD] = useState<any>(null);
  const [open, setOpen] = useState<any>(null);
  const [answer, setAnswer] = useState('');
  const load = useCallback(() => adm({ action: 'feedback', status }).then(setD, (e) => toast(errorText(e))), [status]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <div className="chips">{[['new', `Новые${d ? ` · ${d.open}` : ''}`], ['done', 'Отвеченные'], ['all', 'Все']].map(([k, l]) => <button key={k} className={`chip${status === k ? ' on' : ''}`} onClick={() => setStatus(k)}>{l}</button>)}</div>
      <div className="glass list">
        {d && !d.list.length && <div className="hint">Пусто</div>}
        {d?.list.map((f: any) => (
          <button key={f.id} className="top-row btn-reset" onClick={() => { setOpen(f); setAnswer(f.answer ?? ''); }}>
            <span>{f.kind === 'bug' ? '🐞' : '💡'}</span>
            <span className="grow" style={{ whiteSpace: 'normal' }}>{f.text}<div className="hint small">{who(f)} · {ago(f.created_at)}{f.answer ? ' · ✅ отвечено' : ''}</div></span>
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${open.kind === 'bug' ? '🐞 Проблема' : '💡 Идея'} №${open.id}` : ''}>
        {open && (
          <div className="form">
            <div className="hint small">{who(open)} · id {open.user_id} · {ago(open.created_at)}</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{open.text}</div>
            <textarea className="inp area" placeholder="Ответ игроку (придёт в бота)" value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <button className="btn primary wide" disabled={!answer.trim()} onClick={async () => { if (await doAdm({ action: 'feedback_answer', id: open.id, answer }, 'Ответ отправлен')) { setOpen(null); load(); } }}>Ответить</button>
            {open.status === 'new' && <button className="btn ghost wide" onClick={async () => { if (await doAdm({ action: 'feedback_answer', id: open.id }, 'Отмечено')) { setOpen(null); load(); } }}>Отметить без ответа</button>}
          </div>
        )}
      </Sheet>
    </>
  );
}

const STAR_KIND: Record<string, string> = { money: 'Валюта', vip: 'VIP', bp: 'Премиум Battle Pass', bpdx: 'Battle Pass Делюкс', bplvl: 'Уровень Battle Pass', refund: 'Возврат' };
function Stars() {
  const [d, setD] = useState<any>(null);
  const [p, setP] = useState<any>(null);
  const load = useCallback(() => adm({ action: 'stars' }).then(setD, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <div className="hint">Загрузка…</div>;
  return (
    <>
      <div className="glass tile"><div className="hint small">Покупок за звёзды</div><b>{d.total.n} · ⭐ {d.total.stars}</b></div>
      <div><h3>Товары</h3>
        <div className="glass list">{d.products.map((x: any) => (
          <button key={x.id} className="top-row btn-reset" onClick={() => setP({ ...x })}>
            <span className="grow">{STAR_KIND[x.kind]}{x.kind === 'money' ? ` ${money(x.money)}` : ''}{x.is_active ? '' : ' (скрыт)'}<div className="hint small">{x.kind === 'money' ? `${Math.round(x.money / x.stars)} $ за звезду` : x.id}</div></span><b>⭐ {x.stars}</b>
          </button>))}</div>
      </div>
      <div><h3>Последние покупки</h3>
        <div className="glass list">{!d.recent.length && <div className="hint">Пока нет</div>}{d.recent.map((r: any) => (
          <div key={r.charge_id} className="top-row small"><span className="grow">{who(r)} · {STAR_KIND[r.kind] ?? r.kind}{r.money ? ` ${money(r.money)}` : ''}</span><span className="hint">⭐ {r.stars} · {ago(r.created_at)}</span></div>))}</div>
      </div>
      <Sheet open={!!p} onClose={() => setP(null)} title={p ? STAR_KIND[p.kind] : ''}>
        {p && (
          <div className="form">
            <F label="Цена, звёзд" v={p.stars} num on={(v) => setP({ ...p, stars: v })} />
            {p.kind === 'money' && <F label="Сколько денег" v={p.money} num on={(v) => setP({ ...p, money: v })} />}
            <label className="frow"><span>В продаже</span><input type="checkbox" checked={!!p.is_active} onChange={(e) => setP({ ...p, is_active: e.target.checked ? 1 : 0 })} /></label>
            <button className="btn primary wide" onClick={async () => { if (await doAdm({ action: 'save_star_product', product: p })) { setP(null); load(); } }}>Сохранить</button>
          </div>
        )}
      </Sheet>
    </>
  );
}

// ---------- PvP: отметки антиабуза. Серия поражений замораживает ставки игрока до решения админа (автоснятия нет);
// частые встречи пары — только сигнал. Решение «Снять» / «Оставить» (с комментарием) пишется в журнал админа.
const FLAG_STATUS: Record<string, string> = { open: '⏳ ждёт решения', upheld: '⛔ ставки закрыты', cleared: '✅ снято', info: 'ℹ️ сигнал' };
const PVP_TRACK: Record<string, string> = { drag: 'Драг', highway: 'Шоссе', city: 'Техничная', mountain: 'Серпантин', rally: 'Ралли', hairpin: 'Шпильки', circuit: 'Кольцо' };
const PVP_W: Record<string, string> = { sun: '☀️', rain: '🌧️', fog: '🌫️' };
const hours = (s: number) => (s < 3600 ? `${Math.max(1, Math.floor(s / 60))} мин` : s < 172800 ? `${Math.floor(s / 3600)} ч` : `${Math.floor(s / 86400)} дн`);
function PvpFlags() {
  const [d, setD] = useState<any>(null);
  const [open, setOpen] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => call('app_pvp', { action: 'report' }).then(setD, (e) => toast(errorText(e))), []);
  useEffect(() => { load(); }, [load]);
  const decide = async (decision: 'clear' | 'uphold') => {
    if (busy) return;
    setBusy(true);
    try { await call('app_pvp', { action: 'decide', id: open.id, decision, note }); haptic('success'); toast(decision === 'clear' ? 'Ограничение снято' : 'Ограничение оставлено'); setOpen(null); load(); }
    catch (e) { haptic('error'); toast(errorText(e)); }
    setBusy(false);
  };
  const signal = (f: any) => f.rule === 'loss_series'
    ? `Серия: ${f.signal.losses} поражений из ${f.signal.races}, из них ${f.signal.weak} на заметно более слабой машине; ELO ${f.signal.elo_max} → ${f.signal.elo_now} (−${f.signal.drop})`
    : `Частые встречи: ${f.signal.meets} гонок за ${f.params.days} дн, соперник выиграл ${f.signal.opponent_wins}; деньги к сопернику по ставкам: ${money(f.signal.money_to_opponent)}`;
  return (
    <>
      <div className="hint small">Отметки PvP за 30 дней. Открытые закрывают игроку ставки до решения админа, автоматически не снимаются. Напоминание админам — каждые 24 ч.</div>
      <div className="glass list">
        {d && !d.flags.length && <div className="hint">Отметок нет</div>}
        {d?.flags.map((f: any) => (
          <button key={f.id} className="top-row btn-reset" onClick={() => { setOpen(f); setNote(f.note ?? ''); }}>
            <span>{f.rule === 'loss_series' ? '📉' : '🔁'}</span>
            <span className="grow" style={{ whiteSpace: 'normal' }}>{who(f)} <span className="hint small">id {f.user_id}</span>
              <div className="hint small">{FLAG_STATUS[f.status] ?? f.status}{f.waiting_s != null ? ` · ${hours(f.waiting_s)}` : ''} · {ago(f.created_at)}</div>
              <div className="hint small">{signal(f)}</div>
            </span>
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `Отметка №${open.id}` : ''}>
        {open && (
          <div className="form">
            <div className="hint small">{who(open)} · id {open.user_id} · {FLAG_STATUS[open.status]} · правило {open.rule} v{open.rule_version}</div>
            <div>{signal(open)}</div>
            {open.decided_by && <div className="hint small">Решение: {open.decided_name || open.decided_username || open.decided_by} · {ago(open.decided_at)}{open.note ? ` · «${open.note}»` : ''}</div>}
            {open.races?.length > 0 && (
              <div className="glass list">
                {open.races.map((r: any) => (
                  <div key={r.match_id} className="top-row">
                    <span>{r.result === 'win' ? '🏆' : r.result === 'draw' ? '➖' : '🏳️'}</span>
                    <span className="grow" style={{ whiteSpace: 'normal' }}>
                      {PVP_TRACK[r.track] ?? r.track} {PVP_W[r.weather]} · {r.mode === 'stake' ? money(r.stake) : 'без ставки'} · против {who(r)}
                      <div className="hint small">сила машины {(r.car_pts ?? 0) / 10} из лучшей {(r.best_pts ?? 0) / 10}{r.elo_before != null ? ` · ELO ${r.elo_before} → ${r.elo_after}` : ''}</div>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {(open.status === 'open' || open.status === 'upheld') && (
              <>
                <textarea className="inp area" placeholder="Комментарий (обязателен, чтобы оставить ограничение)" value={note} onChange={(e) => setNote(e.target.value)} />
                <button className="btn primary wide" disabled={busy} onClick={() => decide('clear')}>Снять ограничение</button>
                {open.status === 'open' && <button className="btn ghost wide" disabled={busy || note.trim().length < 3} onClick={() => decide('uphold')}>Оставить ограничение</button>}
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
