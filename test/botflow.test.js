// Сценарий бота целиком: настоящие обработчики, поддельный Telegram API (записывает вызовы).
// /start → язык → согласие → каждая кнопка клавиатуры на обоих языках открывает свою карточку.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('бот: онбординг и все кнопки клавиатуры отвечают карточкой', async () => {
  const calls = []; let mid = 1000;
  const srv = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const method = req.url.split('/').pop();
    let p = {}; try { p = JSON.parse(body); } catch { /* form-data */ }
    calls.push([method, p]);
    const isMsg = /^(send|edit)/.test(method);
    const msg = isMsg ? { message_id: ++mid, chat: { id: p.chat_id, type: 'private' }, date: 0, ...(method === 'sendPhoto' ? { photo: [{ file_id: 'F' + mid }] } : {}) } : true;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, result: msg }));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { BOT_TOKEN: '1:test', TELEGRAM_API: `http://127.0.0.1:${srv.address().port}`, DB_PATH: join(mkdtempSync(join(tmpdir(), 'botflow-')), 'db.sqlite') });
  for (const k of ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy', 'NODE_USE_ENV_PROXY']) delete process.env[k];
  const { default: onMessage } = await import('../tgcloud/handlers/message.js');
  const { default: onCb } = await import('../tgcloud/handlers/callback_query.js');
  const { db } = await import('sdk');
  await (await import('../tgcloud/lib/engine.js')).migrate(db);
  const from = { id: 4242, is_bot: false, first_name: 'T', username: 'tester', language_code: 'pt-br', is_premium: true }, chat = { id: 4242, type: 'private' };
  let n = 1;
  const run = async (f) => { calls.length = 0; await f(); return calls.filter(([m]) => m !== 'answerCallbackQuery'); };
  const say = (text, extra = {}) => run(() => onMessage({ message_id: ++n, date: 0, chat, from, text, ...extra }));
  const tap = (data) => run(() => onCb({ id: 'q' + ++n, from, data, message: { message_id: mid, chat, rich_message: { html: '' } } }));
  // текст карточки: rich-сообщение (основной вид) или подпись к фото (запасной)
  const caption = (c) => { const x = c.filter(([m]) => m === 'sendRichMessage' || m === 'sendPhoto').pop()?.[1]; return (x?.rich_message?.html ?? x?.caption ?? '').replace(/<[^>]+>/g, ''); };
  const kbOf = (c) => c.find(([, p]) => p.reply_markup?.keyboard)?.[1].reply_markup.keyboard.flat().map((b) => b.text);
  try {
    let c = await say('/start');
    assert.match(caption(c), /Choose your language/, 'сначала выбор языка');
    c = await tap('lang:ru');
    assert.ok(['editMessageMedia', 'editMessageText'].includes(c[0][0]), 'выбор языка → карточка согласия на месте');
    c = await tap('consent');
    assert.deepEqual(kbOf(c), ['Играть', 'Топ', 'Профиль', 'Рефералы', 'Задания', 'Настройки'], 'после согласия — меню на клавиатуре');
    const menuMsg = mid;
    assert.deepEqual(await db.get('SELECT tg_lang, tg_premium FROM users WHERE id = 4242'), { tg_lang: 'pt-br', tg_premium: 1 }, 'язык Telegram сохранён');
    c = await say('Топ');
    assert.ok(!c.some(([m, p]) => m === 'deleteMessage' && p.message_id === menuMsg), 'сообщение с клавиатурой меню не удаляется — клавиатура остаётся');
    const topMsg = mid;
    c = await say('Профиль');
    assert.ok(c.some(([m, p]) => m === 'deleteMessage' && p.message_id === topMsg), 'прошлая карточка раздела убрана');
    const expect = { 'Топ': /💎 Состояние/, 'Профиль': /Баланс: \$75 000/, 'Рефералы': /Приглашайте друзей/, 'Задания': /Выполняйте задания/, 'Настройки': /Настройки/, 'Как играть?': /Как играть/,
      'Помощь': /\/play/, 'Правила': /Несколько аккаунтов/, 'Статистика': /Статистика/, 'Группы': /Группы/, 'Поддержка': /Поддержка/, 'Аукцион': /АУКЦИОН #/, 'Играть': /Где играть/ };
    for (const [t, re] of Object.entries(expect)) {
      c = await say(t);
      assert.match(caption(c), re, `кнопка «${t}» открывает свою карточку`);
      assert.ok(c.some(([m, p]) => m === 'deleteMessage' && p.message_id === n), `нажатие «${t}» убрано из чата`);
    }
    c = await say('Промокод');
    const ask = c.find(([m, p]) => m === 'sendMessage' && p.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === 'cancel');
    assert.ok(ask, 'промокод — запрос с кнопкой «Отмена»');
    assert.ok(!c.some(([, p]) => p?.reply_markup?.force_reply || p?.reply_markup?.remove_keyboard), 'клавиатура меню не прячется');
    c = await say('NOSUCHCODE');
    assert.ok(c.some(([m, p]) => m === 'sendMessage' && /❗|промокод|Промокод|code/i.test(p.text ?? '')), 'следующее сообщение — промокод: ' + JSON.stringify(c.map(([m, p]) => [m, p?.text?.slice(0, 40)])));
    assert.ok(!(await db.get('SELECT 1 AS x FROM bot_prompts')), 'запрос снят после ответа');
    c = await say('Промокод');
    c = await say('Топ');
    assert.match(caption(c), /💎 Состояние/, 'кнопка меню во время запроса — открывает раздел');
    c = await say('просто текст');
    assert.equal(c.length, 0, 'запрос промокода снят кнопкой меню — текст больше не промокод');
    // настройки — инлайн-кнопки, разделы открываются в той же карточке с «Назад»
    c = await tap('m:rules');
    assert.ok(['editMessageMedia', 'editMessageText'].includes(c[0][0]), 'раздел настроек — в той же карточке');
    assert.equal(c[0][1].reply_markup.inline_keyboard.at(-1)[0].callback_data, 'm:settings', 'кнопка «Назад» в настройки');
    c = await tap('m:settings');
    assert.ok(c[0][1].reply_markup.inline_keyboard.flat().some((b) => b.callback_data === 'lang:en:s'), 'настройки на месте');
    c = await tap('lang:en:s');
    assert.equal(kbOf(c)[0], 'Play', 'смена языка — клавиатура меню на новом языке');
    c = await say('Language: English');
    assert.equal(kbOf(c)[0], 'Играть', 'кнопка языка со старой клавиатуры тоже работает');
    c = await tap('lang:en:s');
    for (const t of ['Top', 'Profile', 'Referral', 'Statistics', 'Back']) assert.ok(caption(await say(t)), `английская кнопка «${t}»`);
    c = await tap('top:wins');
    assert.ok(['editMessageCaption', 'editMessageText'].includes(c[0][0]), 'вкладки топа меняют карточку на месте');

    // рассылка: не админу слово «broadcast» ничего не делает
    c = await say('broadcast');
    assert.ok(!c.some(([, p]) => /Broadcast|Рассылка/.test(p?.text ?? '')), 'обычный игрок рассылку не видит');
    await db.run('UPDATE users SET is_admin = 1 WHERE id = 4242');
    for (const id of [5001, 5002, 5003]) await db.run(`INSERT INTO users (id, username, created_at, last_seen) VALUES (${id}, 'p${id}', 0, 0)`);
    c = await say('broadcast');
    assert.ok(c.some(([m, p]) => m === 'sendMessage' && /Send the message to broadcast/.test(p.text)), 'просит прислать сообщение');
    // присылает фото с подписью — бот предлагает аудитории
    c = await run(() => onMessage({ message_id: ++n, date: 0, chat, from, photo: [{ file_id: 'P1' }], caption: 'Новая коллекция!' }));
    const pick = c.find(([m, p]) => m === 'sendMessage' && /Who gets it/.test(p.text));
    assert.ok(pick, 'выбор аудитории');
    const all = pick[1].reply_markup.inline_keyboard[0][0];
    assert.match(all.text, /Everyone · 4/);
    c = await tap(all.callback_data);
    const go = c[0][1].reply_markup.inline_keyboard[0][0].callback_data;
    assert.match(go, /^bc:\d+:go:all$/);
    c = await tap(go);
    const copies = calls.filter(([m]) => m === 'copyMessage');
    assert.equal(copies.length, 4, 'всем четверым по одной копии (и самому админу — как проверка)');
    assert.equal(copies[0][1].from_chat_id, 4242);
    assert.match(c.filter(([m]) => m === 'editMessageText').at(-1)[1].text, /Done[\s\S]*Delivered: <b>4<\/b>/);
    c = await tap(go);
    assert.equal(calls.filter(([m]) => m === 'copyMessage').length, 0, 'повторное нажатие не шлёт заново');

    // статистика: кратко → «Подробнее» в той же карточке
    c = await tap('sx:full');
    assert.ok(['editMessageMedia', 'editMessageText'].includes(c[0][0]), 'подробная статистика — в той же карточке');
    assert.equal(c[0][1].reply_markup.inline_keyboard[0][0].callback_data, 'sx:short');
    // перевод в группе ответом на сообщение игрока: «.пер 1000» без ника; короткое слово без точки — не команда
    const grp = { id: -100777, type: 'supergroup', title: 'G' };
    const friend = { id: 5001, is_bot: false, first_name: 'F', username: 'p5001' };
    const inGroup = (text, extra = {}) => run(() => onMessage({ message_id: ++n, date: 0, chat: grp, from, text, ...extra }));
    const before = (await db.get('SELECT balance FROM users WHERE id = 5001')).balance;
    c = await inGroup('пер 1000', { reply_to_message: { message_id: 7, from: friend, chat: grp, text: 'привет' } });
    assert.equal(c.length, 0, 'без точки короткое слово — обычный текст');
    c = await inGroup('.пер 1000', { reply_to_message: { message_id: 7, from: friend, chat: grp, text: 'привет' } });
    assert.ok(c.some(([m, p]) => m === 'sendMessage' && /p5001|F/.test(p.text ?? '')), 'перевод ответом: ' + JSON.stringify(c.map(([m, p]) => [m, p?.text])));
    assert.ok((await db.get('SELECT balance FROM users WHERE id = 5001')).balance > before, 'деньги дошли');
    c = await inGroup('/garage');
    assert.equal(c.length, 0, 'команды «гараж» нет');
  } finally { srv.close(); }
});
