# Báo Cáo Đối Chiếu Yêu Cầu – Thiết Kế – Mã Nguồn (B3)

**Ngày kiểm tra:** 17/12/2026  
**Đối tượng rà soát:**
- Hồ sơ Nhóm A: `A - Phân tích và thiết kế/FullA.docx`, `GiaiThich_A1_A2.docx`, `API_Contract.md`, `schema.sql`
- Sản phẩm Nhóm B1: `B1 - Backend/backend/` (`app/*`, `scripts/*`, `tests/*`), `DoiChieu_ThietKe_MaNguon.md`, `openapi.json`
- Sản phẩm Nhóm B2: `B2 - Frontend/frontend/` (`src/*`, `tests/mvpFlows.test.js`), `AnhXa_ManHinh_UseCase_B2.md`, `README.md`

---

## 1. Kiểm chứng tính nhất quán Cơ sở dữ liệu (`schema.sql`)

| Tiêu chí đối chiếu | Kết quả | Chi tiết xác nhận |
|---|---|---|
| Trùng khớp nguyên văn `schema.sql` (A2 ↔ B1) | **Khớp 100%** | SHA-256 của `A - Phân tích và thiết kế/schema.sql` và `B1 - Backend/backend/app/db/schema.sql` đều là `5BE8680B598530E4D144F6D8329A85BDB93DCFB1C72E104824F86641F820C843` |
| 8 bảng & ràng buộc CHECK/FK/UNIQUE | **Khớp 100%** | `users`, `tables`, `menu_items`, `orders`, `order_items`, `invoices`, `payments`, `audit_events`; bật `PRAGMA foreign_keys = ON` trên mọi kết nối (`database.py::connect`) |
| Chỉ mục bảo vệ cạnh tranh | **Khớp 100%** | `ux_order_active_table` (mỗi bàn tối đa 1 đơn `OPEN`/`CHECKOUT`), `invoices.order_id UNIQUE`, `payments.invoice_id UNIQUE` |
| Giao dịch ghi nguyên tử | **Khớp 100%** | Mọi thao tác ghi dùng `UnitOfWork(write=True)` chạy `BEGIN IMMEDIATE` → đọc lại điều kiện → cập nhật → ghi `audit_events` → `COMMIT`/`ROLLBACK` |

---

## 2. Đối chiếu Hợp đồng API (22 Endpoint, 7 DTO, Mã lỗi, Phân quyền)

### 2.1. Hợp đồng Endpoint & DTO
- **22/22 endpoint** trong `API_Contract.md` mục 4 được B1 hiện thực đầy đủ trong `backend/app/api/routes.py` và B2 gọi tương ứng 100% trong `frontend/src/services/apiClient.js`.
- **7/7 DTO** (`UserView`, `TableView`, `MenuView`, `ItemView`, `OrderDetail`, `QueueItem`, `InvoiceDetail`) trong `backend/app/dto.py` giữ đúng tên trường `snake_case`, kiểu số nguyên VND, boolean thật (`true/false`), timestamp ISO 8601 UTC (`...Z`), không trả `password_hash`.
- Ngoài 22 endpoint nghiệp vụ, B1 bổ sung `GET /api/health` (công khai) và tùy chọn `FRONTEND_DIR` để phục vụ SPA tĩnh của B2 trên cùng origin (`http://localhost:8000/`). B2 cấu hình động qua `src/config/apiConfig.js` (không hard-code URL).

### 2.2. Ma trận phân quyền 4 vai trò (`QT-09`)
- B1 kiểm tra ở tầng API qua `require_roles(...)` (`app/core/deps.py`) và kiểm tra lại `is_active`, `role` trên mỗi request từ SQLite.
- B2 kiểm tra tương ứng ở UI qua `ProtectedRoute.jsx` (hiển thị màn hình `Truy cập bị từ chối (QT-09 – Phân quyền vai trò)` khi truy cập route trái vai trò) và ẩn nút không thuộc vai trò trên `FloorMapPage.jsx`, `TableOrderPage.jsx`, `AppShell.jsx`.
- Kiểm thử chéo quyền ở cả B1 (`test_ma_tran_quyen`) và B3 (`test_it01..it13`, E2E Chrome bước 03) xác nhận không có lỗ hổng vượt quyền.

### 2.3. Đồng bộ mã lỗi chi tiết giữa B1 và B2
`API_Contract.md` (mục 2 & 9) quy định 5 mã lỗi cốt lõi (`QT01_TABLE_OCCUPIED`, `QT03_ITEM_LOCKED`, `QT06_INVOICE_BLOCKED`, `QT08_PAYMENT_MISMATCH`, `QT10_MENU_UNAVAILABLE`) và yêu cầu B1/B2 thống nhất thêm các mã lỗi chi tiết còn lại. Đối chiếu mã nguồn cho thấy **B1 (`backend/app/errors.py`) và B2 (`frontend/src/constants/domainConstants.js`) đã thống nhất 100% toàn bộ 20 mã lỗi**:
- `VALIDATION_ERROR` (chuẩn hóa lỗi 422 của FastAPI về 400), `AUTH_INVALID_CREDENTIALS` (401), `AUTH_UNAUTHORIZED` (401), `AUTH_ACCOUNT_LOCKED` (403), `FORBIDDEN` (403), `QT03_APPROVAL_REQUIRED` (403), `NOT_FOUND` (404), `QT01_TABLE_OCCUPIED` (409), `QT01_TABLE_NOT_CLEANING` (409), `QT02_ORDER_LOCKED` (409), `QT03_ITEM_LOCKED` (409), `QT04_INVALID_TRANSITION` (409), `QT05_TRANSFER_INVALID` (409), `QT06_INVOICE_BLOCKED` (409), `QT08_PAYMENT_MISMATCH` (409), `QT08_ALREADY_PAID` (409), `QT10_MENU_UNAVAILABLE` (409), `USERNAME_TAKEN` (409), `USER_SELF_LOCK` (409), `DB_CONFLICT` (409).

### 2.4. Tổng hợp 13 chi tiết triển khai B1 bổ sung (từ `B1 - Backend/DoiChieu_ThietKe_MaNguon.md` mục 7)
Các điểm sau không làm thay đổi nghiệp vụ trong `FullA.docx`, đã được kiểm chứng khớp khi nối B1 ↔ B2:
1. Định danh 15 mã lỗi chi tiết ngoài 5 mã lỗi đã nêu ở `API_Contract.md` (đã đồng bộ 100% với B2).
2. Tách mã `QT02_ORDER_LOCKED` khi gọi món vào đơn đã chốt `CHECKOUT` (để phân biệt với `QT06_INVOICE_BLOCKED` khi lập hóa đơn).
3. Chuyển/gộp trùng bàn hoặc sai trạng thái trả `409 QT05_TRANSFER_INVALID`.
4. Định dạng `invoice_code` là `HD-YYYYMMDD-<order_id 6 chữ số>` (đảm bảo `UNIQUE`, ví dụ trong kiểm thử E2E: `HD-20261217-000001`).
5. Chặn Quản lý tự khóa / tự đổi vai trò chính mình (`409 USER_SELF_LOCK`) — tránh mất tài khoản quản trị duy nhất.
6. Quản lý hủy món `PENDING` không bắt buộc `approved_by`/lý do; chỉ hủy ngoại lệ `PREPARING`/`READY` mới bắt buộc lý do và ghi `approved_by` (khớp `CHECK` trong `schema.sql`).
7. `GET /api/kitchen/items` khi không truyền `category` trả cả `FOOD` và `DRINK`.
8. Món không tồn tại khi gọi món trả `404`; món tạm hết/ngừng bán trả `409 QT10_MENU_UNAVAILABLE`.
9. Tự ghi timestamp ISO 8601 UTC (`...Z`) để đồng bộ định dạng ngày giờ phía Frontend.
10. Bật chế độ SQLite `WAL` để đọc polling song song không nghẽn ghi.
11. Bổ sung `GET /api/health` và biến `FRONTEND_DIR` phục vụ SPA tĩnh cùng origin.
12. Dữ liệu mẫu (`scripts/seed.py`): 6 tài khoản demo, 25 bàn (15 Tầng 1, 10 Tầng 2), 16 món (7 đồ uống, 9 đồ ăn).
13. Chuẩn hóa lỗi validation 422 của FastAPI về `400 VALIDATION_ERROR` theo `API_Contract.md` mục 2.

---

## 3. Các vấn đề / sai khác nhỏ phát hiện trong quá trình tích hợp B3

Quá trình tích hợp và chạy thử trên Chrome thật cho thấy **không có lỗi nghiêm trọng (Blocker/Critical)** cản trở luồng nghiệp vụ `UC-01..UC-14`. B3 ghi nhận **2 phát hiện mức Thấp (Minor)** để nhóm biết và hoàn thiện thêm nếu có thời gian trước ngày nộp:

| Mã | Mức độ | Phân hệ | Mô tả chi tiết (đã quan sát thực tế) | Tác động & Đề xuất khắc phục |
|---|---|---|---|---|
| **DEF-01** | Thấp (UI/UX) | B2 Frontend (`frontend/src/styles/global.css`, dòng 666–675) | Lớp phủ `.toast-stack` đặt cố định `position: fixed; right: 1rem; bottom: 1rem; z-index: 80;` nhưng **thiếu thuộc tính `pointer-events: none`**. Khi Thu ngân bấm `Lập hóa đơn (UC-12)` trên màn hình `1366×768`, thẻ `.toast-item` hiện trong **3.800 ms** (`ToastContext.jsx` dòng 13) che lên nút `Xác nhận thanh toán & Xuất HĐ` ở góc dưới bên phải, khiến thao tác click vào vùng nút bị Toast chặn trong 3,8 giây (đã tái hiện khi chạy Playwright Chrome `browser_e2e_evidence.mjs` và quan sát vị trí Toast trên ảnh `08_cashier_invoice_print_desktop.png`). | **Tác động:** Không làm hỏng chức năng; người dùng đợi Toast tự ẩn (3,8s) hoặc click phần nút không bị che vẫn thao tác bình thường.<br>**Đề xuất B2:** Thêm `pointer-events: none;` vào `.toast-stack` trong `global.css` (và `pointer-events: auto;` nếu có nút đóng trên từng toast). |
| **DOC-01** | Rất thấp (Tài liệu) | B2 Frontend (`B2 - Frontend/README.md`, dòng 25–26) | Hai đường dẫn tương đối trong `B2 - Frontend/README.md` trỏ tới `../docs/b2-frontend/02-b2-screen-usecase-traceability.md` và `../docs/b2-frontend/03-b2-guide-and-report-draft.md`, trong khi trên Google Drive hai file này đã được đặt trực tiếp tại thư mục `B2 - Frontend/` với tên `AnhXa_ManHinh_UseCase_B2.md` và `BaoCao_va_HuongDan_TichHop_B2.md`. Ngoài ra, `frontend/index.html` chưa khai báo `<link rel="icon">` nên trình duyệt ghi 1 log `404 /favicon.ico` khi tải lần đầu. | **Tác động:** Chỉ là liên kết tài liệu trên Drive và icon tab trình duyệt, không ảnh hưởng chạy hệ thống.<br>**Đề xuất B2:** Cập nhật 2 đường dẫn trong `README.md` trước khi đóng gói cuối nếu cần. |

---

## 4. Kết luận đối chiếu
Mã nguồn Backend (B1) và Frontend (B2) **nhất quán cao** với hồ sơ Phân tích và Thiết kế của Nhóm A (`FullA.docx`, `API_Contract.md`, `schema.sql`), bảo đảm toàn vẹn dữ liệu, đúng quy tắc nghiệp vụ `QT-01..QT-10` và phân quyền `UC-01..UC-14`.
