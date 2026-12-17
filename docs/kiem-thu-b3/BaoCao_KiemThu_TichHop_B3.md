# Báo Cáo Tích Hợp Hệ Thống và Kiểm Thử (Phần B3)

**Đề tài:** Hệ thống thông tin quản lý phục vụ bàn tại Nhà hàng Bia Hơi Phố Cổ  
**Phạm vi kiểm thử:** Luồng cốt lõi MVP (`UC-01` → `UC-14`, `FR-01` → `FR-14`, `QT-01` → `QT-10`, `NFR-01` → `NFR-06`)  
**Ngày thực hiện và nghiệm thu:** 17/12/2026  

---

## 1. Mục tiêu và chiến lược tích hợp, kiểm thử

Theo kế hoạch phân công bài tập lớn, nhiệm vụ **B3 (Tích hợp và kiểm thử)** chịu trách nhiệm:
1. Tích hợp hoàn chỉnh hai phân hệ do **B1 (Backend FastAPI + SQLite)** và **B2 (Frontend React + Vite)** bàn giao thành một hệ thống chạy thực tế thống nhất trên cùng nguồn gốc (`FRONTEND_DIR`).
2. Đối chiếu tính nhất quán 4 tầng từ **Phân tích (A1) → Thiết kế (A2: ERD, `schema.sql`, `API_Contract.md`) → Mã nguồn B1 → Giao diện B2**.
3. Thực thi kiểm thử đa tầng (Unit/API B1, Mock/Live B2, Tích hợp chuyên sâu HTTP + SQLite B3, Đo tải & đồng bộ NFR-01/NFR-02, Kiểm thử E2E trên trình duyệt Chrome thật ở cả Desktop và Mobile).
4. Lập bảng truy vết tổng hợp, kịch bản trình diễn (demo) và đóng gói hệ thống bàn giao sạch (`GoiNop_HeThong`).

---

## 2. Môi trường tích hợp và đo kiểm thực tế

Toàn bộ kết quả và số liệu trong báo cáo được chạy thật trên môi trường Windows 11 của máy demo:
- **Hệ điều hành & Phần cứng:** Windows 11 (`Windows-11-10.0.26300-SP0`), CPU Intel64 Family 6 Model 154 Stepping 3 (12 luồng logic), RAM 15.7 GB.
- **Nền tảng phần mềm:** Python `3.13.17`, FastAPI `0.168.1`, Uvicorn `0.58.0`, SQLite `3.50.4` (bật `PRAGMA foreign_keys = ON` và chế độ `WAL`), Node.js `v24.16.0`, Vite `6.4.6`.
- **Trình duyệt kiểm thử E2E:** Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) điều khiển qua `playwright-core`.
- **Kiến trúc triển khai tích hợp:** Frontend B2 được biên dịch tĩnh (`npm run build` → `frontend/dist`) và gắn trực tiếp vào máy chủ FastAPI B1 qua biến môi trường `FRONTEND_DIR`, chạy tại `http://127.0.0.1:8000/`.

---

## 3. Tổng hợp kết quả kiểm thử chức năng (5 tầng kiểm thử)

| Tầng kiểm thử | Bộ kiểm thử / Công cụ | Số ca / Bước | Kết quả | Thời gian chạy | Minh chứng lưu trữ |
|---|---|---:|---|---:|---|
| 1. Kiểm thử đơn vị & API B1 (chạy lại trên Windows 11) | `pytest` (`B1 - Backend/backend/tests/`) | 52 ca | **52 / 52 Đạt (100%)** | 53.72 s | `log_b1_pytest.txt`, `junit_b1_pytest.xml` |
| 2. Kiểm thử Frontend B2 chế độ Mock | `node --test tests/mvpFlows.test.js` | 4 bộ (`TC-B2-01..04`) | **4 / 4 Đạt (100%)** | 258.6 ms | `log_b2_mock_test.txt` |
| 3. Kiểm thử luồng khói & B2 nối API thật | `scripts/smoke_e2e.py` + `LIVE_TEST_URL=http://127.0.0.1:8000 npm test` | 16 bước + 4 bộ (`TC-B2-01..04`) | **Đạt 100%** | 1.91 s (B2 Live) | `log_b1_smoke_e2e.txt`, `log_b2_live_test.txt` |
| 4. Kiểm thử tích hợp chuyên sâu B3 (HTTP thật + SQLite) | `pytest integration_tests/test_b3_integration.py` | 15 ca (`IT-00..IT-14`) | **15 / 15 Đạt (100%)** | 23.86 s | `log_b3_integration_pytest.txt`, `junit_b3_integration.xml`, `audit_events_sample.json` |
| 5. Kiểm thử E2E đa vai trò trên Chrome thật | `node integration_tests/browser_e2e_evidence.mjs` (Mobile + Desktop) | 14 chặng xuyên suốt `UC-01..UC-14` | **Đạt 100%**, 0 lỗi JS/5xx | ~23 s | `log_b3_browser_e2e.txt`, 10 ảnh trong `AnhChup_GiaoDien/` |

### Chi tiết 15 ca kiểm thử tích hợp chuyên sâu của B3 (`IT-00` → `IT-14`)

- `IT-00`: Kiểm chứng FastAPI phục vụ SPA tĩnh của B2 (`GET /`, bundle `/assets/*`), `GET /api/health` và CORS preflight cho origin `http://localhost:5173`.
- `IT-01`: Xác thực cả 6 tài khoản mẫu, từ chối sai mật khẩu (`401 AUTH_INVALID_CREDENTIALS`), thiếu/sai token (`401 AUTH_UNAUTHORIZED`), đăng xuất hủy token tức thời, không trả `password_hash`.
- `IT-02`: Quản lý tài khoản (`UC-03`), chặn trùng tên (`409 USERNAME_TAKEN`), chặn tự khóa (`409 USER_SELF_LOCK`), khóa tài khoản đang đăng nhập làm phiên bị chặn `403 AUTH_ACCOUNT_LOCKED` ngay ở request kế tiếp.
- `IT-03`: Kiểm tra đủ 25 bàn (15 Tầng 1, 10 Tầng 2), lọc `area`/`status`, chặn tham số sai (`400`) và sai vai trò (`403`).
- `IT-04`: Cạnh tranh mở bàn với **10 luồng HTTP đồng thời** vào cùng 1 bàn → đúng **1 luồng `201`** và **9 luồng `409 QT01_TABLE_OCCUPIED`**, SQLite chỉ có 1 đơn hoạt động.
- `IT-05`: Chuyển bàn và gộp bàn — kiểm chứng đánh lại `batch_no` từ `MAX + 1`, cộng `guest_count`, đóng đơn nguồn `MERGED` trỏ `merged_into_order_id`, bàn nguồn `AVAILABLE`, `audit_events` lưu đủ `moved_items`, từ chối gộp sai trạng thái (`409 QT05_TRANSFER_INVALID`).
- `IT-06`: Gọi nhiều lượt, bỏ qua `unit_price` giả từ client, kiểm chứng cố định đơn giá lịch sử (`QT-07`) khi giá thực đơn thay đổi, và chặn nguyên tử cả lượt gọi khi có 1 món tạm hết (`409 QT10_MENU_UNAVAILABLE`).
- `IT-07`: Điều chỉnh số lượng `PENDING`, chặn Phục vụ hủy `PREPARING` (`403 QT03_APPROVAL_REQUIRED`), Quản lý duyệt hủy có lý do ghi `approved_by`, khóa sửa/hủy món `SERVED`/`CANCELLED` (`409 QT03_ITEM_LOCKED`).
- `IT-08`: Phân luồng `FOOD`/`DRINK` (`QT-04`), thứ tự `created_at` tăng dần, chặn nhảy/lùi trạng thái (`409 QT04_INVALID_TRANSITION`).
- `IT-09`: Xác nhận phục vụ `READY → SERVED`, ghi `served_at` UTC, tính `subtotal_served`.
- `IT-10`: Báo tạm hết/mở bán món (`UC-11`), món tạm hết vẫn hiển thị tra cứu nhưng khóa gọi mới, không làm mất dòng món đã gọi.
- `IT-11`: Lập hóa đơn chỉ tính dòng `SERVED`, chặn khi còn món dở (`409 QT06_INVOICE_BLOCKED`), chặn giảm giá âm/vượt tạm tính (`400`), khóa đơn `CHECKOUT` không cho gọi thêm (`409 QT02_ORDER_LOCKED`).
- `IT-12`: Sai số tiền (`409 QT08_PAYMENT_MISMATCH`), **8 luồng HTTP đồng thời** thanh toán cùng hóa đơn → đúng **1 luồng `200`** và **7 luồng `409 QT08_ALREADY_PAID`**, kiểm chứng luồng hóa đơn `0đ`.
- `IT-13`: Dọn bàn `CLEANING → AVAILABLE`, chặn dọn khi chưa thanh toán (`409 QT01_TABLE_NOT_CLEANING`), mở lại bàn cho lượt khách mới.
- `IT-14`: Kiểm chứng `PRAGMA foreign_key_check` = 0 vi phạm, xác nhận bất biến liên bảng mục 3.4.1 `FullA.docx`, và kiểm tra `audit_events` có đủ chuỗi sự kiện nhưng không chứa mật khẩu/token.

---

## 4. Kết quả đo kiểm Yêu cầu Phi chức năng (NFR-01 → NFR-06)

### 4.1. NFR-01 — Hiệu năng với 30 thiết bị truy cập đồng thời (Mục tiêu: ≤ 2.000 ms)

| Kịch bản đo (`benchmark_nfr.py`) | Tổng yêu cầu | Số lỗi | Trung bình (ms) | Trung vị (ms) | p95 (ms) | Lớn nhất (ms) | Tỷ lệ ≤ 2.000 ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Bài đo 1:** 30 client đọc/polling × 20 vòng | 1.200 | 0 | 44.7 | 42.4 | 77.2 | 164.4 | **100.00%** |
| **Bài đo 2 (Ghi):** 15 client chạy trọn quy trình mở bàn → dọn bàn | 165 | 0 | 226.6 | — | 529.2 | 1348.4 | **100.00%** |
| **Bài đo 2 (Đọc):** 15 client polling song song với 15 client ghi | 291 | 0 | 121.3 | — | 230.3 | 328.9 | **100.00%** |
| **Bài đo 2 (Tổng hợp 30 client hỗn hợp)** | 456 | 0 | 159.4 | — | 345.2 | 1348.4 | **100.00%** |

**Kết luận NFR-01:** Hệ thống **ĐẠT** ngưỡng ≤ 2 giây với **100%** yêu cầu (cả đọc lẫn ghi cạnh tranh với 30 client đồng thời trên máy demo Windows 11).

### 4.2. NFR-02 — Đồng bộ trạng thái liên vai trò (Mục tiêu: ≤ 3.000 ms)

1. **Đo qua HTTP API (`benchmark_nfr.py`, 15 mẫu với chu kỳ polling 2,0 giây và pha ngẫu nhiên):**
   - Nhỏ nhất: `289.8 ms` | Trung bình: `1137.7 ms` | Trung vị: `1272.0 ms` | p95: `1828.2 ms` | Lớn nhất: `1916.7 ms` | Tỷ lệ ≤ 3.000 ms: **100.00%**.
2. **Đo thực tế trên trình duyệt Chrome nhiều phiên song song (`browser_e2e_evidence.mjs`, không tải lại trang):**
   - Phục vụ gọi món (Mobile `390×844`) → Bếp & Quầy bar tự động nhận phiếu: **`1436 ms`**
   - Bếp bấm `Đã xong (READY)` → Phục vụ (Mobile) tự động hiển thị ở `#/ready-items`: **`2343 ms`**
   - Thu ngân xác nhận thanh toán → Phục vụ (Mobile) tự động thấy bàn chuyển `Đang dọn (CLEANING)`: **`2060 ms`**

**Kết luận NFR-02:** Cơ chế polling 2 giây **ĐẠT** ngưỡng đồng bộ ≤ 3 giây trong cả mô phỏng API lẫn chạy thật trên trình duyệt nhiều vai trò.

### 4.3. NFR-03, NFR-04, NFR-05, NFR-06 và minh chứng giao diện thực tế
- **NFR-03 (Bảo mật & Phân quyền):** Đạt 100% qua băm PBKDF2-SHA256 có salt, token server 8h, kiểm tra quyền và trạng thái khóa mỗi request.
- **NFR-04 (Giao diện Desktop & Mobile):** Đạt 100% luồng trên Chrome thật ở cả viewport Mobile `390×844` (không tràn ngang) và Desktop `1366×768`; 10 ảnh chụp minh chứng đã kiểm tra trực quan rõ nét, đúng tiếng Việt.
- **NFR-05 (Toàn vẹn & Audit):** Đạt 100%; không lỗi khóa ngoại, bảo toàn rollback khi xung đột/lỗi giao dịch, `audit_events` lưu vết đầy đủ không lộ mật khẩu/token.
- **NFR-06 (Bảo trì & Triển khai):** Đạt; cấu trúc phân lớp rõ ràng, bộ test tự động tái lập được bằng 1 lệnh, gói nộp `GoiNop_HeThong` chạy ngay qua `start_demo.ps1` / `start_demo.sh`.

---

## 5. Đánh giá tổng thể, tồn tại và kết luận nghiệm thu

1. **Tính nhất quán với Phân tích & Thiết kế:** `schema.sql` của B1 khớp mã SHA-256 100% với bản chuẩn A2; toàn bộ 22 endpoint, 7 DTO, 10 quy tắc nghiệp vụ và 14 Use Case MVP được hiện thực và kiểm chứng xuyên suốt từ DB → API → UI.
2. **Các vấn đề mức Thấp đã ghi nhận (không ảnh hưởng luồng cốt lõi):**
   - `DEF-01` (B2 CSS): `.toast-stack` trong `global.css` thiếu `pointer-events: none`, tạm che nút ở góc dưới phải trong 3,8s sau khi hiện Toast. Đã ghi nhận khuyến nghị B2 bổ sung.
   - `DOC-01` (B2 README / favicon): Hai link tương đối trong `B2 - Frontend/README.md` chưa khớp tên file trên Drive; `index.html` chưa có favicon nên phát sinh 1 log `404 /favicon.ico` trên trình duyệt.
   - Chức năng `UC-15..UC-20` (`FR-15..FR-16`) chưa triển khai đúng theo phạm vi mở rộng đã thống nhất.
3. **Kết luận nghiệm thu:** Hệ thống tích hợp **Đạt yêu cầu nghiệm thu MVP**, sẵn sàng bàn giao và trình diễn bảo vệ bài tập lớn.
