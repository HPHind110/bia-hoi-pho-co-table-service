# Hướng Dẫn Chạy & Kiểm Thử — Gói Nộp Hệ Thống (Bia Hơi Phố Cổ)

Gói nộp bao gồm đầy đủ **Backend (FastAPI + SQLite)**, **Frontend (React + bản build tĩnh `frontend/dist` sẵn sàng chạy ngay không cần Node.js)**, **schema SQL gốc (`schema.sql`)**, và **bộ kiểm thử tích hợp B3 (`tests_b3/`)**.

## 1. Cấu trúc gói nộp

```
GoiNop_HeThong/
├── backend/              # Mã nguồn Backend B1 (Python 3.10+, FastAPI, SQLite)
├── frontend/             # Mã nguồn Frontend B2 (kèm dist/ đã build sẵn)
├── tests_b3/             # Bộ kiểm thử tích hợp & đo tải B3
├── schema.sql            # Bản DDL gốc từ A2 (trùng khớp backend/app/db/schema.sql)
├── start_demo.ps1        # Script khởi động nhanh trên Windows
├── start_demo.sh         # Script khởi động nhanh trên macOS / Linux
└── README_HUONG_DAN_CHAY.md
```

## 2. Chạy demo nhanh (chỉ cần Python 3.10+)

> **Lưu ý:** Nếu tải về từ Google Drive, hãy giải nén ra ổ đĩa cục bộ (ví dụ `C:\pttkht-demo\`) trước khi chạy để tránh Google Drive khóa file `.venv` hoặc SQLite.

### Trên Windows (PowerShell)
```powershell
cd GoiNop_HeThong
.\start_demo.ps1
```

### Trên macOS / Linux
```bash
cd GoiNop_HeThong
chmod +x start_demo.sh
./start_demo.sh
```

Mở trình duyệt tại **`http://localhost:8000/`** (hoặc `http://<IP-máy>:8000/` trên điện thoại trong cùng Wi-Fi).  
Tài liệu API Swagger: **`http://localhost:8000/docs`** · Health check: **`http://localhost:8000/api/health`**.

## 3. Tài khoản demo mẫu (mật khẩu chung: `123456`)

| Tài khoản | Vai trò | Chức năng chính |
|---|---|---|
| `waiter_demo`, `waiter_demo2` | `WAITER` (Phục vụ) | Sơ đồ 25 bàn, mở/chuyển/gộp/dọn bàn, gọi món, xác nhận phục vụ |
| `kitchen_demo` | `KITCHEN` (Bếp) | Hàng đợi đồ ăn (`FOOD`), cập nhật chế biến, báo hết món |
| `bar_demo` | `KITCHEN` (Quầy bar) | Hàng đợi đồ uống (`DRINK`), cập nhật chế biến, báo hết món |
| `cashier_demo` | `CASHIER` (Thu ngân) | Kiểm tra đơn, chuyển/gộp bàn, lập hóa đơn, thanh toán & in hóa đơn |
| `manager_demo` | `MANAGER` (Quản lý) | Tài khoản/phân quyền, hủy món ngoại lệ, báo hết món, xem bàn/hóa đơn |

## 4. Đặt lại dữ liệu sạch trước buổi demo

Dừng máy chủ (`Ctrl+C`), sau đó chạy trong thư mục `backend/`:
```powershell
.\.venv\Scripts\python.exe -m scripts.reset_db
```

## 5. Chạy lại bộ kiểm thử tự động

1. **Test đơn vị & API B1 (52 ca):**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m pytest -v
   ```
2. **Test luồng khói & tích hợp B3 (khi máy chủ đang chạy ở cổng 8000):**
   ```powershell
   # Tại backend/
   .\.venv\Scripts\python.exe -m scripts.smoke_e2e http://localhost:8000

   # Tại tests_b3/
   ..\backend\.venv\Scripts\python.exe -m pytest test_b3_integration.py -v
   ..\backend\.venv\Scripts\python.exe benchmark_nfr.py http://localhost:8000
   ```
3. **Test giao diện E2E bằng Chrome (tùy chọn, cần Node.js 18+ và Google Chrome):**
   ```powershell
   cd tests_b3
   npm install
   node browser_e2e_evidence.mjs http://localhost:8000
   ```
