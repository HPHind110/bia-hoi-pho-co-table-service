"""Dữ liệu mẫu cho demo/kiểm thử (API Contract mục 9: Backend cung cấp tài khoản, bàn, thực đơn mẫu).

- schema.sql của A2 không chứa dữ liệu/mật khẩu; script này chèn dữ liệu khi bảng còn trống.
- Quy mô theo giả định FullA.docx mục 1.1/1.3: 25 bàn, 2 khu vực.
- Mật khẩu demo lấy từ biến môi trường DEMO_PASSWORD (mặc định "123456") — CHỈ dùng để demo.

Chạy độc lập:  python -m scripts.seed
"""
import os

from app.core.security import PasswordHasher
from app.db.database import connect, init_db, utc_now

DEMO_USERS = [
    ("manager_demo", "Quản lý Demo", "MANAGER"),
    ("waiter_demo", "Phục vụ Demo 1", "WAITER"),
    ("waiter_demo2", "Phục vụ Demo 2", "WAITER"),
    ("kitchen_demo", "Bếp Demo", "KITCHEN"),
    ("bar_demo", "Quầy bar Demo", "KITCHEN"),
    ("cashier_demo", "Thu ngân Demo", "CASHIER"),
]

MENU = [
    # (tên, nhóm, giá VND)
    ("Bia hơi Hà Nội (cốc)", "DRINK", 15000),
    ("Bia hơi tháp 3 lít", "DRINK", 120000),
    ("Bia Trúc Bạch (chai)", "DRINK", 30000),
    ("Bia Sài Gòn (lon)", "DRINK", 20000),
    ("Coca-Cola", "DRINK", 15000),
    ("Nước suối", "DRINK", 10000),
    ("Trà đá", "DRINK", 5000),
    ("Lạc rang", "FOOD", 20000),
    ("Đậu phụ rán", "FOOD", 35000),
    ("Nem chua rán", "FOOD", 60000),
    ("Khoai tây chiên", "FOOD", 45000),
    ("Ngô chiên", "FOOD", 45000),
    ("Mực nướng", "FOOD", 150000),
    ("Gà rang muối", "FOOD", 180000),
    ("Lẩu thái hải sản", "FOOD", 250000),
    ("Rau muống xào tỏi", "FOOD", 40000),
]


def sample_tables():
    # Mỗi nhóm 5 bàn có 30 chỗ. Hai tầng lần lượt 90 và 60 chỗ.
    sizes = (4, 6, 6, 8, 6)
    return [(f"T{floor}-{i:02d}", f"Tầng {floor}", sizes[(i - 1) % len(sizes)])
            for floor, count in ((1, 15), (2, 10)) for i in range(1, count + 1)]


def seed(db_path: str | None = None) -> dict:
    init_db(db_path)
    password = os.environ.get("DEMO_PASSWORD", "123456")
    conn = connect(db_path)
    counts = {"users": 0, "tables": 0, "menu_items": 0}
    try:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
            for username, full_name, role in DEMO_USERS:
                conn.execute(
                    "INSERT INTO users (username, password_hash, full_name, role, is_active, created_at)"
                    " VALUES (?, ?, ?, ?, 1, ?)",
                    (username, PasswordHasher.hash(password), full_name, role, utc_now()),
                )
            counts["users"] = len(DEMO_USERS)
        if conn.execute("SELECT COUNT(*) FROM tables").fetchone()[0] == 0:
            rows = sample_tables()
            conn.executemany("INSERT INTO tables (code, area_name, capacity) VALUES (?, ?, ?)", rows)
            counts["tables"] = len(rows)
        if conn.execute("SELECT COUNT(*) FROM menu_items").fetchone()[0] == 0:
            conn.executemany("INSERT INTO menu_items (name, category, price) VALUES (?, ?, ?)", MENU)
            counts["menu_items"] = len(MENU)
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()
    return counts


if __name__ == "__main__":
    print("Đã chèn:", seed())
