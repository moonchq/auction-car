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
section.card p,section.card li{color:#d4d4da;margin:6px 0}section.card ul,section.card ol{padding-left:22px;margin:6px 0}section.card h3{font-size:16px;margin:16px 0 4px;color:#fff}section.card code{background:var(--card2);border-radius:6px;padding:1px 6px;font-size:.92em}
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
        'h1': 'Выигрывайте контейнеры. Собирайте машины. Гоняйте.',
        'sub': 'Cargoo — игра про машины внутри Telegram: торгуйтесь на живых аукционах за контейнеры со случайными машинами, собирайте и тюнингуйте гараж, меняйтесь с игроками и гоняйте на деньги.',
        'play': 'Играть в Telegram', 'tiles': [
            ('🔥', 'Живые аукционы', 'Ставки в комнатах с другими игроками — последняя ставка забирает контейнер.'),
            ('🚗', 'Гараж и тюнинг', 'Сотни машин из 9 стран, 5 редкостей и реальные доработки.'),
            ('🏁', 'Гонки', 'Выберите трассу и ставку — решают характеристики, тюнинг и удача.'),
            ('🏆', 'Battle Pass', 'Играйте каждый день, открывайте уровни и забирайте награды.'),
        ],
        'terms': 'Условия использования', 'privacy': 'Политика конфиденциальности', 'updated': 'Обновлено', 'contact': 'Поддержка: @' + BOT + ' → Настройки → Поддержка',
        'home': 'Главная',
    },
}

# Тексты документов — deploy/legal/<terms|privacy>.<en|ru>.md (простая разметка: ## раздел, ### подраздел,
# списки «- » и «1. », **жирный**, `код`); ссылки, @бот и почта становятся ссылками автоматически.
LEGAL = os.path.join(os.path.dirname(__file__), 'legal')
import re


def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'(https?://[^\s<,;)]+[^\s<,;).])', r'<a href="\1">\1</a>', t)
    t = re.sub(r'(?<![\w/.])@(cargooapp)\b', r'<a href="https://t.me/\1">@\1</a>', t)
    t = re.sub(r'\b([\w.+-]+@[\w-]+\.[\w.]+)\b', r'<a href="mailto:\1">\1</a>', t)
    return t


def parse_md(path):
    """→ (заголовок, мета-строка, [(заголовок раздела, html)])"""
    title, meta, sections, cur, buf, lst = '', '', [], None, [], None
    def flush_par():
        nonlocal buf
        if buf and cur is not None: cur[1].append('<p>' + '<br>'.join(inline(x) for x in buf) + '</p>')
        buf = []
    def flush_list():
        nonlocal lst
        if lst and cur is not None: cur[1].append(f'<{lst[0]}>' + ''.join(f'<li>{inline(x)}</li>' for x in lst[1]) + f'</{lst[0]}>')
        lst = None
    for raw in open(path, encoding='utf-8').read().split('\n'):
        line = raw.rstrip()
        if line.startswith('# '): title = line[2:].strip(); continue
        if cur is None and line.startswith('**') and not title == '': meta = meta or line; continue
        if line.startswith('## '):
            flush_par(); flush_list(); cur = [line[3:].strip(), []]; sections.append(cur); continue
        if line.startswith('### '):
            flush_par(); flush_list(); cur[1].append(f'<h3>{inline(line[4:].strip())}</h3>'); continue
        m = re.match(r'^(-|\d+\.)\s+(.*)$', line)
        if m:
            flush_par(); kind = 'ol' if m.group(1)[0].isdigit() else 'ul'
            if not lst or lst[0] != kind: flush_list(); lst = [kind, []]
            lst[1].append(m.group(2)); continue
        if not line: flush_par(); flush_list(); continue
        flush_list(); buf.append(line)
    flush_par(); flush_list()
    return title, meta, [(h, ''.join(b)) for h, b in sections]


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
<footer><div class="wrap"><span>© 2026 BinaTeam · moonchq@proton.me</span><a href="{prefix}index.html">{T[lang]['home']}</a><a href="{prefix}terms.html">{T[lang]['terms']}</a><a href="{prefix}privacy.html">{T[lang]['privacy']}</a><span class="sp"></span><a href="https://t.me/{BOT}">@{BOT}</a></div></footer>
</body></html>"""


def doc(lang, key):
    t = T[lang]
    title, meta, sections = parse_md(os.path.join(LEGAL, f'{key}.{lang}.md'))
    toc = ''.join(f'<a href="#s{i + 1}">{html.escape(h)}</a>' for i, (h, _) in enumerate(sections))
    cards = ''.join(f'<section class="card" id="s{i + 1}"><h2><em>{i + 1:02d}</em>{html.escape(h)}</h2>{body}</section>' for i, (h, body) in enumerate(sections))
    body = f"""<main class="wrap doc"><span class="kicker">Cargoo</span><h1>{html.escape(title or t[key])}</h1>
<div class="meta">{inline(meta.replace('**', ''))}</div><nav class="toc">{toc}</nav>{cards}</main>"""
    return page(lang, f"{title or t[key]} — Cargoo", body, key + '.html', '')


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
        for name, content in (('index.html', home(lang)), ('terms.html', doc(lang, 'terms')), ('privacy.html', doc(lang, 'privacy'))):
            with open(os.path.join(d, name), 'w') as f:
                f.write(content)
    print('ok', ROOT)


if __name__ == '__main__':
    main()
