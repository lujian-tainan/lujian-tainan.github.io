"""
產生「加 LINE 好友」海報：A4 列印版（PNG＋PDF，300 dpi）與社群版（1080x1350）。

QR code 用 LINE 官方帳號後台提供的官方圖片（不自己產生，避免網址打錯）：
  LINE Official Account Manager → 主頁 → 增加好友 → 加入好友指南 → 下載 QR code
存成 line-richmenu/line-qr.png 後執行：
  python tools/make_poster.py
也可以指定其他路徑：python tools/make_poster.py --qr 路徑\\qr.png --map-url lujian-tainan.github.io
沒有 QR 圖片時，會在 QR 位置畫一個「範例」框，方便先看版面。
"""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "line-richmenu"
BOLD = "C:/Windows/Fonts/msjhbd.ttc"
REG = "C:/Windows/Fonts/msjh.ttc"
BRAND = (31, 111, 84)
BRAND_SOFT = (231, 242, 237)
INK = (29, 42, 36)
MUTED = (95, 111, 103)
CREAM = (246, 248, 247)
WHITE = (255, 255, 255)
ACCENT = (230, 119, 0)
WARN_BG = (255, 244, 229)

HEADLINE = ["路上遇到的問題，", "說出來，就會被看見"]
SUB = "不管開車、騎車或走路，遇到的問題都能回報，到家再說就好"
STEPS = [
    ("加 LINE 好友", "掃右邊的 QR code"),
    ("傳位置、點幾個按鈕", "不用打字，照片選填"),
    ("在地圖上一起看見", "同一個問題的人數會累積，\n也標出誰可以處理"),
]
SAFETY = "移動中請不要操作手機，停下來或到家再回報就好。"
FOOTER = "路見臺南是民間第三方平台，不代表任何政府機關或政黨。"


def font(path, px):
    return ImageFont.truetype(path, int(px))


def fit_qr(qr_path, size):
    if qr_path and Path(qr_path).exists():
        q = Image.open(qr_path).convert("RGB")
        w, h = q.size
        if abs(w - h) > min(w, h) * 0.05:
            print(f"注意：{qr_path} 不是正方形（{w}x{h}），看起來不是單純的 QR code 圖片，先用範例框。請改存 LINE Developers Console 裡自己帳號的 QR code。")
        else:
            return q.resize((size, size), Image.NEAREST), True
    q = Image.new("RGB", (size, size), WHITE)
    d = ImageDraw.Draw(q)
    d.rectangle([0, 0, size - 1, size - 1], outline=MUTED, width=max(4, size // 80))
    d.line([(0, 0), (size, size)], fill=(210, 216, 213), width=max(3, size // 120))
    d.line([(0, size), (size, 0)], fill=(210, 216, 213), width=max(3, size // 120))
    d.rectangle([size * .18, size * .38, size * .82, size * .62], fill=WHITE)
    d.text((size / 2, size * .45), "範例", font=font(BOLD, size * .12), fill=ACCENT, anchor="mm")
    d.text((size / 2, size * .56), "放 LINE 官方 QR code", font=font(REG, size * .055), fill=MUTED, anchor="mm")
    return q, False


def step_badge(d, x, y, r, n):
    d.ellipse([x - r, y - r, x + r, y + r], fill=BRAND)
    d.text((x, y), str(n), font=font(BOLD, r * 1.2), fill=WHITE, anchor="mm")


def draw_poster(W, H, qr_img, map_url, layout):
    u = W / 1000  # 以寬度 1000 為基準的單位
    a4 = layout == "a4"
    img = Image.new("RGB", (W, H), CREAM)
    d = ImageDraw.Draw(img)

    # 頂部品牌列
    bar = 120 * u
    d.rectangle([0, 0, W, bar], fill=BRAND)
    d.text((60 * u, bar / 2), "路見臺南", font=font(BOLD, 52 * u), fill=WHITE, anchor="lm")
    d.text((W - 60 * u, bar / 2), "臺南交通問題地圖", font=font(REG, 32 * u), fill=(214, 236, 226), anchor="rm")

    # 標題
    y = bar + (60 if a4 else 55) * u
    for line in HEADLINE:
        d.text((60 * u, y), line, font=font(BOLD, 72 * u), fill=INK, anchor="la")
        y += 96 * u
    y += 8 * u
    d.text((60 * u, y), SUB, font=font(REG, 31 * u), fill=MUTED, anchor="la")
    y += (65 if a4 else 62) * u

    # 主卡片：左邊三步驟，右邊 QR
    card_h = 480 * u
    d.rounded_rectangle([40 * u, y, W - 40 * u, y + card_h], radius=36 * u, fill=WHITE)
    qr_size = qr_img.size[0]
    qx = int(W - 80 * u - qr_size)
    qy = int(y + 40 * u)
    img.paste(qr_img, (qx, qy))
    d.text((qx + qr_size / 2, qy + qr_size + 40 * u), "用 LINE 掃描加入好友", font=font(BOLD, 29 * u), fill=BRAND, anchor="mm")

    sy = y + 55 * u
    for i, (t, sub) in enumerate(STEPS, 1):
        step_badge(d, 100 * u, sy + 22 * u, 30 * u, i)
        d.text((150 * u, sy), t, font=font(BOLD, 37 * u), fill=INK, anchor="la")
        d.multiline_text((150 * u, sy + 54 * u), sub, font=font(REG, 26 * u), fill=MUTED, anchor="la", spacing=8 * u)
        sy += 135 * u
    y += card_h + 30 * u

    # 安全提醒
    sh = 90 * u
    d.rounded_rectangle([40 * u, y, W - 40 * u, y + sh], radius=24 * u, fill=WARN_BG)
    d.rectangle([40 * u, y + 18 * u, 48 * u, y + sh - 18 * u], fill=ACCENT)
    d.text((80 * u, y + sh / 2), SAFETY, font=font(BOLD, 29 * u), fill=(146, 64, 14), anchor="lm")
    y += sh + 30 * u

    # 邀請一起幫忙（只有 A4 放得下）
    if a4:
        rh = 165 * u
        d.rounded_rectangle([40 * u, y, W - 40 * u, y + rh], radius=24 * u, fill=BRAND_SOFT)
        d.text((80 * u, y + 45 * u), "也想幫你家附近的路？", font=font(BOLD, 34 * u), fill=BRAND, anchor="lm")
        d.text((80 * u, y + 92 * u), "加好友後按「附近需要幫忙」，傳個位置就知道哪裡需要人看一下。", font=font(REG, 26 * u), fill=INK, anchor="lm")
        d.text((80 * u, y + 132 * u), "路過時補張照片、說一聲修好了沒，不用申請、不用公開身分。", font=font(REG, 26 * u), fill=INK, anchor="lm")
        y += rh + 30 * u

    footer_top = H - 130 * u
    if y > footer_top:
        raise SystemExit(f"{layout} 版面超出 {int((y - footer_top) / u)} 單位，請縮短文字")
    d.text((W / 2, H - 95 * u), "地圖：" + map_url, font=font(BOLD, 32 * u), fill=INK, anchor="mm")
    d.text((W / 2, H - 45 * u), FOOTER, font=font(REG, 23 * u), fill=MUTED, anchor="mm")
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--qr", default=str(OUT / "line-qr.png"))
    ap.add_argument("--map-url", default="lujian-tainan.github.io")
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)

    # A4 直式 300 dpi
    W, H = 2480, 3508
    qr, real = fit_qr(a.qr, int(360 * W / 1000))
    a4 = draw_poster(W, H, qr, a.map_url, "a4")
    a4.save(OUT / "poster-a4.png", optimize=True)
    a4.save(OUT / "poster-a4.pdf", resolution=300)

    # 社群版 1080x1350（IG／Threads 直式）
    W, H = 1080, 1350
    qr, _ = fit_qr(a.qr, int(360 * W / 1000))
    social = draw_poster(W, H, qr, a.map_url, "social")
    social.save(OUT / "poster-social.png", optimize=True)

    print("已產生 poster-a4.png、poster-a4.pdf、poster-social.png", "" if real else "（QR 為範例框，請放入 line-qr.png 後重跑）")


if __name__ == "__main__":
    main()
