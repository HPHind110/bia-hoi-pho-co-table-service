# Hướng Dẫn Chạy Tích Hợp B1 ↔ B2 & Bản Nháp Báo Cáo Phần B2 (Frontend)

## 1. Hai Cách Chạy Hệ Thống Đầy Đủ (Backend B1 + Frontend B2)

### Cách 1 — Chạy 1 máy chủ duy nhất phục vụ cả API và Giao diện (Khuyên dùng khi Demo cho giảng viên & B3!)
Theo đúng hướng dẫn của B1 (`HuongDan_KetNoi_API.md` mục 1):

```powershell
# Bước 1: Build Frontend B2 ra thư mục frontend/dist (chỉ cần chạy 1 lần khi sửa code)
cd frontend
npm install
npm run build

# Bước 2: Chạy Backend B1 và trỏ FRONTEND_DIR tới frontend/dist
cd ..\backend
.\.venv\Scripts\Activate.ps1
$env:FRONTEND_DIR = "..\frontend\dist"
python run.py
```
→ Mở trình duyệt (hoặc điện thoại trong cùng Wi-Fi) tại **`http://localhost:8000/`** (hoặc `http://<IP-máy>:8000/`). Frontend tự động gọi `/api/...` cùng origin!

### Cách 2 — Chạy song song 2 cửa sổ khi phát triển / sửa code
- **Terminal 1 (Backend B1 — cổng 8000):**
  ```powershell
  cd backend
  .\.venv\Scripts\Activate.ps1
  python run.py
  ```
- **Terminal 2 (Frontend B2 — cổng 5173):**
  ```powershell
  cd frontend
  npm run dev
  ```
→ Mở trình duyệt tại **`http://localhost:5173/`** (tự động kết nối sang `http://localhost:8000`).

### Tài khoản demo chuẩn B1 (`backend/scripts/seed.py`, mật khẩu chung: `123456`)
| Tài khoản | Vai trò | Màn hình mặc định |
| :--- | :--- | :--- |
| `waiter_demo`, `waiter_demo2` | `WAITER` (Phục vụ) | Sơ đồ 25 bàn (`#/tables`) |
| `kitchen_demo` | `KITCHEN` (Bếp – mặc định lọc `FOOD`) | Hàng đợi Bếp (`#/kitchen-bar`) |
| `bar_demo` | `KITCHEN` (Quầy bar – mặc định lọc `DRINK`) | Hàng đợi Quầy bar (`#/kitchen-bar`) |
| `cashier_demo` | `CASHIER` (Thu ngân) | Hóa đơn & Thanh toán (`#/billing`) |
| `manager_demo` | `MANAGER` (Quản lý) | Sơ đồ bàn, Tài khoản (`#/accounts`), Hủy ngoại lệ (`#/cancel-approvals`) |

> **Mẹo demo đa vai trò trên cùng 1 máy:** Nhờ lưu phiên bằng `sessionStorage`, bạn có thể mở song song 4 tab trình duyệt đăng nhập 4 tài khoản (`waiter_demo`, `kitchen_demo`, `bar_demo`, `cashier_demo`) cùng lúc; mọi thay đổi tự động đồng bộ mỗi **2 giây**!

---

## 2. Kiểm Thử Tự Động Của B2 (`frontend/tests/mvpFlows.test.js`)

- **Kiểm thử độc lập chế độ Mock:**
  ```powershell
  cd frontend
  npm test
  ```
- **Kiểm thử tích hợp trực tiếp vào Backend B1 đang chạy tại cổng 8000:**
  ```powershell
  cd frontend
  $env:LIVE_TEST_URL = "http://localhost:8000"
  npm test
  ```

---

## 3. Bản Nháp Nội Dung Báo Cáo Phần B2 (Xây Dựng Giao Diện Người Dùng)

### 3.1. Kiến trúc Frontend và tích hợp với Thiết kế A2 & Backend B1
Phân hệ Frontend (B2) được xây dựng bằng **React 18 + Vite 6 + React Router v6 (`HashRouter`)**, tuân thủ chặt chẽ hợp đồng giao tiếp `API_Contract.md` (22 endpoint, JSON `snake_case`, kiểu số nguyên/boolean nghiêm ngặt và envelope `{"data", "message"}` / `{"error_code", "message"}`):

- **Không hard-code địa chỉ máy chủ:** `src/config/apiConfig.js` tự động nhận diện chế độ cùng origin khi Backend B1 phục vụ qua `FRONTEND_DIR`, hoặc trỏ sang cổng `8000` khi chạy chế độ phát triển; đồng thời hỗ trợ chuyển nhanh sang chế độ `MOCK DATA` để kiểm thử độc lập.
- **Quản lý phiên xác thực & phân quyền (`QT-09`):** Lưu `token` và `user` trong `sessionStorage` giúp hỗ trợ đa tab nhiều vai trò khi trình diễn; đính kèm `Authorization: Bearer <token>` ở mọi yêu cầu bảo vệ; tự động xóa phiên và chuyển về `#/login` khi nhận `401 AUTH_UNAUTHORIZED` hoặc `403 AUTH_ACCOUNT_LOCKED`.
- **Xử lý ngoại lệ theo `error_code`:** Xử lý đầy đủ các nhóm mã lỗi chuẩn từ B1 (`400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN / QT03_APPROVAL_REQUIRED`, `404 NOT_FOUND`, `409 QT01..QT10 / USERNAME_TAKEN / USER_SELF_LOCK`), tự động tải lại trạng thái bàn/đơn/hàng đợi khi phát sinh xung đột `409`.
- **Đồng bộ trạng thái thời gian thực (`NFR-02`):** Cơ chế polling định kỳ **2 giây** trên các màn hình tác nghiệp (`FloorMapPage`, `TableOrderPage`, `ReadyItemsPage`, `KitchenBarPage`, `BillingPage`, `CancelApprovalsPage`) và tự động dọn bộ đếm khi rời màn hình.
