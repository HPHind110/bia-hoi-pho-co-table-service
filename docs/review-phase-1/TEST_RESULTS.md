# Kết quả kiểm thử · 18/12/2026

Mốc trước là 06019aa được chạy lại trong phiên này. Mốc sau là nhánh local feature/demo-refinement chưa commit. Mỗi bộ dùng SQLite riêng do runner tạo hoặc tmp_path của pytest. Thư mục docs/kiem-thu-b3 giữ nguyên. Nhật ký dưới đây thuộc đợt mới.

## Kết quả trước và sau

| Bộ kiểm thử | Trước | Sau | Minh chứng |
|---|---|---|---|
| B1 pytest | 52/52, 67,29 giây | 55/55, 68,27 giây | [Trước](evidence/before-b1.txt) · [Sau](evidence/b1.txt) |
| B2 MOCK | 4/4 | 4/4 | [Trước](evidence/before-mock.txt) · [Sau](evidence/mock.txt) |
| B2 LIVE_API | 4/4 | 4/4 | [Trước](evidence/before-live.txt) · [Sau](evidence/live.txt) |
| B3 tích hợp HTTP | 15/15, 66,33 giây | 15/15, 68,07 giây | [Trước](evidence/before-b3.txt) · [Sau](evidence/b3.txt) |
| Smoke HTTP | 16 bước OK | 16 bước OK | [Trước](evidence/before-smoke.txt) · [Sau](evidence/smoke.txt) |
| E2E 4 vai trò, 5 phiên | Đạt, có chờ toast | Đạt, bỏ chờ toast, kiểm tra nội dung in | [Trước](evidence/before-browser.txt) · [Sau](evidence/browser.txt) |
| HTTP S1–S4 và đối chiếu SQLite | Chưa có | 4/4 | [Kịch bản](evidence/cases.txt) · [Audit](evidence/audit.json) |
| Playwright bổ sung S5 | Chưa có | Đạt | [Log](evidence/extra.txt) · [Ảnh](evidence/screens/) |
| Cấu hình production | Chưa đo | Đạt các kiểm tra riêng bên dưới | [Log](evidence/production.txt) |

B1 có một cảnh báo StarletteDeprecationWarning do TestClient dùng httpx. Không thay dependency để giấu cảnh báo. Ba bài B1 mới kiểm tra production không seed, sức chứa và dry-run trên DB thử, quản lý hủy PENDING và khóa dòng ở OPEN, CHECKOUT, PAID. B2 bổ sung đối chiếu từng ghế theo id trên cả hai adapter.

## Kiểm tra nghiệp vụ thực tế

1. **T1-01, bốn khách.** Bia từ 1 thành 4, bếp và quầy hoàn tất bia và lạc, phục vụ xác nhận hai dòng. Đậu đang làm chặn lập hóa đơn với HTTP 409. Phục vụ hủy bị 403, quản lý gửi toàn khoảng trắng bị 400. Quản lý có lý do được hủy. SQLite xác nhận người duyệt trùng actor và nội dung lý do. Hóa đơn 80.000 − 10.000 = 70.000 đồng. Thu 80.000 bị 409, thu 70.000 thành công, đúng một Payment. Bàn sau dọn về AVAILABLE. Luồng UI độc lập sinh [PDF A5 một trang](evidence/receipt.pdf), đọc lại đúng hai dòng, đúng số lượng và số tiền. Chưa thử máy in vật lý.
2. **T1-02 → T1-04 → T1-03.** Đơn đích có 4 khách, lạc lượt 1 và bia lượt 2, giá trị 35.000 đồng. Đơn nguồn MERGED trỏ đúng đơn đích. Audit có TABLE_TRANSFER và TABLE_MERGE. IT05 kiểm tra thêm các trường hợp từ chối.
3. **Tạm hết.** Lạc cũ còn nguyên, gọi thêm trả 409. Mở bán lại thành công ở lượt 3.
4. **Phân quyền.** Sai mật khẩu trả 401. Phục vụ gọi danh sách người dùng bị 403. Khóa tài khoản đang dùng có hiệu lực ở yêu cầu kế tiếp. Token sau logout bị 401. IT04 và IT12 kiểm chứng mở bàn, thu tiền đồng thời. TC12 kiểm tra rollback.
5. **Giao diện.** Bốn màn hình gồm sơ đồ, modal mở bàn, giỏ và thu ngân ở 390×844, 768×1024, 1366×768, 1920×1080. Kiểm tra 16 tổ hợp không tràn trang và modal nằm trong viewport. Trì hoãn phản hồi hóa đơn T1-02, chuyển T1-03 → T1-02 → T1-03 → T1-02 và tải lại. Số tiền tương ứng 45.000 và 30.000 đồng. Nhấn đúp lúc chờ chỉ phát một POST gọi món. Đã thử offline ở browser và dừng hẳn tiến trình backend thử. Sau restart, đăng nhập lại cùng tài khoản trong tab cũ khôi phục giỏ, không tự gửi lại POST.
6. **Cấu hình.** Kiểm tra bundle production không có sáu tên demo, mật khẩu chung hay khóa kho mock. Playwright không thấy đăng nhập nhanh hoặc nút cấu hình. Dù chèn cấu hình MOCK và đổi API_BASE, đăng nhập vẫn đến máy chủ cùng origin. DB production mới có 0 tài khoản cả khi đặt SEED_ON_START=1.

## NFR-01 và NFR-02

Windows 11 build 26300, Intel Family 6 Model 165, 12 CPU logic, RAM 7,8 GB. Python 3.13.15, FastAPI 0.168.2, Uvicorn 0.58.0, SQLite 3.50.4, httpx 0.28.1. Node 24.20.0, npm 11.19.0, Git 2.56.1.windows.2. Chạy loopback với một tiến trình backend. Dùng [benchmark_nfr.py](../../tests_b3/benchmark_nfr.py) nguyên bản sau thay đổi backend, không đổi ngưỡng. [Log chi tiết](evidence/after-bench.txt).

| Phép đo | Mẫu | Trung bình | p95 | Lớn nhất | Đạt ngưỡng |
|---|---:|---:|---:|---:|---:|
| 30 client đọc, 20 vòng | 1.200 | 5,1 ms | 7,9 ms | 16,7 ms | 100% ≤ 2 s |
| 15 luồng ghi + 15 luồng đọc | 519 | 54,4 ms | 92,4 ms | 1.447,1 ms | 100% ≤ 2 s |
| Riêng phần ghi trong tải hỗn hợp | 165 | 104,5 ms | 576,8 ms | 1.447,1 ms | 100% ≤ 2 s |
| Riêng phần đọc trong tải hỗn hợp | 354 | 31,1 ms | 65,1 ms | 99,1 ms | 100% ≤ 2 s |
| Quan sát đồng bộ qua API, chu kỳ 2 giây | 15 | 1.090,9 ms | 1.817,0 ms | 1.915,0 ms | 100% ≤ 3 s |

Hai phép tải có 0 lỗi. Hai dòng riêng là thành phần của 519 yêu cầu. Số client mô phỏng là số worker do script tạo. Không suy ra có 30 thiết bị vật lý hoặc mọi request đều bắt đầu cùng mili giây.

| Đồng bộ UI qua Playwright | Trước | Sau |
|---|---:|---:|
| Gọi món → bếp và quầy | 1.872 ms | 1.885 ms |
| Bếp hoàn tất → phục vụ | 2.339 ms | 2.383 ms |
| Thu ngân thu tiền → phục vụ thấy cần dọn | 112 ms | 1.918 ms |

Một mẫu mỗi hướng trong mỗi lần chạy, chịu ảnh hưởng pha polling. Cả ba mẫu sau nằm trong 3 giây. Chưa đủ dữ liệu để kết luận giao diện nhanh hơn hay cam kết mức này trên mạng thực.

## Môi trường và giới hạn tái lập

- Python được cài bằng wheel có sẵn vào venv riêng. Playwright Core 1.62.1 chạy trình duyệt Cốc Cốc nền Chromium. Edge dừng khi khởi tạo, nên cả lần trước và sau dùng Cốc Cốc. Log cũ của script dùng chữ Chrome chung ở dòng cuối.
- Phiên thực thi không phân giải được registry.npmjs.org và pypi.org. Không chạy được npm ci, Vite dev hay build Vite chuẩn. Để kiểm thử khi ngoại tuyến, dùng esbuild 0.12.15 cục bộ đóng gói JSX/CSS mới với phần thư viện React, React DOM, Router và Lucide tách từ bundle 06019aa trước phần cấu hình ứng dụng. Áp cùng lựa chọn module theo mode cho hai bản thử. Demo dist được lưu trong repo, production chỉ dùng thử. Cần chạy lại npm ci, npm run build:demo và npm run build cùng các bài trình duyệt khi có npm. Kết quả production ở đây chỉ áp dụng cho bản đóng gói ngoại tuyến.
- [start_demo.ps1](../../start_demo.ps1) chạy trên Windows PowerShell, [kiểm tra cùng phiên](evidence/launch.txt) trả 200 cho trang, JS, CSS và health. DB demo riêng có 25 bàn trống, 150 chỗ. Cổng 8000 bị chiếm. Cổng 8067 đã chạy nhưng kết nối từ phiên sandbox khác bị chặn, chưa xác nhận trình duyệt bên ngoài truy cập được. Đã thử Demo_Windows.cmd ở 8068, health trả 200 và kết thúc lần chạy thử. Chưa chạy script .sh.
- Runner [run_phase1.py](../../tests_b3/run_phase1.py) ghi log ở thư mục tạm mới. Đặt CHROME_PATH theo trình duyệt cục bộ. Để xem lại màn hình chọn ảnh trong [screens](evidence/screens/). Không kèm DB thử, thông tin phiên hoặc log HTTP có token.
