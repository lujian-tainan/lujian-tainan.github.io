"""產生 LINE 圖文選單圖片（LINE 規格：大型 2500x1686、小型 2500x843，PNG/JPEG，1 MB 以內）。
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
    ("map", "看地圖", "大家遇到的問題", False),
    ("hand", "我想當觀察員", "幫你這區補照片", False),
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


def make(size):
    W, H = (2500, 1686) if size == "large" else (2500, 843)
    img = Image.new("RGB", (W, H), CREAM)
    if size == "large":
        boxes = [(0, 0, 1250, 843), (1250, 0, 2500, 843), (0, 843, 1250, 1686), (1250, 843, 2500, 1686)]
    else:
        boxes = [(i * 625, 0, (i + 1) * 625, 843) for i in range(4)]
    for b, btn in zip(boxes, BUTTONS):
        cell(img, b, btn, btn[3], size)
    OUT.mkdir(exist_ok=True)
    p = OUT / f"richmenu-{size}.png"
    img.save(p, optimize=True)
    if p.stat().st_size > 1_000_000:
        p.unlink()
        p = p.with_suffix(".jpg")
        img.save(p, quality=90)
    print(p.name, img.size, round(p.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    make("large")
    make("small")
