import sys, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont
S = sys.argv[1]; OUT = sys.argv[2]
R = S + '/fix8/r/'
FT = ImageFont.truetype(S + '/fonts/exo2-800i.ttf', 92); FS = ImageFont.truetype(S + '/fonts/exo2-800i.ttf', 30)
W, H = 1200, 600
B = {  # раздел: (EN, RU, машина, цвет)
  'menu': ('CARGOO', 'CARGOO', '251-0', (255, 106, 43)),
  'top': ('TOP PLAYERS', 'ТОП ИГРОКОВ', '842-0', (244, 182, 63)),
  'profile': ('PROFILE', 'ПРОФИЛЬ', '151-0', (90, 162, 255)),
  'ref': ('INVITE FRIENDS', 'ДРУЗЬЯ', '748-2', (53, 201, 127)),
  'settings': ('SETTINGS', 'НАСТРОЙКИ', '917-0', (150, 160, 175)),
  'howto': ('HOW TO PLAY', 'КАК ИГРАТЬ', '451-0y', (179, 123, 255)),
  'help': ('HELP', 'ПОМОЩЬ', '350-0', (60, 200, 230)),
  'rules': ('RULES', 'ПРАВИЛА', '353-1', (255, 82, 87)),
  'stats': ('STATISTICS', 'СТАТИСТИКА', '154-0', (120, 130, 255)),
  'groups': ('GROUPS', 'ГРУППЫ', '352-0', (255, 130, 60)),
  'support': ('SUPPORT', 'ПОДДЕРЖКА', '843-0', (50, 210, 190)),
  'consent': ('ONE LAST STEP', 'ПОСЛЕДНИЙ ШАГ', '450-0', (255, 106, 43)),
  'lang': ('WELCOME', 'ДОБРО ПОЖАЛОВАТЬ', '252-0', (255, 106, 43)),
}
def banner(key, title, car, col):
    bg = Image.new('RGB', (W, H), (12, 12, 15))
    g = Image.new('L', (W, H), 0); ImageDraw.Draw(g).ellipse([520, 40, 1260, 640], fill=255); g = g.filter(ImageFilter.GaussianBlur(150))
    dim = tuple(int(c * .55) for c in col)
    im = Image.composite(Image.new('RGB', (W, H), dim), bg, g).convert('RGBA')
    d = ImageDraw.Draw(im, 'RGBA')
    for i in range(-6, 14):  # косые линии скорости
        x = i * 110; d.line([(x, H), (x + 260, 0)], fill=(255, 255, 255, 6), width=2)
    for k in range(60): d.rectangle([0, 470 + k * 2, W, 472 + k * 2], fill=(0, 0, 0, int(k * 1.0)))
    c = Image.open(R + car + '.png').convert('RGBA'); c = c.crop(c.getbbox()); c.thumbnail((620, 330), Image.LANCZOS)
    cx, cy = 1180 - c.width, 470 - c.height
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([cx + 30, 440, cx + c.width - 20, 495], fill=(0, 0, 0, 200))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(16)))
    refl = c.transpose(Image.FLIP_TOP_BOTTOM); a = refl.split()[3]
    grad = Image.linear_gradient('L').resize(refl.size).point(lambda v: max(0, 70 - v))
    refl.putalpha(Image.composite(grad, Image.new('L', refl.size, 0), a))
    im.alpha_composite(refl, (cx, 470)); im.alpha_composite(c, (cx, cy))
    d = ImageDraw.Draw(im, 'RGBA')
    d.rounded_rectangle([60, 56, 104, 100], 11, fill=col + (255,)); d.text((120, 58), 'CARGOO', font=FS, fill=(245, 245, 247))
    maxw = cx - 70
    words = title.split(' ')
    def fit(lines):
        for size in range(96, 46, -4):
            f = ImageFont.truetype(S + '/fonts/exo2-800i.ttf', size)
            if all(f.getlength(l) <= maxw for l in lines): return f, size
        return None, 0
    f, size = fit([title])
    if len(words) > 1:
        half = (len(words) + 1) // 2
        f2, s2 = fit([' '.join(words[:half]), ' '.join(words[half:])])
        if s2 > size + 8: f, size, lines = f2, s2, [' '.join(words[:half]), ' '.join(words[half:])]
        else: lines = [title]
    else: lines = [title]
    if not f: f = ImageFont.truetype(S + '/fonts/exo2-800i.ttf', 48); size = 48
    y = 300 - (len(lines) - 1) * int(size * .55)
    for ln in lines:
        d.text((58, y), ln, font=f, fill=(245, 245, 247)); y += int(size * 1.02)
    d.rounded_rectangle([62, y + 18, 182, y + 26], 4, fill=col + (255,))
    return im.convert('RGB')
for k, (en, ru, car, col) in B.items():
    for lang, t in (('en', en), ('ru', ru)):
        banner(k, t, car, col).save(f'{OUT}/{k}-{lang}.jpg', quality=84)
print(len(B))
