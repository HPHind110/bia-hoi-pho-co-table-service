# API Contract — Hệ thống quản lý phục vụ bàn

**Bản bàn giao thiết kế — 16/12/2026**

Nguồn chuẩn: `PhanTich_ThietKe_HieuChinh.docx`, mục 2.5, 5.4–5.8. Phạm vi UC-01–UC-14 (22 endpoint). UC-15–UC-20 là mở rộng, không nằm trong hợp đồng này. Tài liệu mô tả API dự kiến, chưa xác nhận bằng mã nguồn Backend/Frontend.

## 1. Quy ước giao tiếp

- HTTP/JSON; đường dẫn bắt đầu `/api`; JSON dùng `snake_case`. Client dùng URL máy chủ do nhóm cấu hình, không hard-code địa chỉ triển khai.
- `Content-Type: application/json` khi gửi body; mọi endpoint ngoài login yêu cầu `Authorization: Bearer <token>`.
- Token ngẫu nhiên lưu phía máy chủ, hết hạn sau 8 giờ; logout hủy token; restart làm mất phiên. Backend kiểm tra lại `is_active` và `role` mỗi request; không nhận danh tính/quyền từ body.
- ID là số nguyên; số khách, số lượng và batch_no nguyên dương; tiền là số nguyên VND không âm. Thời gian UTC; frontend hiển thị theo giờ địa phương. Trường `?` trong bảng là tùy chọn. `null` dùng cho dữ liệu tùy chọn không có giá trị.
- W = WAITER, K = KITCHEN, C = CASHIER, M = MANAGER. `Tất cả` là bốn vai trò đã xác thực. `Công khai` chỉ dùng login.
- Thành công sử dụng envelope `data` và `message`; danh sách trả mảng, không có kết quả trả mảng rỗng. Lỗi dùng `error_code` và `message`. Không trả `password_hash`, stack trace hay token trong log.

Ví dụ cấu trúc phản hồi (minh họa, không phải log thực thi):

```json
{"data": {"order_id": 15, "table_status": "OCCUPIED"}, "message": "Mở bàn thành công"}
```

```json
{"error_code": "QT01_TABLE_OCCUPIED", "message": "Bàn không còn trống"}
```

## 2. Mã HTTP và xử lý lỗi

| Mã | Ý nghĩa / dạng trả về |
| --- | --- |
| 200 / 201 | Thành công: {"data": <object hoặc array>, "message": "..."}. 201 khi tạo tài nguyên; 200 khi đọc/cập nhật. |
| 400 | Dữ liệu không hợp lệ: thiếu trường, số lượng không nguyên dương, giá trị ngoài miền cho phép, giảm giá âm. |
| 401 | Sai thông tin xác thực, token thiếu/hết hạn/đã hủy. |
| 403 | Tài khoản khóa hoặc không đúng quyền. |
| 404 | Không tìm thấy tài nguyên theo ID. |
| 409 | Xung đột trạng thái hoặc ràng buộc: trùng tài khoản, bàn đã mở, đã chốt, món hết, thu trùng. |

| Mã lỗi nghiệp vụ đã nêu trong thiết kế | Điều kiện | HTTP đề xuất theo bảng mã |
| --- | --- | --- |
| `QT01_TABLE_OCCUPIED` | Bàn đã được mở | 409 |
| `QT03_ITEM_LOCKED` | Không được sửa/hủy theo trạng thái | 409 |
| `QT06_INVOICE_BLOCKED` | Còn món chưa kết thúc hoặc đơn đã chốt | 409 |
| `QT08_PAYMENT_MISMATCH` | Số tiền thu khác tổng hóa đơn | 409 |
| `QT10_MENU_UNAVAILABLE` | Món tạm hết hoặc không kinh doanh | 409 |

Tất cả endpoint bảo vệ có thể trả 401/403; 404 khi tài nguyên theo ID không tồn tại. 400 khi dữ liệu sai, 409 khi xung đột nghiệp vụ. Nếu dùng FastAPI, chuẩn hóa lỗi validation mặc định 422 về 400 theo hợp đồng. Các mã lỗi chi tiết khác chưa được định danh trong thiết kế: Backend và Frontend cần thống nhất, không dựa vào nội dung thông báo để xử lý logic. 401 chuyển về login và xóa phiên phía client; 403 không thực hiện thao tác; 409 tải lại trạng thái liên quan. Logout với phiên hết hạn vẫn trở về login.

## 3. Phân quyền

| Chức năng | WAITER | KITCHEN | CASHIER | MANAGER |
| --- | --- | --- | --- | --- |
| Login/logout | Có | Có | Có | Có |
| Quản lý tài khoản | – | – | – | Có |
| Xem bàn / đơn | Có | – | Có | Có |
| Mở / dọn bàn | Có | – | – | – |
| Chuyển / gộp bàn | Có | – | Có | – |
| Xem thực đơn | Có | Có | Có | Có |
| Gọi / sửa số lượng | Có | – | – | – |
| Hủy món | PENDING | – | – | PENDING, PREPARING, READY |
| Hàng đợi / chế biến | – | Có | – | – |
| Xác nhận phục vụ | Có | – | – | – |
| Báo hết / mở bán | – | Có | – | Có |
| Lập / thanh toán / xem hóa đơn | – | – | Có | Xem |

## 4. Danh mục endpoint

Các trường Response dưới đây nằm trong `data` của envelope thành công. Các lỗi ghi trong từng dòng là lỗi nghiệp vụ chính, không thay thế các lỗi chung ở mục 2.

### 4.1. Xác thực, tài khoản và bàn

| UC / quyền | Method & path | Request | Response / lỗi |
| --- | --- | --- | --- |
| UC-01; Công khai | POST /api/auth/login | username, password | 200: token, user (UserView), expires_at; Lỗi: 401/403 |
| UC-02; Tất cả | POST /api/auth/logout | Không body | 200: logged_out=true; Lỗi: 401 (FE xóa token) |
| UC-03; M | GET /api/users | Không body | 200: UserView[]; Lỗi: 403 |
| UC-03; M | POST /api/users | username, password, full_name, role | 201: UserView; Lỗi: 400/409 |
| UC-03; M | PATCH /api/users/{id} | full_name?, role?, is_active? | 200: UserView; Lỗi: 400/404 |
| UC-04; W,C,M | GET /api/tables | ?area=&status= | 200: TableView[]; Lỗi: 400 |
| UC-05; W | POST /api/tables/{id}/open | guest_count, note? | 201: order_id, table_status; Lỗi: 400/409 |
| UC-06; W,C | POST /api/tables/transfer | from_table_id, to_table_id | 200: order_id, new_table_id; Lỗi: 404/409 |

### 4.2. Bàn, thực đơn và đơn hàng

| UC / quyền | Method & path | Request | Response / lỗi |
| --- | --- | --- | --- |
| UC-06; W,C | POST /api/tables/merge | source_table_id, target_table_id | 200: target_order_id; Lỗi: 404/409 |
| UC-14; W | PATCH /api/tables/{id}/clean | Không body | 200: table_status; Lỗi: 409 |
| UC-07/11; Tất cả | GET /api/menu | ?category=&available= | 200: MenuView[]; Lỗi: 400 |
| UC-11; K,M | PATCH /api/menu/{id}/availability | is_available | 200: MenuView; Lỗi: 404 |
| UC-07/08/10/12; W,C,M | GET /api/orders/{id} | Không body | 200: OrderDetail; Lỗi: 404 |
| UC-07; W | POST /api/orders/{id}/items | items: [{menu_item_id, quantity, note?}] | 201: batch_no, created_items: ItemView[]; Lỗi: 400/409 |
| UC-08; W | PATCH /api/order-items/{id} | quantity, note? | 200: ItemView; Lỗi: 400/409 |

### 4.3. Điều chỉnh, chế biến và thanh toán

| UC / quyền | Method & path | Request | Response / lỗi |
| --- | --- | --- | --- |
| UC-08; W,M | POST /api/order-items/{id}/cancel | reason? (bắt buộc nếu QL hủy ngoại lệ) | 200: ItemView; Lỗi: 403/409 |
| UC-09; K | GET /api/kitchen/items | ?category=FOOD\|DRINK | 200: QueueItem[]; Lỗi: 400 |
| UC-09; K | PATCH /api/order-items/{id}/status | status: PREPARING\|READY | 200: ItemView; Lỗi: 409 |
| UC-10; W | PATCH /api/order-items/{id}/serve | Không body | 200: ItemView; Lỗi: 409 |
| UC-12; C | POST /api/orders/{id}/invoice | discount_amount (mặc định 0) | 201: InvoiceDetail; Lỗi: 400/409 |
| UC-12/13; C,M | GET /api/invoices/{id} | Không body | 200: InvoiceDetail; Lỗi: 404 |
| UC-13; C | POST /api/invoices/{id}/pay | method: CASH\|TRANSFER, amount | 200: InvoiceDetail + table_status; Lỗi: 400/409 |

## 5. DTO phản hồi

Các trường tối thiểu theo mục 5.7.3. Giữ nguyên tên trường giữa Backend và Frontend.

| DTO | Trường trả về tối thiểu |
| --- | --- |
| UserView | id, username, full_name, role, is_active |
| TableView | id, code, area_name, capacity, status, active_order_id (null nếu không có), opened_at (null nếu không có), invoice_id (null nếu chưa lập) |
| MenuView | id, name, category, price, is_available, is_active |
| ItemView | id, order_id, menu_item_id, name, category, batch_no, quantity, unit_price, note, status, created_at, served_at, cancel_reason, approved_by |
| OrderDetail | id, table_id, guest_count, note, status, opened_at, items: ItemView[], subtotal_served, invoice_id (null nếu chưa lập) |
| QueueItem | ItemView + table_code; lọc PENDING/PREPARING theo category, created_at tăng dần |
| InvoiceDetail | id, invoice_code, order_id, table_id, cashier_id, subtotal, discount_amount, total_amount, status, created_at, items: ItemView[] chỉ SERVED, payment (null hoặc {method, amount, confirmed_by, paid_at}) |

- `GET /api/menu`: trả các món đang kinh doanh, kể cả tạm hết; chỉ cho phép gọi món active và available.
- `GET /api/tables`: trả `active_order_id`, `opened_at` và `invoice_id` để mở đúng màn hình chi tiết hoặc thanh toán.
- `QueueItem`: chỉ PENDING/PREPARING, theo category và `created_at` tăng dần. Để hiển thị món READY, nhân viên phục vụ tra cứu `OrderDetail.items`.
- `InvoiceDetail.items`: chỉ các dòng SERVED. `payment` là null khi chưa thu, hoặc đối tượng khoản thu; dùng để hiển thị/in hóa đơn.
- `unit_price` lấy từ dữ liệu đã lưu ở dòng món, không lấy lại giá thực đơn để tính tiền.

## 6. Trạng thái và điều kiện nghiệp vụ

| Đối tượng | Giá trị hợp lệ |
| --- | --- |
| Table | AVAILABLE, OCCUPIED, WAITING_PAYMENT, CLEANING |
| Order | OPEN, CHECKOUT, PAID, MERGED |
| OrderItem | PENDING, PREPARING, READY, SERVED, CANCELLED |
| Invoice | UNPAID, PAID |
| category | FOOD, DRINK |
| method | CASH, TRANSFER |

| Thao tác | Thuật toán thiết kế / điều kiện bắt buộc |
| --- | --- |
| openTable | Kiểm tra actor WAITER, số khách, bàn AVAILABLE; tạo Order OPEN; cập nhật bàn OCCUPIED; ghi audit. Chỉ mục UNIQUE là lớp bảo vệ bổ sung nếu hai yêu cầu đồng thời. |
| addItems | Kiểm tra Order OPEN, Table OCCUPIED, không Invoice; danh sách không rỗng, mọi món active/available, quantity nguyên dương. Lấy giá tại CSDL; batch_no = MAX + 1 trong đơn; ghi cả batch nguyên tử. |
| updateItemQty / cancelItem | Kiểm tra trạng thái đơn và dòng; chỉ WAITER sửa PENDING, MANAGER hoặc WAITER hủy PENDING; MANAGER hủy PREPARING/READY với lý do. Ghi giá trị cũ/mới, không đổi unit_price. |
| transfer / merge | Khóa ghi, xác nhận nguồn khác đích; kiểm tra hai bàn và đơn. Chuyển: cập nhật table_id. Gộp: chuyển dòng sang đơn đích, đánh lại batch_no theo thứ tự nhóm cũ từ MAX+1, cộng khách, đóng MERGED và lưu đích. Audit giữ id dòng, bàn/đơn cũ/mới. Giải phóng nguồn. |
| createInvoice | Xác nhận đơn OPEN và bàn OCCUPIED; không món PENDING/PREPARING/READY; tính SUM(quantity×unit_price) chỉ SERVED; giảm giá nguyên 0..subtotal; tạo UNPAID, đổi Order CHECKOUT và Table WAITING_PAYMENT. |
| confirmPayment | Xác nhận Invoice UNPAID, Order CHECKOUT, Table WAITING_PAYMENT; amount = total_amount; method hợp lệ; insert Payment, đóng invoice/order, ghi closed_at, bàn CLEANING, audit. UNIQUE chống thu trùng. |

Các thao tác trên sử dụng một giao dịch ghi SQLite (`BEGIN IMMEDIATE`), đọc lại điều kiện, ghi audit cùng giao dịch, `COMMIT` hoặc `ROLLBACK`. Không để giao dịch mở trong lúc chờ người dùng. Chuyển trạng thái chế biến và phục vụ theo mục 5.5; không sửa/hủy dòng SERVED/CANCELLED. Chỉ WAITER xác nhận dọn bàn CLEANING → AVAILABLE. Mỗi bàn tối đa một order OPEN/CHECKOUT; không gọi thêm sau lập hóa đơn. Thanh toán một lần, kể cả tổng bằng 0.

## 7. Minh họa request/response để kết nối

Các ID, timestamp và dữ liệu dưới đây chỉ minh họa kiểu dữ liệu, không phải dữ liệu thực thi. Mọi request trừ login cần Bearer token.

### Đăng nhập

`POST /api/auth/login`

Request:

```json
{
  "username": "waiter_demo",
  "password": "<password>"
}
```

Response `200`:

```json
{
  "data": {
    "token": "<opaque-token>",
    "user": {
      "id": 1,
      "username": "waiter_demo",
      "full_name": "Nhân viên mẫu",
      "role": "WAITER",
      "is_active": true
    },
    "expires_at": "2026-12-16T12:00:00Z"
  },
  "message": "Thành công"
}
```

### Mở bàn

`POST /api/tables/1/open`

Request:

```json
{
  "guest_count": 4,
  "note": "Khách nhóm"
}
```

Response `201`:

```json
{
  "data": {
    "order_id": 15,
    "table_status": "OCCUPIED"
  },
  "message": "Thành công"
}
```

### Gọi món

`POST /api/orders/15/items`

Request:

```json
{
  "items": [
    {
      "menu_item_id": 2,
      "quantity": 3,
      "note": "Không đá"
    }
  ]
}
```

Response `201`:

```json
{
  "data": {
    "batch_no": 1,
    "created_items": [
      {
        "id": 21,
        "order_id": 15,
        "menu_item_id": 2,
        "name": "Bia",
        "category": "DRINK",
        "batch_no": 1,
        "quantity": 3,
        "unit_price": 30000,
        "note": "Không đá",
        "status": "PENDING",
        "created_at": "2026-12-16T04:05:00Z",
        "served_at": null,
        "cancel_reason": null,
        "approved_by": null
      }
    ]
  },
  "message": "Thành công"
}
```

### Chế biến

`PATCH /api/order-items/21/status`

Request:

```json
{
  "status": "PREPARING"
}
```

Response `200`: theo DTO và các trường nêu ở mục 4.

### Xác nhận phục vụ

`PATCH /api/order-items/21/serve`

Không body.

Response `200`: theo DTO và các trường nêu ở mục 4.

### Lập hóa đơn

`POST /api/orders/15/invoice`

Request:

```json
{
  "discount_amount": 0
}
```

Response `201`: theo DTO và các trường nêu ở mục 4.

### Thanh toán

`POST /api/invoices/7/pay`

Request:

```json
{
  "method": "CASH",
  "amount": 90000
}
```

Response `200`: theo DTO và các trường nêu ở mục 4.

### Dọn bàn

`PATCH /api/tables/1/clean`

Không body.

Response `200`:

```json
{
  "data": {
    "table_status": "AVAILABLE"
  },
  "message": "Thành công"
}
```

## 8. Truy vết và nghiệm thu

| UC | FR / QT | Thiết kế / vị trí dự kiến | Kiểm thử dự kiến |
| --- | --- | --- | --- |
| UC-01/02 | FR-01, QT-09 | AuthService.login/logout; users, SessionStore | TC01: đúng/sai/khóa, logout token cũ bị từ chối |
| UC-03 | FR-02, QT-09 | UserService; users | TC02: tạo/sửa/khóa, trùng tên, sai quyền |
| UC-04 | FR-03, QT-01 | TableService.listTables; tables/orders | TC03: lọc khu vực, trạng thái, không sai quyền |
| UC-05 | FR-04, QT-01/02 | TableService.openTable; tables/orders | TC04: mở bàn trống; hai yêu cầu đồng thời; số khách sai |
| UC-06 | FR-05, QT-05 | TableService.transferTable/mergeTables; orders/items/audit | TC05: chuyển/gộp đúng; cùng bàn/sai trạng thái; rollback |
| UC-07 | FR-07/09, QT-02/04/07/10 | OrderService.addItems; menu/items | TC06: hai batch, giá cố định, món hết, số lượng sai, đơn CHECKOUT |
| UC-08 | FR-08, QT-03 | OrderService.updateItemQty/cancelItem; order_items/audit | TC07: PENDING sửa/hủy; QL duyệt; SERVED/đã chốt bị chặn |
| UC-09 | FR-10, QT-04 | OrderService.listKitchenQueue/updateItemStatus | TC08: FOOD/DRINK đúng, cấm nhảy trạng thái |
| UC-10 | FR-11, QT-06 | OrderService.markServed; order_items | TC09: READY → SERVED, lưu thời gian, chưa READY bị chặn |
| UC-11 | FR-12, QT-10 | MenuService.setAvailability; menu_items | TC10: hết món không gọi được, không làm mất món đã gọi |
| UC-12 | FR-13, QT-06/07 | BillingService.createInvoice; orders/invoices/tables | TC11: tổng đúng, còn món/giảm sai bị chặn, không hóa đơn trùng |
| UC-13 | FR-14, QT-08 | BillingService.confirmPayment; payments/invoices/orders/tables | TC12: thu đủ, sai tiền/thu lặp, rollback |
| UC-14 | FR-06, QT-01/08 | TableService.markCleaned; tables | TC13: CLEANING → AVAILABLE; từ chối dọn khi chưa thu |

## 9. Các chi tiết tích hợp cần thống nhất

Các điểm sau là **quy ước triển khai đề xuất**, vì bản thiết kế chưa chốt định dạng wire chính xác; không phải thay đổi nghiệp vụ:

- JSON dùng boolean `true/false` cho `is_active`, `is_available`, chuyển đổi sang 0/1 tại SQLite; query `available=true|false`. `area` dùng đúng `area_name`. Timestamp trả ISO 8601 UTC. ID và tiền không gửi dưới dạng chuỗi.
- PATCH tài khoản yêu cầu ít nhất một trường; PATCH dòng món yêu cầu quantity dương, note tùy chọn. Không nhận `unit_price`, `approved_by`, `cashier_id` hoặc các trạng thái bàn/đơn tùy ý từ client.
- Response thanh toán: `data` là các trường của `InvoiceDetail` cộng `table_status`; không tạo một lớp envelope thứ hai. Khi hóa đơn đã tồn tại, sử dụng `invoice_id` từ danh sách bàn hoặc chi tiết đơn để đọc lại, không gọi tạo hóa đơn lần nữa.
- Duyệt hủy ngoại lệ do MANAGER trực tiếp gọi endpoint cancel, ghi `approved_by` từ phiên và lý do không rỗng. Không có endpoint xin duyệt riêng trong danh mục 22 API.
- `GET /api/tables` và `GET /api/orders/{id}` dùng polling khoảng 2 giây cho trạng thái phục vụ; hàng đợi dùng endpoint kitchen. Mục tiêu đồng bộ ≤3 giây cần đo thực tế. Không tự tuyên bố đạt NFR.
- Khởi tạo tài khoản quản lý, bàn và thực đơn mẫu do Backend cung cấp; `schema.sql` chỉ tạo cấu trúc, không có mật khẩu mặc định.
- Không có mã nguồn B1/B2 để xác nhận đường dẫn, DTO, mã lỗi hay công nghệ đã triển khai. Nếu cần sửa hợp đồng, cập nhật đồng thời tài liệu thiết kế và test; không tự ý thêm chức năng mở rộng.
