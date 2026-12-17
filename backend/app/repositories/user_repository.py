"""UserRepository — bảng users (FullA.docx mục 5.2, 5.6.3a)."""
import sqlite3

from app.db.database import utc_now


class UserRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, user_id: int):
        return self.conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

    def get_by_username(self, username: str):
        return self.conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()

    def list_all(self):
        return self.conn.execute("SELECT * FROM users ORDER BY id").fetchall()

    def insert(self, username: str, password_hash: str, full_name: str, role: str) -> int:
        cur = self.conn.execute(
            "INSERT INTO users (username, password_hash, full_name, role, is_active, created_at)"
            " VALUES (?, ?, ?, ?, 1, ?)",
            (username, password_hash, full_name, role, utc_now()),
        )
        return cur.lastrowid

    def update(self, user_id: int, fields: dict):
        allowed = {"full_name", "role", "is_active"}
        cols = [k for k in fields if k in allowed]
        if not cols:
            return
        sql = "UPDATE users SET " + ", ".join(f"{c} = ?" for c in cols) + " WHERE id = ?"
        self.conn.execute(sql, [fields[c] for c in cols] + [user_id])
