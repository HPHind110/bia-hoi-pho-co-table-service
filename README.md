# Bia Hơi Phố Cổ · Quản lý phục vụ bàn

MVP gồm 14 ca sử dụng, 4 vai trò, 25 bàn trên hai tầng và 150 chỗ trong dữ liệu mẫu mới. React giao tiếp với FastAPI qua 22 thao tác REST. SQLite lưu dữ liệu trong 8 bảng. Phiên nằm trong bộ nhớ của một tiến trình máy chủ.

## Demo trên Windows

Nhấp đúp **Demo_Windows.cmd** trong thư mục repo. Khi thấy Uvicorn sẵn sàng, mở [localhost:8068](http://localhost:8068/). Giữ cửa sổ đó mở. Tệp này dùng riêng `backend/data/demo-windows.db`.

Có thể chạy từ PowerShell ở gốc repo với cổng tự chọn.

```powershell
$env:PORT = "8067"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start_demo.ps1
```

Mở [localhost:8067](http://localhost:8067/). Mỗi vai trò dùng một tab mới. Trên macOS/Linux chạy `bash start_demo.sh`. Hai script mặc định lắng nghe trên 127.0.0.1 cổng 8000, dùng `backend/data/demo-phase1.db`. Lần đầu cần Python 3.10+ và nguồn cài các gói trong `backend/requirements.txt`. Khi đã có venv và dist, demo cùng máy hoạt động ngoại tuyến.

Để diễn tập lại, đặt `DEMO_DB_PATH` thành đường dẫn tuyệt đối **mới** trước khi chạy script. Không trỏ script demo vào dữ liệu vận hành. Không cần reset database. Biến `DB_PATH` thuộc backend chạy trực tiếp. `DEMO_PASSWORD` tùy chỉnh cần nhập thủ công khi đăng nhập.

## Tài khoản mẫu

Mật khẩu mặc định của bản demo là `123456`. Quầy bar và bếp dùng chung vai trò KITCHEN.

| Tài khoản | Vai trò | Chức năng chính |
|---|---|---|
| `waiter_demo`, `waiter_demo2` | `WAITER` (Phục vụ) | Sơ đồ 25 bàn, mở/chuyển/gộp/dọn bàn, gọi món, xác nhận phục vụ |
| `kitchen_demo` | `KITCHEN` (Bếp) | Hàng đợi đồ ăn (`FOOD`), cập nhật chế biến, báo hết món |
| `bar_demo` | `KITCHEN` (Quầy bar) | Hàng đợi đồ uống (`DRINK`), cập nhật chế biến, báo hết món |
| `cashier_demo` | `CASHIER` (Thu ngân) | Kiểm tra đơn, chuyển/gộp bàn, lập hóa đơn, thanh toán & in hóa đơn |
| `manager_demo` | `MANAGER` (Quản lý) | Tài khoản/phân quyền, hủy món ngoại lệ, báo hết món, xem bàn/hóa đơn |

## Ba chế độ hoạt động

| Chế độ | Frontend, chạy trong frontend/ sau npm ci | Backend |
|---|---|---|
| DEVELOPMENT | `npm run dev` cho phép đổi API và MOCK | `APP_MODE=DEVELOPMENT`, dùng DB phát triển riêng |
| DEMO | `npm run build:demo` ghi vào dist, cùng origin và đăng nhập nhanh | Hai script khởi động đặt APP_MODE=DEMO |
| PRODUCTION | `npm run build` ghi vào dist-production, cùng origin, bỏ mock và tài khoản mẫu | Mặc định khi chạy trực tiếp, không tự seed. Dùng DB riêng và FRONTEND_DIR trỏ đúng dist-production |

Chỉ dùng thư mục tương ứng với chế độ. Máy chủ không tự chuyển đổi nội dung bundle. Với production, cần quy trình cấp tài khoản đầu tiên và cấu hình môi trường riêng trước khi vận hành. Không dùng script demo để triển khai.

## Cập nhật sức chứa tùy chọn

Dữ liệu cũ giữ nguyên. Dừng tiến trình đang sử dụng **bản sao DB mẫu**, sao lưu rồi chạy từ thư mục backend. Lệnh đầu chỉ đọc. Chỉ thêm `--apply` nếu đã đối chiếu từng bàn và muốn ghi thay đổi. Script từ chối cấu hình khác mẫu cũ hoặc có bàn chưa trống.

```powershell
.\.venv\Scripts\python.exe -m scripts.update_sample_capacity C:\demo\sample-copy.db
.\.venv\Scripts\python.exe -m scripts.update_sample_capacity C:\demo\sample-copy.db --apply
```

## Kiểm thử tách biệt

Từ gốc repo, dùng Python trong venv của backend. Cài Playwright bằng `npm.cmd install --prefix tests_b3` nếu chưa có. Đặt CHROME_PATH trỏ tới Chrome, Edge hoặc Chromium tương thích nếu cần.

```powershell
.\backend\.venv\Scripts\python.exe tests_b3\run_phase1.py
```

Có thể thêm tên bộ test sau lệnh, ví dụ `cases browser extra`. Runner tự cấp cổng loopback, thư mục tạm và DB mới cho từng bộ. Không chạy smoke, benchmark hay B3 trực tiếp trên DB đang dùng. Xem [kết quả](docs/review-phase-1/TEST_RESULTS.md), [hướng dẫn trình bày](docs/review-phase-1/DEMO_GUIDE.md), [đối chiếu thiết kế](docs/review-phase-1/TRACEABILITY.md) và [đánh giá kỹ thuật](docs/review-phase-1/REVIEW.md).
