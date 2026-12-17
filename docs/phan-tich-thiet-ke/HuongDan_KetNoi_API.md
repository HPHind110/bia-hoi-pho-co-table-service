# Hướng dẫn kết nối Backend (B1) cho Frontend (B2) và Tích hợp/Kiểm thử (B3)

Tài liệu gốc của hợp đồng: `A - Phân tích và thiết kế/API_Contract.md`. Backend tuân thủ đúng đường dẫn, phương thức, tên trường, DTO và phân quyền trong đó. Tài liệu này bổ sung những gì cần biết **khi nối thật**: địa chỉ, token, danh sách mã lỗi đầy đủ, cách xử lý phía giao diện và ví dụ code.

## 1. Địa chỉ máy chủ

| Tình huống | Base URL |
|---|---|
| Frontend và Backend cùng máy | `http://localhost:8000` |
| Thiết bị khác trong cùng Wi-Fi (điện thoại, máy bạn khác) | `http://<IP máy chạy backend>:8000` — xem IP: macOS `ipconfig getifaddr en0`, Windows `ipconfig` |
| Backend phục vụ luôn giao diện (khuyên dùng khi demo) | Chạy `FRONTEND_DIR=/đường/dẫn/thư/mục/frontend python run.py`, mở `http://<IP>:8000/` và dùng đường dẫn tương đối `/api/...` |

Frontend **không hard-code** địa chỉ: đặt một hằng số cấu hình, ví dụ `const API_BASE = window.API_BASE || "";` (rỗng = cùng origin).

- Swagger thử trực tiếp: `<base>/docs` · OpenAPI: `openapi.json` (import vào Postman: *Import → File*).
- CORS mặc định cho phép mọi origin (`CORS_ORIGINS=*`), chấp nhận header `Authorization`, `Content-Type`, phương thức GET/POST/PATCH. Không dùng cookie.

## 2. Xác thực

1. `POST /api/auth/login` với `{"username", "password"}` → `data.token`, `data.user` (UserView), `data.expires_at` (UTC).
2. Lưu `token` và `user` (ví dụ `sessionStorage`). Mọi request khác gửi header:
   `Authorization: Bearer <token>`
3. Điều hướng màn hình theo `user.role`: WAITER → sơ đồ bàn/đơn; KITCHEN → hàng đợi (`kitchen_demo` dùng `category=FOOD`, `bar_demo` dùng `category=DRINK`); CASHIER → bàn chờ thanh toán; MANAGER → tài khoản/xem bàn/hủy ngoại lệ.
4. `POST /api/auth/logout` (không body) → xóa token phía client dù kết quả là 200 hay 401.
5. Token hết hạn sau 8 giờ, mất khi máy chủ khởi động lại. Khi nhận **401** ở bất kỳ API nào: xóa phiên, về trang đăng nhập.

Vai trò và trạng thái khóa được kiểm tra lại ở **mỗi request**: tài khoản bị QL khóa sẽ nhận 403 `AUTH_ACCOUNT_LOCKED` ngay ở request kế tiếp.

## 3. Định dạng phản hồi

```json
// Thành công (200 đọc/cập nhật, 201 tạo mới)
{"data": {...} hoặc [...], "message": "Mở bàn thành công"}

// Lỗi
{"error_code": "QT01_TABLE_OCCUPIED", "message": "Bàn không còn trống"}
```

- Danh sách rỗng trả `"data": []`.
- JSON `snake_case`; boolean thật (`true/false`); ID và tiền là **số nguyên**, không gửi chuỗi (`"4"` sẽ bị 400); thời gian ISO 8601 UTC dạng `2026-12-16T04:05:00Z` → hiển thị bằng `new Date(s).toLocaleString("vi-VN")`.
- Xử lý logic bằng `error_code`, **không** dựa vào nội dung `message` (message chỉ để hiển thị).

## 4. Bảng mã lỗi đầy đủ

| HTTP | error_code | Khi nào | Gợi ý xử lý ở giao diện |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Thiếu trường, sai kiểu, số ≤ 0, enum sai, giảm giá âm/vượt tạm tính, QL hủy ngoại lệ không nhập lý do, JSON hỏng | Hiện `message`, giữ form để sửa |
| 401 | `AUTH_INVALID_CREDENTIALS` | Sai tên đăng nhập/mật khẩu | Báo lỗi trên form login |
| 401 | `AUTH_UNAUTHORIZED` | Thiếu token, token hết hạn/đã logout/không tồn tại | Xóa phiên, về login |
| 403 | `AUTH_ACCOUNT_LOCKED` | Tài khoản bị khóa (khi login hoặc giữa phiên) | Xóa phiên, về login, báo bị khóa |
| 403 | `FORBIDDEN` | Sai vai trò cho endpoint | Không thực hiện, báo không đủ quyền |
| 403 | `QT03_APPROVAL_REQUIRED` | Phục vụ hủy món đang PREPARING/READY | Báo cần Quản lý duyệt |
| 404 | `NOT_FOUND` | ID bàn/đơn/món/dòng món/hóa đơn/tài khoản không tồn tại; đường dẫn sai | Tải lại danh sách |
| 409 | `QT01_TABLE_OCCUPIED` | Mở bàn không ở AVAILABLE | Tải lại sơ đồ bàn |
| 409 | `QT01_TABLE_NOT_CLEANING` | Xác nhận dọn bàn khi bàn không ở CLEANING | Tải lại sơ đồ bàn |
| 409 | `QT02_ORDER_LOCKED` | Gọi món khi đơn không OPEN / đã lập hóa đơn | Tải lại đơn, ẩn nút gọi món |
| 409 | `QT03_ITEM_LOCKED` | Sửa/hủy dòng không ở trạng thái cho phép (SERVED, CANCELLED, PV sửa món đã chế biến) hoặc đơn đã chốt | Tải lại đơn |
| 409 | `QT04_INVALID_TRANSITION` | Bếp nhảy/lùi trạng thái; phục vụ món chưa READY | Tải lại hàng đợi/đơn |
| 409 | `QT05_TRANSFER_INVALID` | Chuyển/gộp: nguồn trùng đích, nguồn không OCCUPIED+OPEN, đích sai trạng thái | Tải lại sơ đồ bàn |
| 409 | `QT06_INVOICE_BLOCKED` | Lập hóa đơn khi còn món PENDING/PREPARING/READY, đơn đã chốt, hoặc đã có hóa đơn | Hiện món còn tồn / mở hóa đơn sẵn có qua `invoice_id` |
| 409 | `QT08_PAYMENT_MISMATCH` | Số tiền thu ≠ `total_amount` (hoặc trạng thái đơn/bàn không cho phép thu) | Yêu cầu nhập đúng số tiền |
| 409 | `QT08_ALREADY_PAID` | Hóa đơn đã thanh toán | Tải lại hóa đơn/bàn |
| 409 | `QT10_MENU_UNAVAILABLE` | Một món trong lượt gọi tạm hết/không kinh doanh — **cả lượt bị từ chối** | Bỏ chọn món đó, tải lại thực đơn |
| 409 | `USERNAME_TAKEN` | Trùng tên đăng nhập | Báo trên form |
| 409 | `USER_SELF_LOCK` | QL tự khóa hoặc tự đổi vai trò của chính mình | Báo không cho phép |
| 409 | `DB_CONFLICT` | Ràng buộc CSDL chặn (lớp bảo vệ cuối, rất hiếm) | Tải lại, thử lại |
| 500 | `INTERNAL_ERROR` | Lỗi không lường trước (không trả stack trace) | Báo lỗi chung |

Quy tắc chung (theo hợp đồng mục 2): **401 → về login; 403 → không thao tác; 409 → tải lại dữ liệu liên quan.**

## 5. Danh sách endpoint (tóm tắt) và vai trò được phép

| # | Method & path | Vai trò | Body | `data` trả về |
|---|---|---|---|---|
| 1 | `POST /api/auth/login` | Công khai | `username, password` | `token, user, expires_at` |
| 2 | `POST /api/auth/logout` | Tất cả | – | `logged_out: true` |
| 3 | `GET /api/users` | M | – | `UserView[]` |
| 4 | `POST /api/users` | M | `username, password(≥6), full_name, role` | `UserView` (201) |
| 5 | `PATCH /api/users/{id}` | M | ≥1 trong `full_name, role, is_active` | `UserView` |
| 6 | `GET /api/tables?area=&status=` | W,C,M | – | `TableView[]` |
| 7 | `POST /api/tables/{id}/open` | W | `guest_count, note?` | `order_id, table_status` (201) |
| 8 | `POST /api/tables/transfer` | W,C | `from_table_id, to_table_id` | `order_id, new_table_id` |
| 9 | `POST /api/tables/merge` | W,C | `source_table_id, target_table_id` | `target_order_id` |
| 10 | `PATCH /api/tables/{id}/clean` | W | – | `table_status` |
| 11 | `GET /api/menu?category=&available=` | Tất cả | – | `MenuView[]` (chỉ món đang kinh doanh, kể cả tạm hết) |
| 12 | `PATCH /api/menu/{id}/availability` | K,M | `is_available` | `MenuView` |
| 13 | `GET /api/orders/{id}` | W,C,M | – | `OrderDetail` |
| 14 | `POST /api/orders/{id}/items` | W | `items: [{menu_item_id, quantity, note?}]` | `batch_no, created_items` (201) |
| 15 | `PATCH /api/order-items/{id}` | W | `quantity, note?` | `ItemView` |
| 16 | `POST /api/order-items/{id}/cancel` | W,M | `reason?` (bắt buộc khi QL hủy PREPARING/READY) | `ItemView` |
| 17 | `GET /api/kitchen/items?category=FOOD\|DRINK` | K | – | `QueueItem[]` (bỏ category = cả hai) |
| 18 | `PATCH /api/order-items/{id}/status` | K | `status: PREPARING\|READY` | `ItemView` |
| 19 | `PATCH /api/order-items/{id}/serve` | W | – | `ItemView` |
| 20 | `POST /api/orders/{id}/invoice` | C | `discount_amount?` (mặc định 0, có thể bỏ body) | `InvoiceDetail` (201) |
| 21 | `GET /api/invoices/{id}` | C,M | – | `InvoiceDetail` |
| 22 | `POST /api/invoices/{id}/pay` | C | `method: CASH\|TRANSFER, amount` | `InvoiceDetail + table_status` |

Ngoài hợp đồng (chỉ phục vụ vận hành): `GET /api/health` (công khai).

Backend **bỏ qua** mọi trường client tự gửi như `unit_price`, `approved_by`, `cashier_id`, `role` người gọi — giá luôn lấy tại CSDL, danh tính luôn lấy từ token.

## 6. Từ trạng thái bàn đến màn hình/hành động

`GET /api/tables` trả đủ `status`, `active_order_id`, `invoice_id` để quyết định nút nào hiển thị:

| `status` | Ý nghĩa | Hành động hợp lệ | API |
|---|---|---|---|
| `AVAILABLE` | Trống | PV mở bàn | `POST /tables/{id}/open` |
| `OCCUPIED` | Đang phục vụ, đơn OPEN | Xem đơn, gọi món, sửa/hủy, phục vụ; chuyển/gộp; thu ngân lập hóa đơn | `GET /orders/{active_order_id}`, … |
| `WAITING_PAYMENT` | Đã lập hóa đơn (đơn CHECKOUT) | Thu ngân mở hóa đơn và thu tiền — **không gọi lập hóa đơn lần nữa** | `GET /invoices/{invoice_id}`, `POST /invoices/{invoice_id}/pay` |
| `CLEANING` | Đã thanh toán | PV xác nhận dọn xong | `PATCH /tables/{id}/clean` |

Dòng món (`ItemView.status`): `PENDING` (PV sửa/hủy được) → `PREPARING` → `READY` (PV bấm "Đã phục vụ") → `SERVED`; `CANCELLED` là trạng thái cuối. Món `READY` **không** còn trong hàng đợi bếp; PV xem món READY qua `OrderDetail.items`.

Điều kiện bật nút "Lập hóa đơn": mọi `items[].status` là `SERVED` hoặc `CANCELLED`. Tổng tiền hiển thị lấy từ `subtotal_served` / `InvoiceDetail.total_amount`; frontend **không tự tính tiền gửi lên**.

## 7. Đồng bộ giữa các vai trò (polling)

Theo thiết kế: gọi lại mỗi **2 giây** khi màn hình đang mở —
`GET /api/tables` (sơ đồ bàn), `GET /api/orders/{id}` (chi tiết đơn), `GET /api/kitchen/items?category=…` (bếp/quầy). Dừng polling khi rời màn hình. Mục tiêu đồng bộ ≤ 3 giây (NFR-02) do B3 đo thực tế.

## 8. Mẫu code gọi API (JavaScript thuần)

```js
const API_BASE = window.API_BASE || "";           // "" = cùng origin; hoặc "http://192.168.1.10:8000"

async function api(method, path, body) {
  const token = sessionStorage.getItem("token");
  const res = await fetch(API_BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok) return json.data;

  const err = { status: res.status, code: json.error_code, message: json.message || "Lỗi kết nối" };
  if (res.status === 401 || err.code === "AUTH_ACCOUNT_LOCKED") {
    sessionStorage.clear();
    location.href = "login.html";
  }
  throw err;
}

// Đăng nhập
const { token, user } = await api("POST", "/api/auth/login", { username, password });
sessionStorage.setItem("token", token);
sessionStorage.setItem("user", JSON.stringify(user));

// Mở bàn → gọi món
const { order_id } = await api("POST", `/api/tables/${tableId}/open`, { guest_count: 4 });
await api("POST", `/api/orders/${order_id}/items`, {
  items: [{ menu_item_id: 1, quantity: 3, note: "Ít đá" }, { menu_item_id: 8, quantity: 1 }],
});

// Xử lý 409 theo error_code
try {
  await api("POST", `/api/orders/${orderId}/invoice`, { discount_amount: 0 });
} catch (e) {
  if (e.code === "QT06_INVOICE_BLOCKED") alert("Còn món chưa phục vụ xong: " + e.message);
  else alert(e.message);
}
```

## 9. Kiểm tra kết nối nhanh

1. Chạy backend (`README.md` mục 2), mở `http://localhost:8000/docs` → *Authorize* bằng token lấy từ `/api/auth/login`.
2. Chạy toàn bộ luồng cốt lõi tự động trên máy chủ đang chạy:
   `python -m scripts.smoke_e2e http://<IP>:8000` (in `[OK]` từng bước).
3. Đưa dữ liệu về ban đầu trước buổi demo: `python -m scripts.reset_db` (dừng máy chủ trước).

## 10. Gợi ý cho B3 (kiểm thử tích hợp và truy vết)

- Bảng đối chiếu UC → endpoint → hàm Service → bảng → ca test: `DoiChieu_ThietKe_MaNguon.md`.
- Kết quả test backend: `KetQua_KiemThu/KetQua_PyTest.md` (52/52), log gốc `log_pytest.txt`, `junit_pytest.xml`.
- Minh chứng NFR-05 (rollback, cạnh tranh ghi, audit): test `test_tc04_hai_yeu_cau_dong_thoi`, `test_tc12_thu_dong_thoi_chi_mot_lan`, `test_tc12_rollback_khi_loi_giua_giao_dich`, `test_tc05_gop_ban_sai_trang_thai_va_rollback`. Có thể xem bảng `audit_events` bằng DB Browser for SQLite.
- NFR-01/02: `scripts/load_check.py` là công cụ đo sơ bộ phía backend; số liệu trong `KetQua_KiemThu/` đo trên máy B1, cần đo lại trên máy demo với thiết bị thật.

Khi cần đổi hợp đồng (đường dẫn, trường, mã lỗi): báo B1 + A2, cập nhật đồng thời `API_Contract.md`, mã nguồn, test và tài liệu này.
