"""UnitOfWork — quản lý một kết nối và một giao dịch (FullA.docx mục 5.2, 5.6.4).

Dùng:
    with UnitOfWork(write=True) as uow:
        ...  # đọc lại điều kiện, ghi dữ liệu, ghi audit
    # thoát khối không lỗi -> COMMIT; có ngoại lệ -> ROLLBACK

write=True  -> BEGIN IMMEDIATE (giành khóa ghi ngay, đọc lại điều kiện trong giao dịch)
write=False -> chỉ đọc (BEGIN DEFERRED để có ảnh chụp nhất quán)
"""
import sqlite3

from app import errors
from app.db.database import connect
from app.repositories.audit_repository import AuditRepository
from app.repositories.invoice_repository import InvoiceRepository
from app.repositories.menu_repository import MenuRepository
from app.repositories.order_repository import OrderRepository
from app.repositories.table_repository import TableRepository
from app.repositories.user_repository import UserRepository


class UnitOfWork:
    def __init__(self, write: bool = False, db_path: str | None = None):
        self.write = write
        self.db_path = db_path
        self.conn: sqlite3.Connection | None = None

    def __enter__(self) -> "UnitOfWork":
        self.conn = connect(self.db_path)
        self.conn.execute("BEGIN IMMEDIATE" if self.write else "BEGIN")
        c = self.conn
        self.users = UserRepository(c)
        self.tables = TableRepository(c)
        self.menu = MenuRepository(c)
        self.orders = OrderRepository(c)
        self.invoices = InvoiceRepository(c)
        self.audit = AuditRepository(c)
        return self

    def __exit__(self, exc_type, exc, tb):
        try:
            if exc_type is None:
                self.conn.execute("COMMIT")
            else:
                self.conn.execute("ROLLBACK")
        finally:
            self.conn.close()
        # Vi phạm ràng buộc CSDL (UNIQUE/CHECK/FK) -> 409, lớp bảo vệ bổ sung (mục 5.6.4)
        if isinstance(exc, sqlite3.IntegrityError):
            raise errors.conflict(errors.DB_CONFLICT, "Dữ liệu xung đột với ràng buộc hệ thống") from exc
        if isinstance(exc, sqlite3.OperationalError) and "locked" in str(exc).lower():
            raise errors.conflict(errors.DB_CONFLICT, "Hệ thống đang bận, vui lòng thử lại") from exc
        return False
