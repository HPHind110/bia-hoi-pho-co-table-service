"""InvoiceRepository — bảng invoices và payments (FullA.docx mục 5.6.3c)."""
import sqlite3

from app.db.database import utc_now


class InvoiceRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, invoice_id: int):
        return self.conn.execute(
            "SELECT i.*, o.table_id AS table_id FROM invoices i JOIN orders o ON o.id = i.order_id"
            " WHERE i.id = ?",
            (invoice_id,),
        ).fetchone()

    def get_by_order(self, order_id: int):
        return self.conn.execute("SELECT * FROM invoices WHERE order_id = ?", (order_id,)).fetchone()

    def insert(self, order_id: int, cashier_id: int, subtotal: int, discount: int) -> int:
        now = utc_now()
        # Mã hóa đơn duy nhất: HD-<ngày UTC>-<order_id 6 chữ số> (order_id là UNIQUE trong invoices)
        code = f"HD-{now[:10].replace('-', '')}-{order_id:06d}"
        cur = self.conn.execute(
            "INSERT INTO invoices (invoice_code, order_id, cashier_id, subtotal, discount_amount,"
            " total_amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'UNPAID', ?)",
            (code, order_id, cashier_id, subtotal, discount, subtotal - discount, now),
        )
        return cur.lastrowid

    def set_paid(self, invoice_id: int):
        self.conn.execute("UPDATE invoices SET status = 'PAID' WHERE id = ?", (invoice_id,))

    def get_payment(self, invoice_id: int):
        return self.conn.execute("SELECT * FROM payments WHERE invoice_id = ?", (invoice_id,)).fetchone()

    def insert_payment(self, invoice_id: int, method: str, amount: int, confirmed_by: int) -> int:
        cur = self.conn.execute(
            "INSERT INTO payments (invoice_id, method, amount, confirmed_by, paid_at) VALUES (?, ?, ?, ?, ?)",
            (invoice_id, method, amount, confirmed_by, utc_now()),
        )
        return cur.lastrowid
