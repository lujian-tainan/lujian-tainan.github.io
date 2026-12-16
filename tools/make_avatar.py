"""產生 LINE 官方帳號、Threads、Instagram 用的大頭照（1080x1080 正方形，平台會裁成圓形）。
用法：python tools/make_avatar.py
輸出：line-richmenu/avatar-a.png 到 avatar-h.png（八款），avatar-preview.png（縮小成圓形的對照圖）
重要內容都放在中間 70% 的圓裡，裁成圓形也不會被切到。
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "line-richmenu"
FONT = "C:/Windows/Fonts/msjhbd.ttc"
BRAND = (31, 111, 84)
ACCENT = (230, 119, 0)
WHITE = (255, 255, 255)
S = 1080


def road(d, cy, width):
    """畫面下方一條路：白色虛線。"""
    seg, gap = 70, 46
    x = S * .2
    while x < S * .8:
        d.rounded_rectangle([x, cy - width / 2, min(x + seg, S * .8), cy + width / 2], radius=width / 2, fill=WHITE)
        x += seg + gap


def pin(d, cx, top, r, color, hole=WHITE):
    tip = top + r * 3.1
    d.ellipse([cx - r, top, cx + r, top + 2 * r], fill=color)
    d.polygon([(cx - r * .88, top + r * 1.45), (cx + r * .88, top + r * 1.45), (cx, tip)], fill=color)
    hr = r * .42
    d.ellipse([cx - hr, top + r - hr, cx + hr, top + r + hr], fill=hole)


def avatar_text():
    """A：「路見」兩個大字＋橘色圖釘點在「見」旁，下方一條路。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, 330)
    d.text((S / 2, S * .45), "路見", font=f, fill=WHITE, anchor="mm")
    pin(d, S * .78, S * .17, 46, ACCENT)
    road(d, S * .72, 30)
    return img


def avatar_pin():
    """B：大圖釘站在路上，圖釘裡是「南」字。字少，縮很小也認得出來。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    r = 200
    top = S * .16
    pin(d, S / 2, top, r, ACCENT, hole=ACCENT)
    f = ImageFont.truetype(FONT, 250)
    d.text((S / 2, top + r * 1.02), "南", font=f, fill=WHITE, anchor="mm")
    road(d, S * .8, 32)
    return img


def circle(img, size):
    small = img.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGB", (size, size), (240, 242, 241))
    out.paste(small, (0, 0), mask)
    return out


CREAM = (246, 243, 234)
INK = (29, 42, 36)
FONT_LIGHT = "C:/Windows/Fonts/msjh.ttc"


def avatar_eye():
    """C：一隻眼睛，瞳孔是圖釘 ——「路見」= 在路上看見。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    cx, cy, w, h = S / 2, S * .5, S * .62, S * .36
    # 眼形：上下兩條弧線圍成的杏仁形
    import math
    pts = []
    for k in range(61):
        t = k / 60
        x = cx - w / 2 + w * t
        pts.append((x, cy - h * .55 * math.sin(math.pi * t)))
    for k in range(60, -1, -1):
        t = k / 60
        x = cx - w / 2 + w * t
        pts.append((x, cy + h * .55 * math.sin(math.pi * t)))
    d.polygon(pts, fill=WHITE)
    r = h * .4
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=ACCENT)
    pin(d, cx, cy - r * .62, r * .36, WHITE, hole=ACCENT)
    return img


def avatar_bubble():
    """D：對話框裡有圖釘 —— 說出你在路上遇到的問題。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = S * .2, S * .22, S * .8, S * .7
    d.rounded_rectangle([x0, y0, x1, y1], radius=90, fill=WHITE)
    d.polygon([(S * .32, y1 - 10), (S * .46, y1 - 10), (S * .3, S * .82)], fill=WHITE)
    pin(d, S / 2, S * .3, 82, ACCENT)
    return img


def avatar_road():
    """E：往遠方延伸的路，地平線上一個圖釘。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    hy = S * .46
    d.polygon([(S * .47, hy), (S * .53, hy), (S * .86, S * .92), (S * .14, S * .92)], fill=(22, 84, 63))
    d.line([(S * .47, hy), (S * .14, S * .92)], fill=WHITE, width=16)
    d.line([(S * .53, hy), (S * .86, S * .92)], fill=WHITE, width=16)
    for k in range(5):
        t0, t1 = .08 + k * .19, .08 + k * .19 + .1
        y0, y1 = hy + (S * .92 - hy) * t0, hy + (S * .92 - hy) * t1
        w0, w1 = 4 + 18 * t0, 4 + 18 * t1
        d.polygon([(S / 2 - w0, y0), (S / 2 + w0, y0), (S / 2 + w1, y1), (S / 2 - w1, y1)], fill=WHITE)
    pin(d, S / 2, S * .14, 74, ACCENT)
    return img


def avatar_light():
    """F：淺色底版（米白底、綠圖釘、橘色路），在深色模式和一堆綠色大頭照裡比較跳。"""
    img = Image.new("RGB", (S, S), CREAM)
    d = ImageDraw.Draw(img)
    r = 190
    pin(d, S / 2, S * .17, r, BRAND, hole=CREAM)
    seg, gap, x, cy = 70, 46, S * .2, S * .8
    while x < S * .8:
        d.rounded_rectangle([x, cy - 16, min(x + seg, S * .8), cy + 16], radius=16, fill=ACCENT)
        x += seg + gap
    return img


def avatar_badge():
    """G：單一個「路」字＋外圈，像路牌或印章，縮小也清楚。"""
    img = Image.new("RGB", (S, S), BRAND)
    d = ImageDraw.Draw(img)
    r = S * .36
    d.ellipse([S / 2 - r, S / 2 - r, S / 2 + r, S / 2 + r], outline=WHITE, width=26)
    f = ImageFont.truetype(FONT, 400)
    d.text((S / 2, S * .49), "路", font=f, fill=WHITE, anchor="mm")
    br = 52
    bx, by = S / 2 + r * .72, S / 2 - r * .72
    d.ellipse([bx - br - 18, by - br - 18, bx + br + 18, by + br + 18], fill=BRAND)
    d.ellipse([bx - br, by - br, bx + br, by + br], fill=ACCENT)
    return img


def avatar_sign():
    """H：圓角方形路牌（像交通標誌），裡面是橘色圖釘和白色路。"""
    img = Image.new("RGB", (S, S), CREAM)
    d = ImageDraw.Draw(img)
    m = S * .19
    d.rounded_rectangle([m, m, S - m, S - m], radius=110, fill=BRAND)
    d.rounded_rectangle([m + 22, m + 22, S - m - 22, S - m - 22], radius=92, outline=WHITE, width=12)
    pin(d, S / 2, S * .27, 92, ACCENT)
    seg, gap, x, cy = 52, 34, S * .31, S * .7
    while x + seg <= S * .7:
        d.rounded_rectangle([x, cy - 13, min(x + seg, S * .7), cy + 13], radius=13, fill=WHITE)
        x += seg + gap
    return img


DESIGNS = [
    ("A", "文字「路見」", avatar_text),
    ("B", "圖釘「南」", avatar_pin),
    ("C", "眼睛＋圖釘", avatar_eye),
    ("D", "對話框＋圖釘", avatar_bubble),
    ("E", "延伸的路", avatar_road),
    ("F", "淺色底", avatar_light),
    ("G", "「路」字徽章", avatar_badge),
    ("H", "路牌", avatar_sign),
]


def preview(items):
    """每款一列：代號與名稱、四種縮小尺寸。"""
    sizes = [300, 120, 56, 36]
    label_w = 300
    W = label_w + sum(sizes) + 40 * (len(sizes) + 1)
    row = sizes[0] + 30
    H = row * len(items) + 30
    pv = Image.new("RGB", (W, H), (240, 242, 241))
    d = ImageDraw.Draw(pv)
    big = ImageFont.truetype(FONT, 90)
    small = ImageFont.truetype(FONT_LIGHT, 40)
    y = 30
    for code, name, im in items:
        d.text((40, y + sizes[0] / 2 - 30), code, font=big, fill=INK, anchor="lm")
        d.text((40, y + sizes[0] / 2 + 50), name, font=small, fill=(95, 111, 103), anchor="lm")
        x = label_w + 40
        for sz in sizes:
            pv.paste(circle(im, sz), (x, y + (sizes[0] - sz) // 2))
            x += sz + 40
        y += row
    return pv


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    items = []
    for code, name, fn in DESIGNS:
        im = fn()
        im.save(OUT / ("avatar-" + code.lower() + ".png"), optimize=True)
        items.append((code, name, im))
    preview(items).save(OUT / "avatar-preview.png")
    print("avatar-a 到 avatar-" + DESIGNS[-1][0].lower() + ".png、avatar-preview.png")
