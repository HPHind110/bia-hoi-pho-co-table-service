# Frontend Bia Hơi Phố Cổ

Ở thư mục này chạy `npm ci` để cài đúng lockfile. `npm run dev` mở Vite development, mặc định kết nối máy chủ cùng hostname cổng 8000. Chỉ ở development mới có nút cấu hình API và MOCK.

- `npm run build:demo` tạo `dist` dành cho hai script khởi động. Đăng nhập nhanh, mỗi tab một vai trò, dùng API cùng origin.
- `npm run build` tạo `dist-production`. Vite thay nguồn dữ liệu giả và danh sách tài khoản demo bằng module liveOnly.
- `npm test` chạy B2 mock trong Node. Dùng [runner ở gốc repo](../README.md) cho B2 LIVE và B3 trên DB cô lập.

Các báo cáo B2 trước đợt này giữ để truy vết. Tham khảo [thay đổi giai đoạn 1](../docs/review-phase-1/REVIEW.md) trước khi trình bày.
