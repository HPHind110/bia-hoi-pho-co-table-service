# Kịch Bản Trình Diễn Hệ Thống (Demo) — B3

**Hệ thống:** Quản lý phục vụ bàn tại Nhà hàng Bia Hơi Phố Cổ (`UC-01..UC-14`)  
**Thời lượng dự kiến:** ~12 phút (6 phân cảnh)  
**Tài liệu liên kết:** `FullA.docx` (mục 5.8.1), `B1 - Backend/HuongDan_KetNoi_API.md`, `B2 - Frontend/BaoCao_va_HuongDan_TichHop_B2.md`

---

## 1. Chuẩn bị trước buổi bảo vệ / trình diễn

1. **Khởi động máy chủ từ gói nộp sạch (`GoiNop_HeThong/`):**
   - Trên Windows PowerShell: chạy `.\start_demo.ps1` (hoặc đưa dữ liệu về trạng thái 25 bàn trống sạch bằng `python -m scripts.reset_db` trong `backend/` trước khi bật `run.py` với `FRONTEND_DIR=..\frontend\dist`).
   - Kiểm tra nhanh `http://localhost:8000/api/health` trả `{"data":{"status":"ok"}}`.
2. **Thiết lập thiết bị trình diễn đa vai trò (khuyến nghị):**
   - Trên máy tính trình chiếu: mở **3 tab/cửa sổ Chrome cạnh nhau** (nhờ dùng `sessionStorage`, mỗi tab giữ 1 phiên đăng nhập riêng):
     - Tab 1: **Bếp (`kitchen_demo` / `123456`)** và **Quầy bar (`bar_demo` / `123456`)** (hoặc chuyển nhanh bằng nút lọc trên màn `Hàng đợi Bếp/Quầy`).
     - Tab 2: **Thu ngân (`cashier_demo` / `123456`)** tại `#/billing`.
     - Tab 3: **Quản lý (`manager_demo` / `123456`)** tại `#/tables` / `#/cancel-approvals` / `#/accounts`.
   - Trên điện thoại (cùng Wi-Fi, mở `http://<IP-máy>:8000/`) hoặc cửa sổ thu hẹp cỡ Mobile (`390×844`): đăng nhập **Phục vụ (`waiter_demo` / `123456`)** để minh họa trực tiếp giao diện di động (`NFR-04`) và đồng bộ tức thời (`NFR-02`).
3. **Danh sách tài khoản mẫu (mật khẩu chung `123456`):**
   - `waiter_demo` (`WAITER`), `waiter_demo2` (`WAITER`), `kitchen_demo` (`KITCHEN` — lọc `FOOD`), `bar_demo` (`KITCHEN` — lọc `DRINK`), `cashier_demo` (`CASHIER`), `manager_demo` (`MANAGER`).

---

## 2. Kịch bản trình diễn chi tiết (6 phân cảnh)

### Cảnh 1: Xác thực, phân quyền và khóa tài khoản tức thời (~2 phút)
**Mục tiêu:** Chứng minh `UC-01`, `UC-02`, `UC-03`, `QT-09`, `NFR-03`.

| Bước | Vai trò & Màn hình | Thao tác cụ thể | Dữ liệu nhập | Kết quả mong đợi & Điểm nhấn báo cáo |
|---|---|---|---|---|
| 1.1 | Chưa đăng nhập (`#/login`) | Nhập sai mật khẩu cho `waiter_demo` | `waiter_demo` / `sai123` | Báo lỗi `401 AUTH_INVALID_CREDENTIALS` ("Sai tên đăng nhập hoặc mật khẩu"). |
| 1.2 | Phục vụ (`waiter_demo`) | Đăng nhập đúng → thử gõ URL `#/accounts` | `waiter_demo` / `123456` | Vào `#/tables`; gõ `#/accounts` bị `ProtectedRoute` chặn (`Truy cập bị từ chối QT-09`). |
| 1.3 | Quản lý (`manager_demo`) | Vào `#/accounts` → tạo tài khoản `pv_test` → đăng nhập ở tab khác → Quản lý bấm `Khóa` | `pv_test`, `123456`, `WAITER` | Tab `pv_test` bị đẩy ra màn hình đăng nhập ở thao tác kế tiếp (`403 AUTH_ACCOUNT_LOCKED`) do backend kiểm tra `is_active` mỗi request. |

### Cảnh 2: Mở bàn, gọi món nhiều lượt & phân luồng Bếp/Quầy (~2,5 phút)
**Mục tiêu:** Chứng minh `UC-04`, `UC-05`, `UC-07`, `UC-09`, `QT-01`, `QT-04`, `QT-07`, `NFR-02`.

| Bước | Vai trò & Màn hình | Thao tác cụ thể | Dữ liệu nhập | Kết quả mong đợi & Điểm nhấn báo cáo |
|---|---|---|---|---|
| 2.1 | Phục vụ (`#/tables`) | Lọc `Tầng 1` → chọn bàn `T1-01` (Trống) → bấm `Mở bàn` | Số khách: `4`, ghi chú: `Nhóm công ty` | Bàn `T1-01` chuyển `Đang phục vụ (OCCUPIED)`, mở sang chi tiết Đơn `#1`. |
| 2.2 | Phục vụ (`#/orders/1`) | Chọn `Bia hơi Hà Nội (cốc)` × 2, `Lạc rang` × 1, `Đậu phụ rán` × 1 → bấm `Xác nhận gọi món` | Lượt 1 (`batch_no = 1`) | Tự động tách luồng (`QT-04`): **≤ 3 giây** sau, tab Quầy bar (`DRINK`) hiện `Bia hơi Hà Nội`, tab Bếp (`FOOD`) hiện `Lạc rang` và `Đậu phụ rán` (`NFR-02`). |
| 2.3 | Phục vụ (`#/orders/1`) | Gọi thêm lượt 2: `Bia hơi Hà Nội (cốc)` × 2 | Lượt 2 (`batch_no = 2`) | Lưu thành lượt mới, giữ nguyên đơn giá tại thời điểm gọi (`QT-07`). |

### Cảnh 3: Các tình huống ngoại lệ nghiệp vụ (~2,5 phút)
**Mục tiêu:** Chứng minh `UC-08`, `UC-11`, `QT-03`, `QT-10`.

| Bước | Vai trò & Màn hình | Thao tác cụ thể | Dữ liệu nhập | Kết quả mong đợi & Điểm nhấn báo cáo |
|---|---|---|---|---|
| 3.1 | Bếp (`#/menu-availability`) | Đánh dấu món `Nem chua rán` thành `Tạm hết` | `is_available = false` | Trên màn hình gọi món của Phục vụ, `Nem chua rán` vẫn hiển thị nhãn `Tạm hết` nhưng nút `Chọn` bị khóa (`QT-10`); món đã gọi không bị mất. (Sau đó mở bán lại). |
| 3.2 | Phục vụ (`#/orders/1`) | Sửa SL dòng `Bia hơi` lượt 2 còn `PENDING` từ `2` → `4` | `quantity = 4` | Cập nhật thành công (`PATCH /api/order-items/{id}`), tab Quầy bar tự động cập nhật `× 4`. |
| 3.3 | Bếp & Phục vụ | Bếp bấm `Bắt đầu làm (PREPARING)` cho `Đậu phụ rán`. Phục vụ bấm `Hủy món (Cần QL)` trên dòng đó | Lý do: `Khách đổi ý` | Hệ thống từ chối với `403 QT03_APPROVAL_REQUIRED` ("Cần Quản lý duyệt"). |
| 3.4 | Quản lý (`#/cancel-approvals`) | Chọn `Đậu phụ rán` → bấm `Duyệt hủy món này` → thử để trống lý do rồi nhập lý do hợp lệ | Lý do: `Bếp quá tải, khách xin hủy` | Trống lý do báo `400 VALIDATION_ERROR`; có lý do chuyển `CANCELLED` và ghi `approved_by` là ID Quản lý (`QT-03`). |

### Cảnh 4: Chuyển bàn và Gộp bàn (~1,5 phút)
**Mục tiêu:** Chứng minh `UC-06`, `QT-05`.

| Bước | Vai trò & Màn hình | Thao tác cụ thể | Dữ liệu nhập | Kết quả mong đợi & Điểm nhấn báo cáo |
|---|---|---|---|---|
| 4.1 | Phục vụ (`#/tables`) | Mở bàn `T1-02` (2 khách), gọi 1 `Coca-Cola` → bấm `Chuyển` sang bàn trống `T1-03` | Nguồn `T1-02` → Đích `T1-03` | `T1-02` về `Trống`, `T1-03` nhận đơn của `T1-02`. |
| 4.2 | Phục vụ (`#/tables`) | Bấm `Gộp` bàn `T1-03` vào bàn `T1-01` | Nguồn `T1-03` → Đích `T1-01` | `T1-03` về `Trống`, đơn `T1-03` đóng trạng thái `MERGED`, dòng `Coca-Cola` chuyển sang `T1-01` với `batch_no` đánh lại không trùng (`batch_no = 3`), số khách cộng thành `6`. |

### Cảnh 5: Hoàn tất chế biến, Phục vụ, Lập hóa đơn, Thanh toán & Dọn bàn (~2,5 phút)
**Mục tiêu:** Chứng minh `UC-09`, `UC-10`, `UC-12`, `UC-13`, `UC-14`, `QT-06`, `QT-08`.

| Bước | Vai trò & Màn hình | Thao tác cụ thể | Dữ liệu nhập | Kết quả mong đợi & Điểm nhấn báo cáo |
|---|---|---|---|---|
| 5.1 | Quầy bar & Bếp | Quầy bar bấm `Bắt đầu làm` → `Đã xong` cho các dòng Bia/Coca; Bếp bấm `Bắt đầu làm` → `Đã xong` cho `Lạc rang` | Chuyển từng bước `PENDING → PREPARING → READY` | Món hoàn thành biến mất khỏi hàng đợi Bếp/Quầy và tự động hiện trên `#/ready-items` của Phục vụ. |
| 5.2 | Thu ngân (`#/billing`) | Chọn bàn `T1-01` trước khi Phục vụ bưng hết món, thử bấm `Lập hóa đơn` | — | Bị chặn `409 QT06_INVOICE_BLOCKED` và hiện cảnh báo danh sách món chưa phục vụ xong (`QT-06`). |
| 5.3 | Phục vụ (`#/ready-items`) | Bấm `Xác nhận Đã phục vụ` cho tất cả món `READY` | — | Các dòng chuyển `SERVED`, ghi `served_at`, cập nhật `subtotal_served`. |
| 5.4 | Thu ngân (`#/billing`) | Xem `Phiếu tạm tính`, nhập giảm giá `10.000`, bấm `Lập hóa đơn` → thử nhập thiếu tiền khi thu → chọn `Chuyển khoản` và bấm `Điền đủ` → `Xác nhận thanh toán & Xuất HĐ` | Giảm `10000`, thu đúng `total_amount` | Sai tiền bị `409 QT08_PAYMENT_MISMATCH`. Thu đủ hiện modal `HÓA ĐƠN BÁN HÀNG` để in/PDF; bàn `T1-01` tự động đổi sang `Đang dọn (CLEANING)` trên tab Phục vụ sau ~2 giây. |
| 5.5 | Phục vụ (`#/tables`) | Bấm `Xác nhận đã dọn` trên bàn `T1-01` | — | Bàn `T1-01` trở về `Trống (AVAILABLE)`, sẵn sàng đón lượt khách mới. |

### Cảnh 6: Kiểm chứng Nhật ký Kiểm toán SQLite & Kiểm thử tự động (~1 phút)
**Mục tiêu:** Chứng minh `NFR-05`, `NFR-06` và tính nhất quán với thiết kế.

| Bước | Công cụ | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| 6.1 | DB Browser for SQLite / CLI | Truy vấn 15 dòng mới nhất của bảng `audit_events` trong `backend/data/restaurant.db` | Thấy đủ chuỗi `TABLE_OPEN`, `ORDER_ADD_ITEMS`, `ITEM_UPDATE`, `ITEM_CANCEL`, `TABLE_MERGE`, `INVOICE_CREATE`, `PAYMENT_CONFIRM`, `TABLE_CLEAN` kèm `actor_id` và JSON trước/sau, không có mật khẩu/token. |
| 6.2 | PowerShell | Chạy nhanh `pytest` (52 ca B1 + 15 ca B3) hoặc `smoke_e2e.py` | Toàn bộ đạt 100%, khẳng định tính ổn định của hệ thống. |

---

## 3. Phương án dự phòng sự cố khi demo

- **Cổng `8000` đang bị chiếm:** Chạy `$env:PORT = "8080"` trước khi chạy `python run.py` và mở `http://localhost:8080/`.
- **Dữ liệu bị thử nghiệm lộn xộn trước giờ chấm:** Dừng server (`Ctrl+C`), chạy `python -m scripts.reset_db` trong `backend/`, rồi bật lại `python run.py`.
- **Không kết nối được Wi-Fi nội bộ từ điện thoại:** Dùng ngay trình duyệt Chrome trên laptop demo, mở DevTools (`Ctrl+Shift+M`) chọn khung Mobile `390×844` cho tab Phục vụ cạnh các tab Desktop.
- **Toast che nút góc dưới phải (nếu bấm ngay sau khi Lập hóa đơn — `DEF-01`):** Đợi ~4 giây cho Toast tự tắt hoặc cuộn nhẹ màn hình xuống rồi bấm `Xác nhận thanh toán & Xuất HĐ`.
