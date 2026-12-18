"""Explicit, offline migration of the original sample seating only."""
import argparse
from pathlib import Path
import sqlite3

from scripts.seed import sample_tables


def update(path: Path, apply=False):
    uri = path.resolve(strict=True).as_uri() + ("?mode=rw" if apply else "?mode=ro")
    conn = sqlite3.connect(uri, uri=True)
    try:
        conn.execute("BEGIN IMMEDIATE" if apply else "BEGIN")
        rows = conn.execute("SELECT code, area_name, capacity, status FROM tables ORDER BY code").fetchall()
        expected = sample_tables()
        old = [(code, area, (6 if i % 3 == 0 else 4) if code.startswith("T1")
                else (8 if i % 5 == 0 else 4))
               for code, area, _ in expected for i in [int(code[-2:])]]
        actual = [r[:3] for r in rows]
        if actual == expected:
            print("Đã đủ 150 chỗ. Không thay đổi.")
            return
        if actual != old or any(row[3] != "AVAILABLE" for row in rows):
            raise ValueError("Chỉ áp dụng cho 25 bàn trống đúng cấu hình mẫu 118 chỗ.")
        for (code, _, before), (_, _, after) in zip(actual, expected):
            if before != after:
                print(code, before, "->", after)
        if apply:
            conn.executemany("UPDATE tables SET capacity=? WHERE code=?",
                             [(size, code) for code, _, size in expected])
            conn.commit()
        print("APPLIED" if apply else "DRY RUN", "118 -> 150")
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("database", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    update(args.database, args.apply)
