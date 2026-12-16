"""產生 LINE 圖文選單圖片（大型 2500x1686，六格 3x2，PNG/JPEG，1 MB 以內）。
官方帳號後台的版型 A B C 在上排、D E F 在下排，順序和 BUTTONS 一樣。
用法：python tools/make_richmenu.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "line-richmenu"
FONT = "C:/Windows/Fonts/msjhbd.ttc"
FONT_LIGHT = "C:/Windows/Fonts/msjh.ttc"
BRAND = (31, 111, 84)
BRAND_DARK = (22, 84, 63)
CREAM = (246, 248, 247)
INK = (29, 42, 36)
MUTED = (95, 111, 103)
WHITE = (255, 255, 255)
ACCENT = (230, 119, 0)

BUTTONS = [
    ("camera", "回報問題", "到家再回報也可以", True),
    ("map", "看地圖", "在地圖上操作", False),
    ("hand", "附近需要幫忙", "路過幫忙看一下", False),
    ("share", "分享給親友", "一起讓路變好", False),
    ("chat", "社群討論", "Threads 熱點動態", False),
    ("help", "怎麼用", "回報方式說明", False),
]


def icon(d, kind, cx, cy, s, fg, bg):
    """s = 圖示大小（約略直徑）。全部用簡單幾何形狀畫，不依賴 emoji 字型。"""
    w = max(8, s // 14)
    if kind == "camera":
        d.rounded_rectangle([cx - s * .5, cy - s * .28, cx + s * .5, cy + s * .38], radius=s * .1, fill=fg)
        d.rounded_rectangle([cx - s * .18, cy - s * .42, cx + s * .18, cy - s * .2], radius=s * .05, fill=fg)
        r = s * .22
        d.ellipse([cx - r, cy + .05 * s - r, cx + r, cy + .05 * s + r], fill=bg)
        r2 = s * .13
        d.ellipse([cx - r2, cy + .05 * s - r2, cx + r2, cy + .05 * s + r2], fill=fg)
        d.ellipse([cx + s * .32, cy - s * .18, cx + s * .4, cy - s * .1], fill=bg)
    elif kind == "map":
        # 摺頁地圖＋圖釘
        mw, mh = s * .9, s * .62
        x0, y0 = cx - mw / 2, cy - s * .12
        third = mw / 3
        pts = [(x0, y0 + s * .06), (x0 + third, y0), (x0 + 2 * third, y0 + s * .06), (x0 + mw, y0),
               (x0 + mw, y0 + mh - s * .06), (x0 + 2 * third, y0 + mh), (x0 + third, y0 + mh - s * .06), (x0, y0 + mh)]
        d.polygon(pts, fill=fg)
        for k in (1, 2):
            xx = x0 + k * third
            d.line([(xx, y0 + (0 if k == 1 else s * .06) + w), (xx, y0 + mh - (s * .06 if k == 1 else 0) - w)], fill=bg, width=max(4, w // 2))
        r = s * .2
        top = cy - s * .52
        tip = cy + s * .12
        g = w * .8
        d.ellipse([cx - r - g, top - g, cx + r + g, top + 2 * r + g], fill=bg)
        d.polygon([(cx - (r + g) * .86, top + r * 1.5), (cx + (r + g) * .86, top + r * 1.5), (cx, tip + g * 1.6)], fill=bg)
        d.ellipse([cx - r, top, cx + r, top + 2 * r], fill=ACCENT)
        d.polygon([(cx - r * .86, top + r * 1.5), (cx + r * .86, top + r * 1.5), (cx, tip)], fill=ACCENT)
        ri = r * .4
        d.ellipse([cx - ri, top + r - ri, cx + ri, top + r + ri], fill=WHITE)
    elif kind == "hand":
        # 人像＋「這一區」的圖釘徽章
        hx, hy, hr = cx - s * .1, cy - s * .2, s * .19
        d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=fg)
        d.pieslice([hx - s * .4, cy + s * .04, hx + s * .4, cy + s * .84], 180, 360, fill=fg)
        bx, by, br = cx + s * .3, cy + s * .16, s * .21
        d.ellipse([bx - br - w, by - br - w, bx + br + w, by + br + w], fill=bg)
        d.ellipse([bx - br, by - br, bx + br, by + br], fill=ACCENT)
        sr = br * .62
        d.polygon([(bx, by - sr), (bx + sr * .3, by - sr * .3), (bx + sr, by), (bx + sr * .3, by + sr * .3),
                   (bx, by + sr), (bx - sr * .3, by + sr * .3), (bx - sr, by), (bx - sr * .3, by - sr * .3)], fill=WHITE)
    elif kind == "share":
        # 三個圓點連線（常見的分享符號）
        r = s * .15
        pts = [(cx + s * .3, cy - s * .32), (cx - s * .3, cy), (cx + s * .3, cy + s * .32)]
        lw = int(w * 1.6)
        d.line([pts[0], pts[1]], fill=fg, width=lw)
        d.line([pts[1], pts[2]], fill=fg, width=lw)
        for i, (px, py) in enumerate(pts):
            d.ellipse([px - r, py - r, px + r, py + r], fill=ACCENT if i == 1 else fg)
    elif kind == "medal":
        # 緞帶＋獎章＋星星
        rw = s * .16
        d.polygon([(cx - s * .3, cy - s * .5), (cx - s * .3 + rw, cy - s * .5), (cx + s * .02, cy - s * .02), (cx - s * .14, cy + s * .04)], fill=fg)
        d.polygon([(cx + s * .3, cy - s * .5), (cx + s * .3 - rw, cy - s * .5), (cx - s * .02, cy - s * .02), (cx + s * .14, cy + s * .04)], fill=fg)
        r = s * .3
        my = cy + s * .18
        d.ellipse([cx - r - w, my - r - w, cx + r + w, my + r + w], fill=bg)
        d.ellipse([cx - r, my - r, cx + r, my + r], fill=ACCENT)
        import math
        sr, si = r * .62, r * .26
        star = []
        for k in range(10):
            a = -math.pi / 2 + k * math.pi / 5
            rr = sr if k % 2 == 0 else si
            star.append((cx + rr * math.cos(a), my + rr * math.sin(a)))
        d.polygon(star, fill=WHITE)
    elif kind == "chat":
        # 兩個對話框（不用任何平台的商標）
        d.rounded_rectangle([cx - s * .5, cy - s * .42, cx + s * .2, cy + s * .08], radius=s * .14, fill=fg)
        d.polygon([(cx - s * .36, cy + s * .04), (cx - s * .18, cy + s * .04), (cx - s * .4, cy + s * .22)], fill=fg)
        x0, y0, x1, y1 = cx - s * .16, cy - s * .12, cx + s * .52, cy + s * .36
        d.rounded_rectangle([x0 - w, y0 - w, x1 + w, y1 + w], radius=s * .14, fill=bg)
        d.rounded_rectangle([x0, y0, x1, y1], radius=s * .13, fill=ACCENT)
        d.polygon([(x1 - s * .18, y1 - s * .04), (x1 - s * .02, y1 - s * .04), (x1 + s * .02, y1 + s * .16)], fill=ACCENT)
        for k in range(3):
            r = s * .04
            dx = cx + s * .18 + (k - 1) * s * .14
            d.ellipse([dx - r, cy + s * .12 - r, dx + r, cy + s * .12 + r], fill=WHITE)
    elif kind == "help":
        r = s * .46
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=fg, width=int(w * 1.3))
        f = ImageFont.truetype(FONT, int(s * .62))
        d.text((cx, cy + s * .02), "?", font=f, fill=fg, anchor="mm")


def cell(img, box, btn, primary, size):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    pad = 18
    bg = BRAND if primary else WHITE
    fg = WHITE if primary else BRAND
    d.rounded_rectangle([x0 + pad, y0 + pad, x1 - pad, y1 - pad], radius=56, fill=bg)
    kind, title, sub, _ = btn
    cx = (x0 + x1) // 2
    h = y1 - y0
    if size == "large":
        icon(d, kind, cx, y0 + h * .34, int(h * .3), fg, bg)
        d.text((cx, y0 + h * .66), title, font=ImageFont.truetype(FONT, 118), fill=WHITE if primary else INK, anchor="mm")
        d.text((cx, y0 + h * .81), sub, font=ImageFont.truetype(FONT_LIGHT, 68), fill=(214, 236, 226) if primary else MUTED, anchor="mm")
    else:
        icon(d, kind, cx, y0 + h * .37, int(h * .34), fg, bg)
        d.text((cx, y0 + h * .76), title, font=ImageFont.truetype(FONT, 92 if len(title) < 6 else 80), fill=WHITE if primary else INK, anchor="mm")


def make():
    W, H = 2500, 1686
    img = Image.new("RGB", (W, H), CREAM)
    xs = [0, 833, 1667, 2500]
    boxes = [(xs[c], r * 843, xs[c + 1], (r + 1) * 843) for r in range(2) for c in range(3)]
    for b, btn in zip(boxes, BUTTONS):
        cell(img, b, btn, btn[3], "large")
    OUT.mkdir(exist_ok=True)
    p = OUT / "richmenu-large.png"
    img.save(p, optimize=True)
    if p.stat().st_size > 1_000_000:
        p.unlink()
        p = p.with_suffix(".jpg")
        img.save(p, quality=90)
    print(p.name, img.size, round(p.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    make()
