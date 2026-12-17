-- HỆ THỐNG QUẢN LÝ PHỤC VỤ BÀN NHÀ HÀNG BIA HƠI
-- Nguồn: PhanTich_ThietKe_HieuChinh.docx, mục 5.5–5.6.
-- SQLite. Chạy một lần trên database mới (không phải migration/reset).
-- Mỗi kết nối ứng dụng phải bật PRAGMA foreign_keys = ON trước transaction.
-- Không chứa dữ liệu mẫu, tài khoản hay mật khẩu. Backend khởi tạo riêng.
-- Các thời điểm mặc định theo UTC; tiền là số nguyên VND.
-- Ràng buộc liên bảng, kiểm tra vai trò, chuỗi chuyển trạng thái,
-- số tiền thu = tổng hóa đơn, chống vòng gộp và audit phải được dịch vụ
-- kiểm tra trong cùng BEGIN IMMEDIATE / COMMIT hoặc ROLLBACK (mục 5.6.4).
-- Không tự động thay đổi trạng thái bằng trigger để giữ đúng thiết kế dịch vụ.

PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE users (
 id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, full_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('MANAGER','WAITER','KITCHEN','CASHIER')),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE tables (
 id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, area_name TEXT NOT NULL,
 capacity INTEGER NOT NULL CHECK(typeof(capacity)='integer' AND capacity>0),
 status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN
 ('AVAILABLE','OCCUPIED','WAITING_PAYMENT','CLEANING'))
);
CREATE TABLE menu_items (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('FOOD','DRINK')),
 price INTEGER NOT NULL CHECK(typeof(price)='integer' AND price>=0),
 is_available INTEGER NOT NULL DEFAULT 1 CHECK(is_available IN (0,1)),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
);
CREATE TABLE orders (
 id INTEGER PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES tables(id),
 opened_by INTEGER NOT NULL REFERENCES users(id),
 guest_count INTEGER NOT NULL CHECK(typeof(guest_count)='integer' AND guest_count>0),
 note TEXT, status TEXT NOT NULL DEFAULT 'OPEN'
 CHECK(status IN ('OPEN','CHECKOUT','PAID','MERGED')),
 opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at TEXT,
 merged_into_order_id INTEGER REFERENCES orders(id),
 CHECK((status='MERGED' AND merged_into_order_id IS NOT NULL AND merged_into_order_id<>id)
 OR (status<>'MERGED' AND merged_into_order_id IS NULL)),
 CHECK((status IN ('OPEN','CHECKOUT') AND closed_at IS NULL)
 OR (status IN ('PAID','MERGED') AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX ux_order_active_table ON orders(table_id)
 WHERE status IN ('OPEN','CHECKOUT');
CREATE TABLE order_items (
 id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
 menu_item_id INTEGER NOT NULL REFERENCES menu_items(id),
 batch_no INTEGER NOT NULL CHECK(typeof(batch_no)='integer' AND batch_no>0),
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity>0),
 unit_price INTEGER NOT NULL CHECK(typeof(unit_price)='integer' AND unit_price>=0),
 note TEXT, status TEXT NOT NULL DEFAULT 'PENDING'
 CHECK(status IN ('PENDING','PREPARING','READY','SERVED','CANCELLED')),
 cancel_reason TEXT, approved_by INTEGER REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, served_at TEXT,
 CHECK((status='SERVED' AND served_at IS NOT NULL) OR
 (status<>'SERVED' AND served_at IS NULL)),
 CHECK(approved_by IS NULL OR (status='CANCELLED' AND
 cancel_reason IS NOT NULL AND length(trim(cancel_reason))>0))
);
CREATE TABLE invoices (
 id INTEGER PRIMARY KEY, invoice_code TEXT NOT NULL UNIQUE,
 order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
 cashier_id INTEGER NOT NULL REFERENCES users(id),
 subtotal INTEGER NOT NULL CHECK(typeof(subtotal)='integer' AND subtotal>=0),
 discount_amount INTEGER NOT NULL DEFAULT 0 CHECK(typeof(discount_amount)='integer'
 AND discount_amount>=0 AND discount_amount<=subtotal),
 total_amount INTEGER NOT NULL CHECK(typeof(total_amount)='integer'
 AND total_amount=subtotal-discount_amount),
 status TEXT NOT NULL DEFAULT 'UNPAID' CHECK(status IN ('UNPAID','PAID')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE payments (
 id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL UNIQUE REFERENCES invoices(id),
 method TEXT NOT NULL CHECK(method IN ('CASH','TRANSFER')),
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>=0),
 confirmed_by INTEGER NOT NULL REFERENCES users(id),
 paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE audit_events (
 id INTEGER PRIMARY KEY, actor_id INTEGER NOT NULL REFERENCES users(id),
 action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL,
 detail TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_items_order ON order_items(order_id,batch_no);
CREATE INDEX ix_items_queue ON order_items(status,created_at);
CREATE INDEX ix_audit_entity ON audit_events(entity_type,entity_id,created_at);
COMMIT;
