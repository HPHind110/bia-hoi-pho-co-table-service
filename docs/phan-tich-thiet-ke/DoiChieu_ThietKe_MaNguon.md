# Đối chiếu Thiết kế ↔ Mã nguồn ↔ Kiểm thử (B1 – Backend)

Mục đích: chứng minh phần phân tích, thiết kế của nhóm A **được dùng trực tiếp** để xây dựng backend — mỗi thành phần thiết kế có vị trí tương ứng trong mã nguồn và có ca kiểm thử xác nhận. Nguồn thiết kế: `FullA.docx` (chương 2, 5), `API_Contract.md`, `schema.sql`. Đường dẫn mã nguồn tính từ `backend/`.

## 1. Kiến trúc (FullA mục 5.1–5.2) → mã nguồn

| Thành phần thiết kế | Hiện thực | Ghi chú |
|---|---|---|
| Kiến trúc phân lớp, REST/JSON, FastAPI + SQLite | `app/main.py`, `app/api/routes.py` → `app/services/*` → `app/repositories/*` → `app/core/unit_of_work.py` | Đúng phương án tham chiếu |
| APIController | `app/api/routes.py` (22 hàm) + `app/core/deps.py` (`get_current_user`, `require_roles`) | Xác thực + phân quyền trước khi gọi Service |
| AuthService | `app/services/auth_service.py` – `login`, `logout` | |
| PasswordHasher | `app/core/security.py` – `PasswordHasher.hash/verify` | PBKDF2-SHA256, salt 16 byte, 200.000 vòng |
| SessionStore | `app/core/session_store.py` – `create/get_user_id/revoke` | Token ngẫu nhiên, lưu bộ nhớ, 8 giờ, mất khi restart |
| UserService | `app/services/user_service.py` – `list_users`, `create_user`, `update_user` | |
| TableService | `app/services/table_service.py` – `list_tables`, `open_table`, `transfer_table`, `merge_tables`, `mark_cleaned` | Tên hàm khớp biểu đồ lớp/tuần tự (snake_case) |
| MenuService | `app/services/menu_service.py` – `list_menu`, `set_availability` | |
| OrderService | `app/services/order_service.py` – `add_items`, `update_item_qty`, `cancel_item`, `list_kitchen_queue`, `update_item_status`, `mark_served`, `get_order_detail` | |
| BillingService | `app/services/billing_service.py` – `create_invoice`, `get_invoice`, `confirm_payment` | |
| Repository (User/Table/MenuItem/Order/OrderItem/Invoice/Payment) | `app/repositories/user_ / table_ / menu_ / order_ / invoice_repository.py` | Mọi SQL đều tham số hóa (`?`) |
| AuditRepository, AuditEvent | `app/repositories/audit_repository.py` – `log` | Ghi trong cùng giao dịch |
| UnitOfWork | `app/core/unit_of_work.py` | `BEGIN IMMEDIATE` → COMMIT / ROLLBACK |
| DTO (mục 5.7.3) | `app/dto.py` – `user_view`, `table_view`, `menu_view`, `item_view`, `order_detail`, `queue_item`, `invoice_detail` | Đúng tên trường hợp đồng mục 5 |

## 2. Thiết kế dữ liệu (mục 5.6) → mã nguồn

| Thiết kế | Hiện thực |
|---|---|
| `schema.sql` (8 bảng, CHECK, UNIQUE, FK, chỉ mục) | Dùng **nguyên văn**: `app/db/schema.sql`, nạp bởi `app/db/database.py::init_db` |
| "Mỗi kết nối bật PRAGMA foreign_keys = ON" | `app/db/database.py::connect` |
| Chỉ mục duy nhất `ux_order_active_table` (mỗi bàn ≤ 1 đơn OPEN/CHECKOUT) | Lớp bảo vệ cuối; vi phạm → 409 `DB_CONFLICT` (`unit_of_work.py`). Dịch vụ đã chặn trước bằng `QT01_TABLE_OCCUPIED` |
| `payments.invoice_id UNIQUE` chống thu trùng | Như trên; kiểm chứng ở `test_tc12_thu_dong_thoi_chi_mot_lan` |
| Tiền số nguyên VND, thời gian UTC | `schemas.py` (`StrictInt`), `database.py::utc_now/to_iso` |
| `audit_events.detail` = JSON trước/sau, không bí mật | `audit_repository.py::log` (`json.dumps`); test kiểm tra không có mật khẩu/token trong audit |

## 3. Thuật toán nghiệp vụ (mục 5.6.4) → mã nguồn

| Thao tác thiết kế | Bước trong thiết kế | Hiện thực (hàm) |
|---|---|---|
| openTable | actor WAITER; số khách > 0; bàn AVAILABLE; tạo Order OPEN; bàn OCCUPIED; audit | `require_roles(WAITER)` → `schemas.OpenTableRequest` (`guest_count` > 0) → `TableService.open_table` |
| addItems | Order OPEN, Table OCCUPIED, chưa Invoice; danh sách không rỗng; món active/available; quantity > 0; giá tại CSDL; `batch_no = MAX+1`; ghi cả batch nguyên tử | `order_service._order_editable` + `OrderService.add_items` (kiểm tra toàn bộ món trước khi insert; `OrderRepository.max_batch`) |
| updateItemQty / cancelItem | Chỉ WAITER sửa PENDING; WAITER/MANAGER hủy PENDING; MANAGER hủy PREPARING/READY có lý do; ghi cũ/mới; không đổi `unit_price` | `OrderService.update_item_qty`, `OrderService.cancel_item` (`approved_by` lấy từ phiên) |
| transfer | Nguồn ≠ đích; nguồn OCCUPIED + đơn OPEN; đích AVAILABLE; cập nhật `table_id`; giải phóng nguồn | `TableService.transfer_table` |
| merge | Chuyển dòng sang đơn đích; đánh lại `batch_no` theo thứ tự nhóm cũ từ MAX+1; cộng khách; nguồn MERGED + `merged_into_order_id`; audit giữ id dòng, đơn cũ/mới; nguồn AVAILABLE | `TableService.merge_tables` (`batch_map`, `moved_items` trong audit) |
| createInvoice | Đơn OPEN + bàn OCCUPIED; không còn PENDING/PREPARING/READY; `SUM(quantity × unit_price)` chỉ SERVED; giảm giá 0..subtotal; Invoice UNPAID, Order CHECKOUT, Table WAITING_PAYMENT | `BillingService.create_invoice` (`OrderRepository.count_unfinished`, `served_subtotal`) |
| confirmPayment | Invoice UNPAID, Order CHECKOUT, Table WAITING_PAYMENT; amount = total; insert Payment; đóng invoice/order (`closed_at`); bàn CLEANING; audit | `BillingService.confirm_payment` |
| markCleaned | Chỉ WAITER; CLEANING → AVAILABLE | `TableService.mark_cleaned` |
| Giao dịch | `BEGIN IMMEDIATE`, đọc lại điều kiện, audit cùng giao dịch, COMMIT/ROLLBACK; không giữ giao dịch chờ người dùng | Mọi thao tác ghi dùng `with UnitOfWork(write=True)`; giao dịch chỉ bao quanh một request |

## 4. Biểu đồ trạng thái (mục 5.5) → mã nguồn

| Vòng đời | Chuyển đổi | Nơi kiểm soát |
|---|---|---|
| Bàn (5.5.1) | AVAILABLE→OCCUPIED (mở) · OCCUPIED→AVAILABLE (nguồn chuyển/gộp) · OCCUPIED→WAITING_PAYMENT (lập HĐ) · WAITING_PAYMENT→CLEANING (thu) · CLEANING→AVAILABLE (dọn) | `TableService.open_table / transfer_table / merge_tables / mark_cleaned`, `BillingService.create_invoice / confirm_payment` |
| Dòng món (5.5.2) | PENDING→PREPARING→READY (chỉ một bước) | `OrderService.KITCHEN_TRANSITIONS` + `update_item_status` |
| | READY→SERVED + `served_at` | `OrderService.mark_served` |
| | PENDING→CANCELLED (W/M) · PREPARING/READY→CANCELLED (M + lý do) · SERVED/CANCELLED là trạng thái cuối | `OrderService.cancel_item`, `FINAL_STATES` |
| Đơn & hóa đơn (5.5.3) | Order OPEN→CHECKOUT→PAID, OPEN→MERGED; Invoice UNPAID→PAID; thanh toán một lần, cho phép 0đ | `BillingService`, `TableService.merge_tables` |

## 5. Ma trận truy vết UC → API → mã nguồn → kiểm thử (mục 5.8)

| UC | FR / QT | Endpoint | Hàm controller (`routes.py`) → Service | Bảng | Ca kiểm thử (đều **Đạt**) |
|---|---|---|---|---|---|
| UC-01/02 | FR-01, QT-09 | `POST /auth/login`, `/auth/logout` | `login`, `logout` → `AuthService.login/logout` | users, audit_events | TC01a–f |
| UC-03 | FR-02, QT-09 | `GET/POST /users`, `PATCH /users/{id}` | `list_users`, `create_user`, `update_user` → `UserService` | users | TC02a–e |
| UC-04 | FR-03, QT-01 | `GET /tables` | `list_tables` → `TableService.list_tables` | tables, orders, invoices | TC03a–b |
| UC-05 | FR-04, QT-01/02 | `POST /tables/{id}/open` | `open_table` → `TableService.open_table` | tables, orders | TC04a–e (gồm 8 yêu cầu đồng thời) |
| UC-06 | FR-05, QT-05 | `POST /tables/transfer`, `/tables/merge` | `transfer_table`, `merge_tables` → `TableService` | orders, order_items, tables, audit_events | TC05a–d (gồm rollback) |
| UC-07 | FR-07/09, QT-02/04/07/10 | `GET /menu`, `POST /orders/{id}/items` | `list_menu`, `add_items` → `MenuService`, `OrderService.add_items` | menu_items, order_items | TC06a–e |
| UC-08 | FR-08, QT-03 | `PATCH /order-items/{id}`, `POST /order-items/{id}/cancel` | `update_item`, `cancel_item` → `OrderService` | order_items, audit_events | TC07a–e |
| UC-09 | FR-10, QT-04 | `GET /kitchen/items`, `PATCH /order-items/{id}/status` | `kitchen_items`, `update_item_status` → `OrderService` | order_items | TC08a–c |
| UC-10 | FR-11, QT-06 | `PATCH /order-items/{id}/serve`, `GET /orders/{id}` | `serve_item`, `get_order` → `OrderService.mark_served` | order_items | TC09a–b |
| UC-11 | FR-12, QT-10 | `PATCH /menu/{id}/availability` | `set_availability` → `MenuService.set_availability` | menu_items | TC10 |
| UC-12 | FR-13, QT-06/07 | `POST /orders/{id}/invoice`, `GET /invoices/{id}` | `create_invoice`, `get_invoice` → `BillingService` | invoices, orders, tables | TC11a–d |
| UC-13 | FR-14, QT-08 | `POST /invoices/{id}/pay` | `pay_invoice` → `BillingService.confirm_payment` | payments, invoices, orders, tables | TC12a–e (gồm thu đồng thời, rollback, 0đ) |
| UC-14 | FR-06, QT-01/08 | `PATCH /tables/{id}/clean` | `clean_table` → `TableService.mark_cleaned` | tables | TC13a–b |
| Luồng 5.8.1 | bước 1–7 | toàn bộ | – | – | `test_luong_mo_ban_den_don_ban` + `scripts/smoke_e2e.py` trên máy chủ thật |
| Ma trận quyền 5.7.1 | QT-09 | 22 endpoint | `require_roles(...)` | – | `test_ma_tran_quyen` + các ca "sai quyền" trong TC02–TC13 |

Kết quả chi tiết từng ca: `KetQua_KiemThu/KetQua_PyTest.md`.

## 6. Yêu cầu phi chức năng (mục 5.8.2)

| NFR | Minh chứng phía backend | Trạng thái |
|---|---|---|
| NFR-01 (≤ 2 giây, 30 thiết bị) | `scripts/load_check.py`; lần đo của B1: 30 client đồng thời, 1.200 yêu cầu, 0 lỗi, p95 ≈ 19 ms (máy phát triển Linux 2 CPU, client và server cùng máy) — `KetQua_KiemThu/log_load_check_30_client.txt` | Số liệu sơ bộ; **B3 đo lại trên máy demo** |
| NFR-02 (đồng bộ ≤ 3 giây) | Backend trả trạng thái mới ngay sau COMMIT; độ trễ phụ thuộc chu kỳ polling 2 giây của frontend | Cần B2/B3 đo end-to-end |
| NFR-03 (bảo mật) | Băm mật khẩu có salt, token phía máy chủ, kiểm tra quyền + `is_active` mỗi request, logout hủy token — TC01a–f, TC02d, `test_ma_tran_quyen` | Đã kiểm thử |
| NFR-04 (giao diện) | Thuộc B2 | – |
| NFR-05 (toàn vẹn, audit) | `BEGIN IMMEDIATE` + audit cùng giao dịch; TC04d, TC05d, TC12c, TC12d; e2e kiểm tra audit đủ bước, không chứa bí mật | Đã kiểm thử |
| NFR-06 (dễ bảo trì) | `README.md`, cấu trúc module theo thiết kế, `openapi.json`, `/docs` | Đã có |

## 7. Sai khác và bổ sung so với thiết kế

Không có thay đổi nghiệp vụ, tên bảng, enum, đường dẫn hay tên trường. Các điểm dưới đây là **chi tiết triển khai** mà thiết kế để mở (hợp đồng mục 2, 9 yêu cầu B1/B2 thống nhất) — đề nghị A2 xác nhận và B3 ghi vào bảng truy vết:

| # | Nội dung | Lý do |
|---|---|---|
| 1 | Bổ sung mã lỗi chi tiết: `VALIDATION_ERROR`, `AUTH_INVALID_CREDENTIALS`, `AUTH_UNAUTHORIZED`, `AUTH_ACCOUNT_LOCKED`, `FORBIDDEN`, `NOT_FOUND`, `QT01_TABLE_NOT_CLEANING`, `QT02_ORDER_LOCKED`, `QT03_APPROVAL_REQUIRED` (403), `QT04_INVALID_TRANSITION`, `QT05_TRANSFER_INVALID`, `QT08_ALREADY_PAID`, `USERNAME_TAKEN`, `USER_SELF_LOCK`, `DB_CONFLICT`, `INTERNAL_ERROR` | Hợp đồng mục 2: "Các mã lỗi chi tiết khác chưa được định danh… Backend và Frontend cần thống nhất". Mã HTTP giữ đúng bảng mục 2 |
| 2 | Gọi món khi đơn đã chốt dùng `QT02_ORDER_LOCKED` (không dùng `QT06_INVOICE_BLOCKED`) | `QT06` dành cho lập hóa đơn; tách mã giúp frontend xử lý đúng màn hình |
| 3 | Lỗi chuyển/gộp cùng bàn trả 409 `QT05_TRANSFER_INVALID` | Hợp đồng ghi lỗi chuyển/gộp là 404/409 |
| 4 | `invoice_code` dạng `HD-YYYYMMDD-<order_id 6 số>` | Thiết kế chỉ yêu cầu duy nhất |
| 5 | QL không được tự khóa / tự hạ vai trò chính mình (`USER_SELF_LOCK`) | Tránh hệ thống mất tài khoản quản lý duy nhất; không thêm chức năng mới |
| 6 | QL hủy món PENDING: `approved_by` để trống, lý do tùy chọn; chỉ hủy ngoại lệ PREPARING/READY mới ghi `approved_by` | Khớp CHECK của schema và đặc tả UC-08 (duyệt chỉ áp dụng cho hủy ngoại lệ) |
| 7 | `GET /kitchen/items` không truyền `category` → trả cả FOOD và DRINK | Hợp đồng ghi `?category=` là tham số; chọn giá trị mặc định thân thiện |
| 8 | Món không tồn tại trong lượt gọi → 404; món tạm hết/ngừng kinh doanh → 409 `QT10_MENU_UNAVAILABLE` | Theo bảng mã HTTP chung (404 cho ID không tồn tại) |
| 9 | Ứng dụng tự ghi timestamp ISO `…Z` thay vì dùng `CURRENT_TIMESTAMP` mặc định | Đồng nhất định dạng trả về (hợp đồng mục 9); giá trị mặc định của schema vẫn giữ |
| 10 | SQLite bật chế độ WAL khi tạo database | Cho phép đọc song song khi có giao dịch ghi (phục vụ polling nhiều thiết bị) |
| 11 | Thêm `GET /api/health` (công khai), tùy chọn `FRONTEND_DIR` | Vận hành/tích hợp; không thuộc 22 endpoint nghiệp vụ |
| 12 | Dữ liệu mẫu: 6 tài khoản demo, 25 bàn/2 khu vực, 16 món | Hợp đồng mục 9: Backend cung cấp dữ liệu mẫu; quy mô theo giả định FullA mục 1.1 |
| 13 | Lỗi validation mặc định 422 của FastAPI được chuẩn hóa về 400 | Đúng yêu cầu hợp đồng mục 2 |

**Chưa hiện thực:** UC-15 → UC-20 (FR-15, FR-16) — đúng phạm vi mở rộng ghi trong thiết kế.
