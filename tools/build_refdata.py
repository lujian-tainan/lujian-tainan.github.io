"""
把 tools/refdata/*.csv 轉成 site/data/*.json，並檢查格式。
後端的 importRefData() 每月從網站讀這些 JSON，寫進試算表。

用法：python tools/build_refdata.py
CSV 可以用 Excel 或 Google 試算表編輯（存成 UTF-8 CSV）。
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "refdata"
OUT = ROOT / "site" / "data"

COLUMNS = {
    "councilors": ["council_district", "towns", "name", "party", "term_start"],
    "agencies": ["topic", "condition", "city", "agency", "note"],
    "villages": ["village_code", "city", "town", "village", "chief", "council_district"],
}
TOPICS = {"road", "marking", "sidewalk", "intersection", "parking", "school", "scooter", "bus", "other"}


def read_csv(name):
    with open(SRC / f"{name}.csv", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    cols = COLUMNS[name]
    if rows and set(cols) - set(rows[0].keys()):
        raise SystemExit(f"{name}.csv 缺少欄位：{set(cols) - set(rows[0].keys())}")
    return [{c: (r.get(c) or "").strip() for c in cols} for r in rows if any((r.get(c) or "").strip() for c in cols)]


def validate(name, rows):
    errors = []
    for i, r in enumerate(rows, start=2):
        if name == "councilors":
            if not r["name"] or not r["council_district"]:
                errors.append(f"第 {i} 列：姓名或選區空白")
            if not r["towns"].endswith("區"):
                errors.append(f"第 {i} 列：towns 要寫完整區名，例如「東區、北區」")
        if name == "agencies":
            if r["topic"] not in TOPICS:
                errors.append(f"第 {i} 列：topic「{r['topic']}」不是已知的子議題代碼（可在 topics 分頁新增後，再加到這裡的 TOPICS）")
            if not r["agency"]:
                errors.append(f"第 {i} 列：agency 空白")
        if name == "villages":
            if not re.fullmatch(r"\d{11}", r["village_code"]):
                errors.append(f"第 {i} 列：village_code 要是 11 碼數字")
    return errors


def main():
    sources = json.loads((SRC / "sources.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    all_errors = []
    for name in COLUMNS:
        rows = read_csv(name)
        errs = validate(name, rows)
        all_errors += [f"{name}.csv {e}" for e in errs]
        meta = sources.get(name, {})
        data = {"updated": meta.get("updated", ""), "source": meta.get("source", ""), "note": meta.get("note", ""), "rows": rows}
        (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{name}: {len(rows)} 列")
    if all_errors:
        print("\n".join(all_errors))
        sys.exit(1)
    print("完成")


if __name__ == "__main__":
    main()
