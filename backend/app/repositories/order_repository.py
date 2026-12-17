"""OrderRepository — bảng orders và order_items (FullA.docx mục 5.6.3b)."""
import sqlite3

from app.db.database import utc_now

_ITEM_VIEW_SQL = """
SELECT oi.*, m.name AS name, m.category AS category, t.code AS table_code
FROM order_items oi
JOIN menu_items m ON m.id = oi.menu_item_id
JOIN orders o ON o.id = oi.order_id
JOIN tables t ON t.id = o.table_id
"""


class OrderRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    # ---------- orders ----------
    def get(self, order_id: int):
        return self.conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()

    def get_active_by_table(self, table_id: int):
        return self.conn.execute(
            "SELECT * FROM orders WHERE table_id = ? AND status IN ('OPEN', 'CHECKOUT')", (table_id,)
        ).fetchone()

    def insert(self, table_id: int, opened_by: int, guest_count: int, note: str | None) -> int:
        cur = self.conn.execute(
            "INSERT INTO orders (table_id, opened_by, guest_count, note, status, opened_at)"
            " VALUES (?, ?, ?, ?, 'OPEN', ?)",
            (table_id, opened_by, guest_count, note, utc_now()),
        )
        return cur.lastrowid

    def set_table(self, order_id: int, table_id: int):
        self.conn.execute("UPDATE orders SET table_id = ? WHERE id = ?", (table_id, order_id))

    def set_guest_count(self, order_id: int, guest_count: int):
        self.conn.execute("UPDATE orders SET guest_count = ? WHERE id = ?", (guest_count, order_id))

    def set_status(self, order_id: int, status: str):
        self.conn.execute("UPDATE orders SET status = ? WHERE id = ?", (status, order_id))

    def close(self, order_id: int, status: str, merged_into: int | None = None):
        """Đóng đơn: PAID hoặc MERGED (closed_at bắt buộc theo CHECK của schema)."""
        self.conn.execute(
            "UPDATE orders SET status = ?, closed_at = ?, merged_into_order_id = ? WHERE id = ?",
            (status, utc_now(), merged_into, order_id),
        )

    # ---------- order_items ----------
    def get_item(self, item_id: int):
        return self.conn.execute(_ITEM_VIEW_SQL + " WHERE oi.id = ?", (item_id,)).fetchone()

    def list_items(self, order_id: int):
        return self.conn.execute(
            _ITEM_VIEW_SQL + " WHERE oi.order_id = ? ORDER BY oi.batch_no, oi.id", (order_id,)
        ).fetchall()

    def list_items_by_status(self, order_id: int, statuses: tuple[str, ...]):
        ph = ",".join("?" * len(statuses))
        return self.conn.execute(
            _ITEM_VIEW_SQL + f" WHERE oi.order_id = ? AND oi.status IN ({ph}) ORDER BY oi.batch_no, oi.id",
            (order_id, *statuses),
        ).fetchall()

    def kitchen_queue(self, category: str | None):
        """QueueItem: chỉ PENDING/PREPARING, lọc category, created_at tăng dần (hợp đồng mục 5)."""
        sql = _ITEM_VIEW_SQL + " WHERE oi.status IN ('PENDING', 'PREPARING')"
        params: list = []
        if category:
            sql += " AND m.category = ?"
            params.append(category)
        sql += " ORDER BY oi.created_at, oi.id"
        return self.conn.execute(sql, params).fetchall()

    def max_batch(self, order_id: int) -> int:
        row = self.conn.execute(
            "SELECT COALESCE(MAX(batch_no), 0) AS m FROM order_items WHERE order_id = ?", (order_id,)
        ).fetchone()
        return row["m"]

    def insert_item(self, order_id: int, menu_item_id: int, batch_no: int, quantity: int,
                    unit_price: int, note: str | None, created_at: str) -> int:
        cur = self.conn.execute(
            "INSERT INTO order_items (order_id, menu_item_id, batch_no, quantity, unit_price, note,"
            " status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)",
            (order_id, menu_item_id, batch_no, quantity, unit_price, note, created_at),
        )
        return cur.lastrowid

    def update_item_qty(self, item_id: int, quantity: int, note: str | None, update_note: bool):
        if update_note:
            self.conn.execute(
                "UPDATE order_items SET quantity = ?, note = ? WHERE id = ?", (quantity, note, item_id)
            )
        else:
            self.conn.execute("UPDATE order_items SET quantity = ? WHERE id = ?", (quantity, item_id))

    def cancel_item(self, item_id: int, reason: str | None, approved_by: int | None):
        self.conn.execute(
            "UPDATE order_items SET status = 'CANCELLED', cancel_reason = ?, approved_by = ? WHERE id = ?",
            (reason, approved_by, item_id),
        )

    def set_item_status(self, item_id: int, status: str):
        self.conn.execute("UPDATE order_items SET status = ? WHERE id = ?", (status, item_id))

    def mark_item_served(self, item_id: int):
        self.conn.execute(
            "UPDATE order_items SET status = 'SERVED', served_at = ? WHERE id = ?", (utc_now(), item_id)
        )

    def move_item(self, item_id: int, new_order_id: int, new_batch_no: int):
        self.conn.execute(
            "UPDATE order_items SET order_id = ?, batch_no = ? WHERE id = ?",
            (new_order_id, new_batch_no, item_id),
        )

    def served_subtotal(self, order_id: int) -> int:
        row = self.conn.execute(
            "SELECT COALESCE(SUM(quantity * unit_price), 0) AS s FROM order_items"
            " WHERE order_id = ? AND status = 'SERVED'",
            (order_id,),
        ).fetchone()
        return row["s"]

    def count_unfinished(self, order_id: int) -> int:
        row = self.conn.execute(
            "SELECT COUNT(*) AS c FROM order_items WHERE order_id = ?"
            " AND status IN ('PENDING', 'PREPARING', 'READY')",
            (order_id,),
        ).fetchone()
        return row["c"]
