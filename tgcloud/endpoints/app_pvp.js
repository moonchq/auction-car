// PvP 1 на 1: поиск соперника по ELO, подтверждение, выбор машины, итог гонки, навык (покупка опыта),
// вызов друга по ссылке, отчёт и решения администратора по отметкам. Логика и проверки — lib/pvp.js и триггеры базы.
import { endpoint } from '../lib/endpoint.js';
import { GameError } from '../lib/engine.js';
import * as P from '../lib/pvp.js';
import { appLink } from '../lib/config.js';

export default endpoint(async (db, uid, input, { user }) => {
  const a = input.action ?? 'state';
  if (a === 'state') return P.state(db, uid);
  if (a === 'join') return P.join(db, uid, { mode: String(input.mode ?? ''), stake: input.stake });
  if (a === 'leave') return P.leave(db, uid);
  if (a === 'confirm') return P.confirm(db, uid, input.id, input.yes !== false);
  if (a === 'pick') return P.pick(db, uid, input.id, input.car);
  if (a === 'match') return P.matchView(db, uid, input.id);
  if (a === 'history') return { history: await P.history(db, uid) };
  if (a === 'xp_quote') return P.xpQuote(db, uid, input.amount);
  if (a === 'xp_buy') return P.buyXp(db, uid, input.amount);
  if (a === 'challenge') { const c = await P.challengeCreate(db, uid, null, input.stake); return { ...c, link: appLink('pvp_' + c.code) }; }
  if (a === 'challenge_friend') { const c = await P.challengeFriend(db, uid, input.to, input.stake); return { ...c, link: appLink('pvp_' + c.code) }; }
  if (a === 'challenge_cancel') return P.challengeCancel(db, uid);
  if (a === 'challenge_decline') return P.challengeDecline(db, uid, input.code);
  if (a === 'challenge_accept') return P.challengeAccept(db, uid, input.code);
  // администратор: отметки антиабуза
  if (a === 'report' || a === 'decide') {
    if (!user.is_admin) throw new GameError('NOT_ADMIN');
    if (a === 'report') return P.report(db, { days: Math.min(90, Number(input.days) || 30) });
    return P.decide(db, uid, input.id, String(input.decision ?? ''), input.note);
  }
  throw new GameError('BAD_INPUT');
});
