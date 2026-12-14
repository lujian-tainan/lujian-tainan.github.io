"""把 apps-script/*.gs 合併成一個檔案，方便一次貼進 Apps Script 編輯器。
用法：python tools/bundle_gas.py  → 產生 dist/backend.gs
（Apps Script 所有檔案共用同一個全域範圍，所以合併成一個檔案效果相同。順序和本機測試一樣，依檔名排序。）
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "apps-script"
OUT = ROOT / "dist" / "backend.gs"

parts = ["// 路見臺南後端（由 tools/bundle_gas.py 從 apps-script/ 合併產生，請不要直接改這個檔案）\n"]
for f in sorted(SRC.glob("*.gs")):
    parts.append(f"\n// ===================== {f.name} =====================\n")
    parts.append(f.read_text(encoding="utf-8"))
OUT.parent.mkdir(exist_ok=True)
OUT.write_text("".join(parts), encoding="utf-8")
print(f"{OUT.relative_to(ROOT)}：{sum(1 for _ in SRC.glob('*.gs'))} 個檔案，{OUT.stat().st_size // 1024} KB")
