"""Xóa database hiện tại và tạo lại từ schema.sql + dữ liệu mẫu (dùng trước khi demo).

Chạy:  python -m scripts.reset_db
Lưu ý: MẤT TOÀN BỘ dữ liệu cũ. Nên dừng máy chủ trước khi chạy.
"""
import os

from app import config
from scripts.seed import seed

if __name__ == "__main__":
    for suffix in ("", "-wal", "-shm"):
        p = config.DB_PATH + suffix
        if os.path.exists(p):
            os.remove(p)
    print("Database mới:", config.DB_PATH)
    print("Đã chèn:", seed())
