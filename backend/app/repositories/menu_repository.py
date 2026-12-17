"""MenuRepository — bảng menu_items (FullA.docx mục 5.6.3a)."""
import sqlite3


class MenuRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, item_id: int):
        return self.conn.execute("SELECT * FROM menu_items WHERE id = ?", (item_id,)).fetchone()

    def list_active(self, category: str | None = None, available: bool | None = None):
        """Món đang kinh doanh (is_active=1), kể cả tạm hết (hợp đồng mục 5)."""
        where, params = ["is_active = 1"], []
        if category:
            where.append("category = ?")
            params.append(category)
        if available is not None:
            where.append("is_available = ?")
            params.append(1 if available else 0)
        sql = "SELECT * FROM menu_items WHERE " + " AND ".join(where) + " ORDER BY category, id"
        return self.conn.execute(sql, params).fetchall()

    def set_availability(self, item_id: int, is_available: bool):
        self.conn.execute(
            "UPDATE menu_items SET is_available = ? WHERE id = ?", (1 if is_available else 0, item_id)
        )
