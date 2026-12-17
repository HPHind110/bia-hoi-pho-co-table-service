"""AuditRepository — bảng audit_events (FullA.docx mục 5.2, NFR-05).

Ghi trong CÙNG giao dịch với thay đổi nghiệp vụ, trước khi COMMIT.
detail là JSON trước/sau, không chứa mật khẩu/token.
"""
import json
import sqlite3

from app.db.database import utc_now


class AuditRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def log(self, actor_id: int, action: str, entity_type: str, entity_id: int, detail: dict):
        self.conn.execute(
            "INSERT INTO audit_events (actor_id, action, entity_type, entity_id, detail, created_at)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (actor_id, action, entity_type, entity_id, json.dumps(detail, ensure_ascii=False), utc_now()),
        )

    def list_for(self, entity_type: str, entity_id: int):
        return self.conn.execute(
            "SELECT * FROM audit_events WHERE entity_type = ? AND entity_id = ? ORDER BY created_at, id",
            (entity_type, entity_id),
        ).fetchall()
