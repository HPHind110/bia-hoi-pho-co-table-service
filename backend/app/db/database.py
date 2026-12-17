"""Kết nối và khởi tạo SQLite.

- Schema: dùng nguyên file schema.sql do A2 bàn giao (FullA.docx mục 5.6).
- Mỗi kết nối bật PRAGMA foreign_keys = ON (yêu cầu ở đầu schema.sql, mục 5.6.4).
- isolation_level=None: tự quản lý giao dịch bằng BEGIN IMMEDIATE trong UnitOfWork.
"""
import os
import sqlite3
from datetime import datetime, timezone

from app import config


def utc_now() -> str:
    """Thời điểm hiện tại UTC dạng ISO 8601, ví dụ 2026-12-16T04:05:00Z."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def to_iso(value):
    """Chuẩn hóa timestamp lưu trong DB về ISO 8601 UTC (hợp đồng mục 9)."""
    if value is None:
        return None
    s = str(value)
    if "T" not in s and len(s) >= 19:  # định dạng CURRENT_TIMESTAMP 'YYYY-MM-DD HH:MM:SS'
        s = s[:10] + "T" + s[11:19] + "Z"
    return s


def connect(db_path: str | None = None) -> sqlite3.Connection:
    path = db_path or config.DB_PATH
    conn = sqlite3.connect(path, timeout=10, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def init_db(db_path: str | None = None) -> bool:
    """Tạo database mới từ schema.sql nếu chưa có bảng. Trả về True nếu vừa tạo."""
    path = db_path or config.DB_PATH
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    conn = connect(path)
    try:
        exists = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'"
        ).fetchone()
        if exists:
            return False
        conn.execute("PRAGMA journal_mode = WAL")  # cho phép đọc song song khi đang ghi
        conn.executescript(config.SCHEMA_PATH.read_text(encoding="utf-8"))
        return True
    finally:
        conn.close()
