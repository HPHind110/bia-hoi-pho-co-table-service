"""Sinh báo cáo kiểm thử Markdown từ kết quả pytest.

Chạy:  REPORT_JSON=test_results.json python -m pytest -v
       python -m scripts.make_test_report test_results.json KetQua_PyTest.md
"""
import json
import platform
import re
import sys

src = sys.argv[1] if len(sys.argv) > 1 else "test_results.json"
dst = sys.argv[2] if len(sys.argv) > 2 else "KetQua_PyTest.md"
data = json.load(open(src, encoding="utf-8"))
rows = data["results"]
passed = sum(r["outcome"] == "passed" for r in rows)

lines = [
    "# Kết quả kiểm thử tự động Backend (B1)",
    "",
    f"- Thời điểm chạy: {data['finished_at']} (giờ máy chạy test)",
    f"- Môi trường: Python {platform.python_version()}, {platform.system()} {platform.machine()}",
    f"- Lệnh: `REPORT_JSON=test_results.json python -m pytest -v`",
    f"- Tổng: **{len(rows)} ca — {passed} đạt, {len(rows) - passed} không đạt**",
    "",
    "| # | Mã TC | Mô tả (kết quả mong đợi) | Hàm kiểm thử | Kết quả | Thời gian (s) |",
    "|---|---|---|---|---|---|",
]
for i, r in enumerate(rows, 1):
    doc = r["doc"]
    m = re.match(r"(TC\d+\w?(?: \([^)]*\))?|E2E|Quy ước|Ma trận quyền[^–]*)\s*–\s*(.*)", doc)
    tc, desc = (m.group(1).strip(), m.group(2)) if m else ("", doc)
    fn = r["nodeid"].split("::")[-1]
    res = "Đạt" if r["outcome"] == "passed" else "**Không đạt**"
    lines.append(f"| {i} | {tc} | {desc.replace('|', '/')} | `{fn}` | {res} | {r['duration']} |")
open(dst, "w", encoding="utf-8").write("\n".join(lines) + "\n")
print(f"Đã ghi {dst}: {passed}/{len(rows)} đạt")
