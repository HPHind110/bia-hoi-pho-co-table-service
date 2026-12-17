# B2 Frontend — Hệ Thống Quản Lý Phục Vụ Bàn (Nhà Hàng Bia Hơi Phố Cổ)

Phân hệ giao diện người dùng (**B2 – Frontend**) xây dựng bằng **React 18 + Vite 6 + React Router v6 (`HashRouter`)**, tích hợp chuẩn 100% với **22 endpoint** trong `API_Contract.md` (A2) và **Backend FastAPI** (B1).

## 1. Chạy Tích Hợp Với Backend B1

```powershell
# Chạy Vite Dev (tự kết nối Backend B1 tại http://localhost:8000)
cd frontend
npm install
npm run dev

# Hoặc build tĩnh để Backend B1 phục vụ cùng origin (http://localhost:8000/)
npm run build
# Sau đó ở thư mục backend/: $env:FRONTEND_DIR="..\frontend\dist"; python run.py
```

## 2. Chạy Kiểm Thử Tự Động B2
```powershell
npm test                                               # Chạy 4 bộ test luồng UC-01..UC-14 ở chế độ Mock
$env:LIVE_TEST_URL="http://localhost:8000"; npm test   # Chạy trực tiếp kiểm chứng tích hợp vào Backend B1
```

## 3. Tài Liệu Bàn Giao Của B2
- Bảng ánh xạ Màn hình ↔ Use Case ↔ Endpoint B1 (gửi B3): [02-b2-screen-usecase-traceability.md](../docs/b2-frontend/02-b2-screen-usecase-traceability.md)
- Hướng dẫn chạy & Bản nháp báo cáo B2: [03-b2-guide-and-report-draft.md](../docs/b2-frontend/03-b2-guide-and-report-draft.md)
