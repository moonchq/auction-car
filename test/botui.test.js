// Бот: онбординг, меню и разделы на двух языках; премиум-эмодзи и иконки кнопок; согласие с условиями.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './db-shim.js';
import * as E from '../tgcloud/lib/engine.js';
import { saveUserSettings } from '../tgcloud/lib/engine3.js';
import * as UI from '../tgcloud/lib/botui.js';
import { langOf } from '../tgcloud/lib/bot_i18n.js';
import { hasConsent, acceptConsent, hasLang } from '../tgcloud/lib/consent.js';
import { prep, pe } from '../tgcloud/lib/tgout.js';
import { PREMIUM } from '../tgcloud/lib/premium_emoji.js';
import { errText } from '../tgcloud/lib/texts.js';

const emojiRe = /\p{Extended_Pictographic}(‍\p{Extended_Pictographic}|️)*|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
const allEmojiPremium = (s) => [...String(s).replace(/<[^>]+>/g, '').matchAll(emojiRe)].every((m) => PREMIUM[m[0]] || PREMIUM[m[0].replace(/️/g, '')]);

test('онбординг: английский по умолчанию, выбор языка, согласие — общее для бота и Mini App', async () => {
  const db = makeDb(); E.dropSettingsCache(); await E.migrate(db);
  await E.ensureUser(db, { id: 5, username: 'neo', first_name: 'Neo' });
  assert.equal(await langOf(db, 5), 'en', 'основной язык — английский');
  assert.equal(await hasLang(db, 5), false);
  assert.equal(await hasConsent(db, 5), false);
  assert.match(UI.greetScreen('Neo').text, /Hi, Neo!/);
  const ls = UI.langScreen();
  assert.deepEqual(ls.reply_markup.inline_keyboard[0].map((b) => b.callback_data), ['lang:en', 'lang:ru']);
  await saveUserSettings(db, 5, { lang: 'ru' });
  assert.equal(await langOf(db, 5), 'ru');
  const c = UI.consentScreen('ru');
  assert.match(c.text, /ru\/terms\.html/); assert.match(c.text, /ru\/privacy\.html/);
  assert.equal(c.reply_markup.inline_keyboard[1][0].callback_data, 'consent');
  await acceptConsent(db, 5);
  assert.equal(await hasConsent(db, 5), true);
});

test('меню и разделы: клавиатура, карточки с баннером, оба языка, кликабельные ники, только премиум-эмодзи', async () => {
  const db = makeDb(); E.dropSettingsCache(); await E.migrate(db);
  for (const [id, u] of [[2, 'alpha'], [3, null]]) await E.ensureUser(db, { id, username: u, first_name: 'P' + id });
  await E.ensureUser(db, { id: 9, username: 'adm' }, { admin: true });
  await E.adminAdjust(db, 9, 3, 5000, 't', 's1');
  for (const lang of ['en', 'ru']) {
    const screens = [
      await UI.menuScreen(db, 2, lang), UI.settingsScreen(lang), UI.howtoScreen(lang), UI.helpScreen(lang), UI.rulesScreen(lang), UI.supportScreen(lang),
      await UI.statsScreen(db, 2, lang), await UI.groupsScreen(db, lang), await UI.profileScreen(db, 2, lang), await UI.topScreen(db, lang, 'balance'),
      await UI.refScreen(db, 2, lang), UI.consentScreen(lang), UI.langScreen(),
    ];
    for (const s of screens) {
      assert.ok(s.text && s.banner, 'у карточки есть текст и баннер');
      assert.match(UI.widgetParams(s, lang).photo, new RegExp(`/cargoo/w/${s.banner}-(en|ru)\\.jpg$`));
      const visible = s.text.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '&');
      assert.ok(visible.length <= 1024, `подпись карточки ${s.banner} — не длиннее 1024 символов (${visible.length})`);
      assert.ok(allEmojiPremium(s.text), 'в тексте только эмодзи из премиум-набора: ' + s.text.slice(0, 40));
      const rows = (s.keyboard ?? s.reply_markup)?.keyboard ?? (s.keyboard ?? s.reply_markup)?.inline_keyboard ?? [];
      for (const b of rows.flat()) assert.ok(allEmojiPremium(b.text), 'кнопка: ' + b.text);
    }
    // меню и настройки — клавиатура под полем ввода, нажатие узнаётся по подписи на любом языке
    const kb = screens[0].keyboard.keyboard.flat();
    assert.ok(!kb[0].web_app, 'с кнопки клавиатуры Mini App открылся бы без входа — кнопка присылает карточку с запуском');
    const acts = kb.map((b) => UI.buttonAction(prep('sendMessage', { reply_markup: { keyboard: [[b]] } }).reply_markup.keyboard[0][0].text));
    assert.deepEqual(acts, ['app', 'top', 'profile', 'ref', 'tasks', 'settings']);
    // настройки — инлайн-кнопки под карточкой
    assert.ok(!screens[1].keyboard, 'настройки не меняют клавиатуру меню');
    const st = screens[1].reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
    assert.deepEqual(st, [`lang:${lang === 'en' ? 'ru' : 'en'}:s`, 'm:howto', 'm:promo', 'm:help', 'm:rules', 'm:stats', 'm:groups', 'm:support']);
    assert.match(screens[1].reply_markup.inline_keyboard[0][0].text, lang === 'en' ? /Language: English/ : /Язык: Русский/);
  }
  const top = await UI.topScreen(db, 'en', 'balance');
  assert.match(top.text, /<a href="https:\/\/t\.me\/alpha">P2<\/a>/, 'имя из Telegram — ссылка на аккаунт (t.me/username)');
  assert.match(top.text, /<a href="tg:\/\/user\?id=3">P3<\/a>/, 'без username — ссылка на профиль');
});

test('оформление: эмодзи → <tg-emoji>, эмодзи кнопки → иконка, ошибки на двух языках', () => {
  const p = prep('sendMessage', { parse_mode: 'HTML', text: '🏆 <b>Top</b> <a href="https://t.me/x">🔥</a>', reply_markup: { inline_keyboard: [[{ text: '🎮 Play', callback_data: 'x' }, { text: '+$500', callback_data: 'y' }]] } });
  assert.match(p.text, /^<tg-emoji emoji-id="\d+">🏆<\/tg-emoji> <b>Top<\/b>/);
  assert.match(p.text, /<a href="https:\/\/t\.me\/x"><tg-emoji/, 'внутри ссылки — тоже премиум, атрибуты не трогаются');
  assert.equal(p.reply_markup.inline_keyboard[0][0].text, 'Play');
  assert.ok(p.reply_markup.inline_keyboard[0][0].icon_custom_emoji_id);
  assert.equal(p.reply_markup.inline_keyboard[0][1].text, '+$500');
  assert.deepEqual(p.link_preview_options, { is_disabled: true });
  assert.equal(pe(pe('⭐️')), pe('⭐️'), 'повторное оформление ничего не ломает');
  assert.equal(errText({ code: 'INSUFFICIENT_FUNDS' }, {}, 'en'), 'Not enough money');
  assert.equal(errText({ code: 'INSUFFICIENT_FUNDS' }, {}, 'ru'), 'Не хватает денег');
});

test('команды словом без «/»: полные слова — как есть, короткие — только с точкой; в группе — аукцион и перевод', async () => {
  const { parseAlias } = await import('../tgcloud/lib/aliases.js');
  const cases = { 'топ': 'top', '.T': 'top', 'профиль': 'profile', '.п': 'profile', '.me': 'profile', 'меню': 'menu', 'аукцион': 'play', '.a': 'play',
    'выйти': 'leave', 'бонус': 'bonus', '.бонус': 'bonus', 'статистика': 'stats', '.стат': 'stats', 'помощь': 'help', 'настройки': 'settings', 'оплата': 'paysupport' };
  for (const [t, c] of Object.entries(cases)) assert.equal(parseAlias(t)?.cmd, c, t);
  for (const t of ['т', 'п', 'a', 'с 5000', 'в', 'бн']) assert.equal(parseAlias(t), null, 'короткое без точки — не команда: ' + t);
  assert.equal(parseAlias('гараж'), null, 'команды «гараж» нет');
  assert.deepEqual(parseAlias('ставка 7 500'), { cmd: 'bet', args: '7 500' });
  assert.deepEqual(parseAlias('.b $7500'), { cmd: 'bet', args: '$7500' });
  assert.equal(parseAlias('ставка много'), null, 'ставка — только число');
  assert.deepEqual(parseAlias('перевод @alex 5000'), { cmd: 'transfer', args: '@alex 5000' });
  assert.deepEqual(parseAlias('.пер 5000', { group: true }), { cmd: 'transfer', args: '5000' }, 'перевод ответом на сообщение');
  assert.equal(parseAlias('перевод денег другу', { group: true }), null, 'в группе фраза — не команда');
  assert.deepEqual(parseAlias('промо SUMMER'), { cmd: 'promo', args: 'SUMMER' });
  assert.equal(parseAlias('топ машины'), null, 'обычная фраза — не команда');
  assert.equal(parseAlias('привет'), null);
  assert.equal(parseAlias('топ', { group: true }), null, 'в группе бот не отвечает на «топ»');
  assert.equal(parseAlias('.с 5000', { group: true })?.cmd, 'bet');
  assert.equal(parseAlias('аукцион', { group: true })?.cmd, 'play');
});
