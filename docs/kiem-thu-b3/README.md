# B3 – Tích hợp và Kiểm thử · Hệ thống Quản lý Phục vụ Bàn (Nhà hàng Bia Hơi Phố Cổ)

Thư mục bàn giao của vị trí **B3 – Tích hợp và Kiểm thử** cho Bài tập lớn môn Phân tích và Thiết kế Hệ thống Thông tin (`MI3120`).

## 1. Tóm tắt kết quả kiểm thử thực tế (17/12/2026)

- **B1 Backend (`pytest` trên Windows 11):** **52 / 52 ca Đạt (100%)** (`53.72s`).
- **B2 Frontend (`node --test`):** **4 / 4 bộ Đạt** ở chế độ Mock (`258.6ms`) và **4 / 4 bộ Đạt** khi nối trực tiếp Backend B1 (`1.91s`).
- **Smoke E2E trên máy chủ tích hợp (`FRONTEND_DIR`):** **16 / 16 bước `[OK ]`**.
- **Kiểm thử tích hợp chuyên sâu B3 (`IT-00..IT-14` qua HTTP thật + kiểm tra SQLite):** **15 / 15 ca Đạt (100%)** (`23.86s`).
- **Kiểm thử E2E trên Chrome thật (4 vai trò song song, Mobile `390×844` + Desktop `1366×768`):** **Đạt 100%**, 0 lỗi console/JS/5xx, thu đủ **10 ảnh minh chứng**.
- **Đo kiểm phi chức năng:**
  - **NFR-01 (30 client đồng thời):** Tải đọc 1.200 req (`p95 = 77.2 ms`, max `164.4 ms`, **0 lỗi**); Tải hỗn hợp đọc+ghi 456 req (`p95 = 345.2 ms`, max `1348.4 ms`, **0 lỗi**) → **100% ≤ 2.000 ms**.
  - **NFR-02 (Đồng bộ ≤ 3 giây):** Qua HTTP polling 2s đạt TB `1137.7 ms`, max `1916.7 ms` (**100% ≤ 3.000 ms**); trên Chrome thật đạt `1436 ms` (gọi món → Bếp/Quầy), `2343 ms` (Bếp xong → Phục vụ), `2060 ms` (Thanh toán → Phục vụ dọn bàn).

## 2. Cấu trúc thư mục bàn giao B3

| Đường dẫn | Nội dung |
|---|---|
| `README.md` | File này — tổng quan kết quả và hướng dẫn sử dụng |
| `BangTruyVet_TongHop_B3.md` | Bảng truy vết xuyên suốt `FR / QT / UC / NFR ↔ Thiết kế A2 ↔ Mã nguồn B1 ↔ Giao diện B2 ↔ Kiểm thử & Kết quả thực tế` |
| `DoiChieu_YeuCau_ThietKe_MaNguon_B3.md` | Đối chiếu SHA-256 `schema.sql`, 22 endpoint, 7 DTO, ma trận quyền, 13 chi tiết B1 và 2 ghi nhận mức Thấp (`DEF-01`, `DOC-01`) |
| `KichBan_Demo_HeThong_B3.md` | Kịch bản trình diễn hệ thống ~12 phút (6 phân cảnh) và phương án dự phòng sự cố |
| `BaoCao_KiemThu_TichHop_B3.md` | Báo cáo kiểm thử tích hợp & nghiệm thu (dạng Markdown, sẵn sàng ghép báo cáo chung) |
| `BaoCao_KiemThu_TichHop_B3.docx` | Báo cáo Word đã định dạng và **nhúng trực tiếp ảnh chụp màn hình thật** từ Chrome |
| `BoTest_TichHop/` | Mã nguồn bộ test tích hợp B3 (`test_b3_integration.py`, `benchmark_nfr.py`, `browser_e2e_evidence.mjs`, `run_all_b3_tests.ps1`) |
| `MinhChung_KiemThu/` | Toàn bộ log chạy thật, JUnit XML, `audit_events_sample.json` và 10 ảnh chụp trong `AnhChup_GiaoDien/` |
| `GoiNop_HeThong/` | Gói mã nguồn sạch sẵn sàng chạy demo ngay (`backend/`, `frontend/` kèm `dist/`, `tests_b3/`, `schema.sql`, `start_demo.ps1`, `start_demo.sh`) |
| `GoiNop_HeThong_PTTKHT_BiaHoiPhoCo.zip` | Bản nén chuẩn UTF-8 của `GoiNop_HeThong/` để nộp bài |

## 3. Chạy nhanh hệ thống từ gói nộp

Trên Windows (PowerShell):

```powershell
cd GoiNop_HeThong
.\start_demo.ps1
```

Mở trình duyệt tại **`http://localhost:8000/`** (tài khoản mẫu `waiter_demo`, `kitchen_demo`, `bar_demo`, `cashier_demo`, `manager_demo` — mật khẩu `123456`). Xem chi tiết tại `GoiNop_HeThong/README_HUONG_DAN_CHAY.md`.
