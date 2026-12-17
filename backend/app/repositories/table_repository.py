"""TableRepository — bảng tables (FullA.docx mục 5.6.3a)."""
import sqlite3

_TABLE_VIEW_SQL = """
SELECT t.id, t.code, t.area_name, t.capacity, t.status,
       o.id AS active_order_id, o.opened_at AS opened_at, i.id AS invoice_id
FROM tables t
LEFT JOIN orders o ON o.table_id = t.id AND o.status IN ('OPEN', 'CHECKOUT')
LEFT JOIN invoices i ON i.order_id = o.id
"""


class TableRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, table_id: int):
        return self.conn.execute("SELECT * FROM tables WHERE id = ?", (table_id,)).fetchone()

    def list_view(self, area: str | None = None, status: str | None = None):
        where, params = [], []
        if area:
            where.append("t.area_name = ?")
            params.append(area)
        if status:
            where.append("t.status = ?")
            params.append(status)
        sql = _TABLE_VIEW_SQL + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY t.id"
        return self.conn.execute(sql, params).fetchall()

    def set_status(self, table_id: int, status: str):
        self.conn.execute("UPDATE tables SET status = ? WHERE id = ?", (status, table_id))
