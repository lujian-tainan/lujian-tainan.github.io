"""產生 LINE 官方帳號、Threads、Instagram 用的大頭照（1080x1080 正方形，平台會裁成圓形）。
用法：python tools/make_avatar.py
輸出：line-richmenu/avatar-a.png（文字款）、avatar-b.png（圖釘款）、avatar-preview.png（縮小成圓形的樣子）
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


def preview(imgs):
    sizes = [320, 120, 56, 36]
    W = sum(sizes) + 40 * (len(sizes) + 1)
    H = (sizes[0] + 40) * len(imgs) + 40
    pv = Image.new("RGB", (W, H), (240, 242, 241))
    y = 40
    for im in imgs:
        x = 40
        for s in sizes:
            pv.paste(circle(im, s), (x, y + (sizes[0] - s) // 2))
            x += s + 40
        y += sizes[0] + 40
    return pv


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    a, b = avatar_text(), avatar_pin()
    a.save(OUT / "avatar-a.png", optimize=True)
    b.save(OUT / "avatar-b.png", optimize=True)
    preview([a, b]).save(OUT / "avatar-preview.png")
    for n in ("avatar-a.png", "avatar-b.png", "avatar-preview.png"):
        print(n, round((OUT / n).stat().st_size / 1024), "KB")
