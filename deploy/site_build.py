"""Сайт Cargoo: главная, условия использования и политика конфиденциальности (EN — основной, RU — /ru/).
Собирает статические страницы в web/public/cargoo/ (их раздаёт хостинг Mini App: <MINI_APP_URL>/cargoo/),
те же файлы можно выложить на binateam.site/cargoo/ как есть.
usage: python3 deploy/site_build.py"""
import html, os, shutil

ROOT = os.path.join(os.path.dirname(__file__), '..', 'web', 'public', 'cargoo')
BOT = 'cargooapp'
UPDATED = {'en': 'December 2, 2026', 'ru': '2 декабря 2026'}

CSS = """
:root{--bg:#0b0b0d;--bg2:#111114;--card:#151518;--card2:#1d1d21;--line:rgba(255,255,255,.07);--text:#f5f5f7;--muted:#9a9aa3;--faint:#64646c;
--accent:#ff6a2b;--gold:#f4b63f;--blue:#5aa2ff;--epic:#b37bff;--mystic:#ff4d5e}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--text)}
body{font:16px/1.6 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;letter-spacing:-.1px;
background:radial-gradient(120% 60% at 50% -10%,#2a1408 0,#0b0b0d 55%) no-repeat,var(--bg)}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:860px;margin:0 auto;padding:0 16px}
header{position:sticky;top:0;z-index:5;background:rgba(11,11,13,.78);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.bar{display:flex;align-items:center;gap:12px;height:60px}
.logo{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:2px;color:var(--text);font-size:18px}
.logo i{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#ff8a3d,#ff4d2b);display:grid;place-items:center;font-style:normal;font-size:16px;box-shadow:0 6px 20px rgba(255,106,43,.35)}
.sp{flex:1}.lang{display:flex;gap:4px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:3px}
.lang a{padding:4px 12px;border-radius:999px;color:var(--muted);font-size:13px;font-weight:600}
.lang a.on{background:var(--card2);color:var(--text)}.lang a:hover{text-decoration:none;color:var(--text)}
.hero{padding:48px 0 18px;text-align:center}
.hero img{width:min(100%,640px);border-radius:22px;border:1px solid var(--line);box-shadow:0 30px 80px rgba(0,0,0,.6);display:block;margin:0 auto 26px}
.kicker{display:inline-block;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--accent);background:rgba(255,106,43,.1);border:1px solid rgba(255,106,43,.25);padding:4px 12px;border-radius:999px}
h1{font-size:clamp(30px,6vw,44px);line-height:1.1;letter-spacing:-1px;margin:14px 0 10px}
.sub{color:var(--muted);max-width:600px;margin:0 auto}
.cta{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:24px 0 8px}
.btn{display:inline-flex;align-items:center;gap:8px;padding:13px 22px;border-radius:14px;font-weight:700;background:var(--accent);color:#fff;box-shadow:0 10px 30px rgba(255,106,43,.3)}
.btn.ghost{background:var(--card);color:var(--text);border:1px solid var(--line);box-shadow:none}.btn:hover{text-decoration:none;filter:brightness(1.08)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:34px 0}
.tile{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px}
.tile b{display:block;font-size:17px;margin:6px 0 4px}.tile span{color:var(--muted);font-size:14px}
.ic{font-size:24px}
.doc{padding:34px 0 10px}.doc h1{text-align:left;margin-top:8px}.meta{color:var(--faint);font-size:14px;margin-bottom:22px}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px}
.toc a{font-size:13px;color:var(--muted);background:var(--card);border:1px solid var(--line);padding:5px 12px;border-radius:999px}
.toc a:hover{color:var(--text);text-decoration:none}
section.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:20px 22px;margin:0 0 12px;scroll-margin-top:76px}
section.card h2{font-size:19px;margin:0 0 8px;display:flex;align-items:center;gap:10px}
section.card h2 em{font-style:normal;font-size:12px;font-weight:800;color:var(--accent);background:rgba(255,106,43,.12);border-radius:8px;padding:2px 8px}
section.card p,section.card li{color:#d4d4da;margin:6px 0}section.card ul{padding-left:20px;margin:6px 0}
.note{border-left:3px solid var(--accent);background:rgba(255,106,43,.06);padding:12px 16px;border-radius:0 12px 12px 0;color:#e9e9ee;margin:0 0 18px}
footer{border-top:1px solid var(--line);margin-top:40px;padding:22px 0 40px;color:var(--faint);font-size:14px}
footer .wrap{display:flex;flex-wrap:wrap;gap:16px;align-items:center}footer a{color:var(--muted)}
@media (max-width:520px){.hero{padding-top:28px}section.card{padding:16px}.bar{height:54px}}
"""

T = {
    'en': {
        'title_home': 'Cargoo — cars from containers', 'kicker': 'Telegram game',
        'h1': 'Win containers. Collect cars. Race.',
        'sub': 'Cargoo is a car game inside Telegram: bid at live auctions for containers with random cars, build and tune your garage, trade with players and race for money.',
        'play': 'Play in Telegram', 'tiles': [
            ('🔥', 'Live auctions', 'Bid in rooms with other players — the last bid takes the container.'),
            ('🚗', 'Garage & tuning', 'Hundreds of cars from 9 countries, 5 rarities and real tuning parts.'),
            ('🏁', 'Races', 'Pick a track and a stake — specs, tuning and luck decide.'),
            ('🏆', 'Battle Pass', 'Play every day, unlock levels and claim rewards.'),
        ],
        'terms': 'Terms of Use', 'privacy': 'Privacy Policy', 'updated': 'Last updated', 'contact': 'Support: @' + BOT + ' → Settings → Support',
        'home': 'Home',
    },
    'ru': {
        'title_home': 'Cargoo — машины из контейнеров', 'kicker': 'Игра в Telegram',
        'h1': 'Выигрывай контейнеры. Собирай машины. Гоняй.',
        'sub': 'Cargoo — игра про машины внутри Telegram: торгуйся на живых аукционах за контейнеры со случайными машинами, собирай и тюнингуй гараж, меняйся с игроками и гоняй на деньги.',
        'play': 'Играть в Telegram', 'tiles': [
            ('🔥', 'Живые аукционы', 'Ставки в комнатах с другими игроками — последняя ставка забирает контейнер.'),
            ('🚗', 'Гараж и тюнинг', 'Сотни машин из 9 стран, 5 редкостей и реальные доработки.'),
            ('🏁', 'Гонки', 'Выбери трассу и ставку — решают характеристики, тюнинг и удача.'),
            ('🏆', 'Battle Pass', 'Играй каждый день, открывай уровни и забирай награды.'),
        ],
        'terms': 'Условия использования', 'privacy': 'Политика конфиденциальности', 'updated': 'Обновлено', 'contact': 'Поддержка: @' + BOT + ' → Настройки → Поддержка',
        'home': 'Главная',
    },
}

TERMS = {
    'en': [
        ('About', ['Cargoo (the “Game”) is a game in Telegram that consists of the bot @' + BOT + ' and its Mini App. It is run by the Cargoo team (BinaTeam), “we”. By pressing “Accept” in the bot or the Mini App, or by playing, you agree to these Terms and to the <a href="privacy.html">Privacy Policy</a>.']),
        ('Who can play', ['You must be at least 13 years old, or older if the law of your country requires it. If you are under the age of majority, you play with the consent of your parent or guardian.', 'One person — one account. The account is your Telegram account; you are responsible for everything done from it.']),
        ('Virtual items', ['Game money, cars, containers, cosmetics, Battle Pass and other items are virtual. They have no real-world value, are not your property and cannot be exchanged, sold or withdrawn for real money or anything outside the Game.', 'We grant you a limited, personal, non-transferable right to use virtual items within the Game. Trading items between players is allowed only with the tools inside the Game.', 'We may change the balance of the Game — prices, chances, rewards, specs — to keep it fair and interesting.']),
        ('Purchases with Telegram Stars', ['Some items are sold for Telegram Stars. Payments are processed by Telegram; we never see your card or bank data.', 'Items are delivered to your account right after the payment. Purchases are final and non-refundable, except when the item was not delivered, or where a refund is required by law or by Telegram rules. If something went wrong — write to Support.', 'Prices, item contents and drop chances are shown before the purchase.']),
        ('Fair play', ['It is forbidden to: use several accounts; use bugs, exploits, bots, scripts or modified clients; manipulate auctions or trades together with other accounts; sell or buy accounts or items for real money; spam, scam, insult or threaten other players; impersonate the team.', 'Found a bug? Report it in Support — do not use it.']),
        ('Restrictions and bans', ['If the rules are broken we may warn you, take back items obtained unfairly, reset progress or block the account, temporarily or permanently. If you think it was a mistake — write to Support.']),
        ('Content', ['Car names in the Game are fictional and changed on purpose; the Game is not affiliated with, endorsed or sponsored by any car manufacturer. Car images are made from 3D models published under the CC BY license; their authors are listed in the Game.', 'The Game, its design, texts and code belong to us. Do not copy or reuse them without permission.']),
        ('Availability', ['The Game is provided “as is”. We do our best to keep it running, but it may be unavailable, change, or lose data because of failures, maintenance or Telegram restrictions. We may change or close any feature, or the Game itself.']),
        ('Liability', ['To the extent permitted by law, we are not liable for indirect damages, lost profits or the loss of virtual items. Our total liability is limited to the amount you paid us in the last 3 months.']),
        ('Changes', ['We may update these Terms. The date at the top shows the current version; after important changes the bot and the Mini App will ask you to accept the new version.']),
        ('Contact', ['Questions and requests: the bot @' + BOT + ' → Settings → Support.']),
    ],
    'ru': [
        ('Об игре', ['Cargoo («Игра») — игра в Telegram, которая состоит из бота @' + BOT + ' и его Mini App. Игру ведёт команда Cargoo (BinaTeam), «мы». Нажимая «Принять» в боте или в Mini App либо продолжая играть, ты соглашаешься с этими Условиями и с <a href="privacy.html">Политикой конфиденциальности</a>.']),
        ('Кто может играть', ['Играть можно с 13 лет или с большего возраста, если этого требует закон твоей страны. Если ты не достиг совершеннолетия, ты играешь с согласия родителя или опекуна.', 'Один человек — один аккаунт. Аккаунт — это твой аккаунт Telegram; ты отвечаешь за всё, что с него делается.']),
        ('Виртуальные предметы', ['Игровые деньги, машины, контейнеры, оформление, Battle Pass и другие предметы виртуальные. Они не имеют реальной ценности, не являются твоей собственностью и не обмениваются, не продаются и не выводятся на настоящие деньги или что-либо вне Игры.', 'Мы даём тебе ограниченное личное право пользоваться виртуальными предметами внутри Игры без права передачи. Обмен предметами между игроками — только инструментами внутри Игры.', 'Мы можем менять баланс Игры — цены, шансы, награды, характеристики, — чтобы она оставалась честной и интересной.']),
        ('Покупки за Telegram Stars', ['Часть предметов продаётся за Telegram Stars. Платежи проводит Telegram; данные твоей карты или банка мы не видим.', 'Предмет зачисляется на аккаунт сразу после оплаты. Покупки окончательные и не возвращаются, кроме случаев, когда предмет не был зачислен, или когда возврат требуют закон либо правила Telegram. Если что-то пошло не так — напиши в поддержку.', 'Цены, содержимое товаров и шансы выпадения показываются до покупки.']),
        ('Честная игра', ['Запрещено: играть с нескольких аккаунтов; использовать баги, уязвимости, ботов, скрипты или изменённые клиенты; сговариваться с другими аккаунтами на аукционах и в сделках; продавать или покупать аккаунты и предметы за настоящие деньги; спамить, обманывать, оскорблять и угрожать игрокам; выдавать себя за команду.', 'Нашёл баг? Сообщи в поддержку — не пользуйся им.']),
        ('Ограничения и блокировка', ['За нарушения мы можем предупредить, забрать нечестно полученные предметы, обнулить прогресс или заблокировать аккаунт — временно или навсегда. Если считаешь, что это ошибка, — напиши в поддержку.']),
        ('Контент', ['Названия машин в Игре вымышленные и изменены намеренно; Игра не связана с автопроизводителями и не одобрена ими. Изображения машин сделаны по 3D-моделям, опубликованным по лицензии CC BY; их авторы указаны в Игре.', 'Игра, её дизайн, тексты и код принадлежат нам. Не копируй и не используй их без разрешения.']),
        ('Доступность', ['Игра предоставляется «как есть». Мы стараемся, чтобы она работала без перебоев, но из-за сбоев, обслуживания или ограничений Telegram она может быть недоступна, меняться или терять данные. Мы можем изменить или закрыть любую функцию или саму Игру.']),
        ('Ответственность', ['В пределах, допустимых законом, мы не отвечаем за косвенный ущерб, упущенную выгоду и потерю виртуальных предметов. Наша общая ответственность ограничена суммой, которую ты заплатил нам за последние 3 месяца.']),
        ('Изменения', ['Мы можем обновлять эти Условия. Дата вверху — текущая редакция; после важных изменений бот и Mini App попросят принять новую редакцию.']),
        ('Связь', ['Вопросы и запросы: бот @' + BOT + ' → Настройки → Поддержка.']),
    ],
}

PRIVACY = {
    'en': [
        ('In short', ['We collect only what the Game needs to work: your Telegram profile data that Telegram passes to the bot and the Mini App, and your game data. We do not sell your data and do not show third-party ads.']),
        ('What we collect', ['<b>Telegram profile:</b> your Telegram ID, username, first name, profile photo link and language — Telegram passes them to every bot and Mini App you open.', '<b>Game data:</b> balance, cars, containers, bids, trades, races, tuning, Battle Pass progress, friends, referrals, settings, the time of actions and your consent to these documents.', '<b>Payments:</b> the Telegram Stars payment ID, amount and item. Card and bank data are handled by Telegram and are never available to us.', '<b>Messages to Support:</b> the text you send and our reply.', '<b>Technical data:</b> logs of errors and requests needed to keep the Game running and fair.']),
        ('Why we use it', ['To run the Game and your account; to show leaderboards, auctions and player profiles; to deliver purchases; to prevent cheating, multi-accounts and fraud; to answer Support; to improve the Game.']),
        ('What other players see', ['Your username or first name, profile photo, profile decorations, level and public game results (bids, wins, leaderboards, cars listed on the market). Your balance can be seen in leaderboards.']),
        ('Sharing', ['We do not sell or rent your data. It is processed by our hosting providers only to run the Game, and by Telegram as the platform. We may disclose data if required by law.']),
        ('Storage and security', ['Data is stored on the servers of our hosting providers and protected by access control. Game data is kept while your account exists; logs — up to 12 months. Payment records are kept as long as the law requires.']),
        ('Your rights', ['You can ask what data we have about you, ask to correct it, or ask to delete your account and data — write to Support in the bot. Deleting the account removes your progress and virtual items for good. Payment records may be kept where the law requires.']),
        ('Children', ['The Game is not meant for children under 13. If you think a child under 13 has given us data — write to Support and we will delete it.']),
        ('Local storage', ['The Mini App keeps some settings (language, sound) in your device storage. We do not use advertising cookies or trackers.']),
        ('Changes', ['We may update this Policy. The date at the top shows the current version; after important changes we will ask you to accept the new version.']),
        ('Contact', ['The bot @' + BOT + ' → Settings → Support.']),
    ],
    'ru': [
        ('Коротко', ['Мы собираем только то, что нужно для работы Игры: данные профиля Telegram, которые Telegram передаёт боту и Mini App, и твои игровые данные. Мы не продаём данные и не показываем стороннюю рекламу.']),
        ('Что мы собираем', ['<b>Профиль Telegram:</b> ID в Telegram, username, имя, ссылка на фото профиля и язык — Telegram передаёт их каждому боту и Mini App, которые ты открываешь.', '<b>Игровые данные:</b> баланс, машины, контейнеры, ставки, сделки, гонки, тюнинг, прогресс Battle Pass, друзья, рефералы, настройки, время действий и твоё согласие с этими документами.', '<b>Платежи:</b> ID платежа Telegram Stars, сумма и товар. Данные карты и банка обрабатывает Telegram, нам они недоступны.', '<b>Сообщения в поддержку:</b> текст обращения и наш ответ.', '<b>Технические данные:</b> журналы ошибок и запросов, нужные для работы Игры и честной игры.']),
        ('Зачем', ['Чтобы работали Игра и твой аккаунт; чтобы показывать рейтинги, аукционы и профили игроков; чтобы зачислять покупки; чтобы бороться с читерством, мультиаккаунтами и мошенничеством; чтобы отвечать в поддержке и улучшать Игру.']),
        ('Что видят другие игроки', ['Твой username или имя, фото профиля, оформление профиля, уровень и публичные результаты (ставки, победы, рейтинги, машины на рынке). Баланс виден в рейтингах.']),
        ('Передача данных', ['Мы не продаём и не сдаём данные. Их обрабатывают наши хостинг-провайдеры — только для работы Игры, и Telegram как платформа. Мы можем раскрыть данные, если этого требует закон.']),
        ('Хранение и защита', ['Данные хранятся на серверах наших хостинг-провайдеров с ограниченным доступом. Игровые данные хранятся, пока существует аккаунт; журналы — до 12 месяцев. Записи о платежах — столько, сколько требует закон.']),
        ('Твои права', ['Ты можешь узнать, какие данные о тебе есть, попросить исправить их или удалить аккаунт и данные — напиши в поддержку в боте. Удаление аккаунта безвозвратно удаляет прогресс и виртуальные предметы. Записи о платежах могут храниться, если этого требует закон.']),
        ('Дети', ['Игра не предназначена для детей младше 13 лет. Если ты считаешь, что ребёнок младше 13 лет передал нам данные, — напиши в поддержку, и мы их удалим.']),
        ('Хранилище устройства', ['Mini App хранит часть настроек (язык, звук) в памяти устройства. Рекламные cookie и трекеры мы не используем.']),
        ('Изменения', ['Мы можем обновлять эту Политику. Дата вверху — текущая редакция; после важных изменений мы попросим принять новую редакцию.']),
        ('Связь', ['Бот @' + BOT + ' → Настройки → Поддержка.']),
    ],
}


def page(lang, title, body, here, prefix):
    other = 'ru' if lang == 'en' else 'en'
    up = '' if lang == 'en' else '../'
    # ссылки на ту же страницу на другом языке
    alt = (('ru/' if lang == 'en' else '../') + here)
    return f"""<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title><meta name="description" content="{html.escape(T[lang]['sub'])}">
<meta property="og:title" content="{html.escape(title)}"><meta property="og:image" content="{up}preview.jpg"><meta name="theme-color" content="#0b0b0d">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>
<header><div class="wrap bar"><a class="logo" href="{prefix}index.html"><i>🏎</i>CARGOO</a><span class="sp"></span>
<nav class="lang"><a href="{alt if lang == 'ru' else '#'}" class="{'on' if lang == 'en' else ''}">EN</a><a href="{alt if lang == 'en' else '#'}" class="{'on' if lang == 'ru' else ''}">RU</a></nav></div></header>
{body}
<footer><div class="wrap"><span>© 2026 Cargoo · BinaTeam</span><a href="{prefix}index.html">{T[lang]['home']}</a><a href="{prefix}terms.html">{T[lang]['terms']}</a><a href="{prefix}privacy.html">{T[lang]['privacy']}</a><span class="sp"></span><a href="https://t.me/{BOT}">@{BOT}</a></div></footer>
</body></html>"""


def doc(lang, key, sections):
    t = T[lang]
    toc = ''.join(f'<a href="#s{i + 1}">{html.escape(h)}</a>' for i, (h, _) in enumerate(sections))
    cards = ''.join(f'<section class="card" id="s{i + 1}"><h2><em>{i + 1:02d}</em>{html.escape(h)}</h2>' + ''.join(f'<p>{p}</p>' for p in ps) + '</section>'
                    for i, (h, ps) in enumerate(sections))
    body = f"""<main class="wrap doc"><span class="kicker">Cargoo</span><h1>{t[key]}</h1>
<div class="meta">{t['updated']}: {UPDATED[lang]} · {t['contact']}</div><nav class="toc">{toc}</nav>{cards}</main>"""
    return page(lang, f"{t[key]} — Cargoo", body, key + '.html', '')


def home(lang):
    t = T[lang]
    tiles = ''.join(f'<div class="tile"><span class="ic">{i}</span><b>{html.escape(a)}</b><span>{html.escape(b)}</span></div>' for i, a, b in t['tiles'])
    body = f"""<main class="wrap"><div class="hero"><img src="{'' if lang == 'en' else '../'}preview.jpg" alt="Cargoo">
<span class="kicker">{t['kicker']}</span><h1>{html.escape(t['h1'])}</h1><p class="sub">{html.escape(t['sub'])}</p>
<div class="cta"><a class="btn" href="https://t.me/{BOT}?start=site">▶ {t['play']}</a></div></div>
<div class="grid">{tiles}</div>
<div class="cta"><a class="btn ghost" href="terms.html">{t['terms']}</a><a class="btn ghost" href="privacy.html">{t['privacy']}</a></div></main>"""
    return page(lang, t['title_home'], body, 'index.html', '')


def main():
    for lang in ('en', 'ru'):
        d = ROOT if lang == 'en' else os.path.join(ROOT, 'ru')
        os.makedirs(d, exist_ok=True)
        for name, content in (('index.html', home(lang)), ('terms.html', doc(lang, 'terms', TERMS[lang])), ('privacy.html', doc(lang, 'privacy', PRIVACY[lang]))):
            with open(os.path.join(d, name), 'w') as f:
                f.write(content)
    print('ok', ROOT)


if __name__ == '__main__':
    main()
