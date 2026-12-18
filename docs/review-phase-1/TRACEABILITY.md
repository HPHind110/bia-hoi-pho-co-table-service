# Truy vết MVP · Bia Hơi Phố Cổ

Theo FullA hiệu chỉnh và bảng ánh xạ cuối [API Contract](../phan-tich-thiet-ke/API_Contract.md). UC-01 và UC-02 cùng thực hiện FR-01. FR-06 là dọn bàn. FR-09 là chức năng chuyển phiếu khi gọi món.

## Từ yêu cầu tới triển khai và kiểm thử

Tên lớp giao diện bên dưới là tệp .jsx trong [frontend/src/pages](../../frontend/src/pages/), trừ AuthContext và AppShell. Tên dịch vụ là tệp .py trong [backend/app/services](../../backend/app/services/). Cả 22 thao tác đi qua [apiClient.js](../../frontend/src/services/apiClient.js) và [routes.py](../../backend/app/api/routes.py). Mã IT là tiền tố hàm test_itNN trong [test_b3_integration.py](../../tests_b3/test_b3_integration.py).

| UC | FR | Nghiệp vụ | QT | Giao diện | Dịch vụ | Kiểm thử |
|---|---|---|---|---|---|---|
| UC-01 | FR-01 | Đăng nhập | QT-09 | LoginPage | auth_service | TC01, IT01, S4 |
| UC-02 | FR-01 | Đăng xuất | QT-09 | components/AppShell, context/AuthContext | auth_service | TC01, IT01, S4 |
| UC-03 | FR-02 | Tạo, đổi quyền, khóa người dùng | QT-09 | AccountsPage | user_service | TC02, IT02, S4 |
| UC-04 | FR-03 | Xem và lọc bàn | QT-01 | FloorMapPage | table_service | TC03, IT03, layout floor |
| UC-05 | FR-04 | Mở bàn | QT-01, QT-02 | FloorMapPage | table_service | TC04, IT04, S1 |
| UC-06 | FR-05 | Chuyển, gộp và đánh lại lượt | QT-05 | FloorMapPage | table_service | TC05, IT05, S2 |
| UC-07 | FR-07, FR-09 | Thêm lượt, chốt giá, chuyển phiếu | QT-02, QT-04, QT-07, QT-10 | TableOrderPage, KitchenBarPage | order_service | TC06, IT06, IT08, S1 |
| UC-08 | FR-08 | Sửa và hủy trực tiếp | QT-03 | TableOrderPage, CancelApprovalsPage | order_service | TC07, IT07, S1, test_phase1 |
| UC-09 | FR-10, FR-09 | Nhận phiếu, bắt đầu và hoàn tất | QT-04 | KitchenBarPage | order_service | TC08, IT08, S1 |
| UC-10 | FR-11 | Xác nhận đã phục vụ | QT-04, QT-06 | ReadyItemsPage, TableOrderPage | order_service | TC09, IT09, S1 |
| UC-11 | FR-12 | Tạm hết và mở bán lại | QT-10 | MenuAvailabilityPage | menu_service, order_service | TC10, IT10, S3 |
| UC-12 | FR-13 | Tạm tính, lập và xem hóa đơn | QT-06, QT-07 | BillingPage, components/InvoicePrintModal | billing_service | TC11, IT11, S1 |
| UC-13 | FR-14 | Xác nhận thu, in | QT-08 | BillingPage, components/InvoicePrintModal | billing_service | TC12, IT12, S1, E2E |
| UC-14 | FR-06 | Dọn bàn | QT-01, QT-08 | FloorMapPage | table_service | TC13, IT13, S1 |

## Quy tắc được kiểm tra

| QT | Điểm kiểm soát | Ca đối chứng |
|---|---|---|
| QT-01 | table_service.py và billing_service.py đổi trạng thái bàn đúng vòng đời | IT04, IT11–13 |
| QT-02 | Chỉ một đơn đang hoạt động mỗi bàn, chỉ thêm khi đơn mở. Chỉ mục ux_order_active_table trong backend/app/db/schema.sql | IT04, IT06, IT14 |
| QT-03 | order_service.py kiểm tra vai trò, trạng thái, lý do và ghi ITEM_CANCEL | TC07, IT07, S1 |
| QT-04 | order_service.py lọc nhóm và kiểm tra thứ tự chế biến | IT08, IT09 |
| QT-05 | table_service.py kiểm tra bàn nguồn, đích, số khách, đơn MERGED và audit | IT05, S2 |
| QT-06 | billing_service.py chặn khi còn dòng chưa phục vụ hoặc hủy | IT11, S1 |
| QT-07 | order_service.py lưu unit_price từng dòng, billing_service.py dùng giá đã lưu | TC06, IT06, IT11 |
| QT-08 | billing_service.py thu đúng tổng, payments.invoice_id duy nhất, table_service.py chỉ dọn sau thu | TC12, IT12–14 |
| QT-09 | core/deps.py và core/session_store.py xác thực token, trạng thái tài khoản và vai trò | IT01–02, S4 |
| QT-10 | menu_service.py đổi tình trạng, order_service.py kiểm tra lại lượt mới | IT06, IT10, S3 |

## Yêu cầu phi chức năng

| Mã | Cơ chế và nguồn | Kiểm chứng |
|---|---|---|
| NFR-01 | FastAPI, SQLite, backend/app/core/unit_of_work.py | tests_b3/benchmark_nfr.py, tải đọc và hỗn hợp 30 client |
| NFR-02 | frontend/src/context/Operations.jsx, apiClient.js | benchmark_nfr.py, browser_e2e_evidence.mjs, phase1.mjs |
| NFR-03 | backend/app/core/security.py, deps.py, session_store.py, frontend/src/components/ProtectedRoute.jsx | TC01–02, IT01–02, test_phase1.py, production.txt. Phạm vi xác thực, phân quyền và cấu hình |
| NFR-04 | frontend/src/styles/global.css, context/ToastContext.jsx và các trang trên | browser_e2e_evidence.mjs, phase1.mjs, hóa đơn PDF. Chưa đo với nhân viên nhà hàng thật |
| NFR-05 | core/unit_of_work.py, db/schema.sql, repositories/audit_repository.py | TC05, TC12 rollback, IT04, IT12, IT14, S1–S2 |
| NFR-06 | README.md, frontend/vite.config.js, scripts/seed.py, tests_b3/run_phase1.py | Đọc cấu trúc, khởi động PowerShell, chạy lại các bộ kiểm thử. Build Vite tiêu chuẩn còn cần xác minh |

## Chỉ mục tệp test

- TC01–03 nằm trong [test_tc01_tc03_auth_users_tables.py](../../backend/tests/test_tc01_tc03_auth_users_tables.py).
- TC04–05 nằm trong [test_tc04_tc05_open_transfer_merge.py](../../backend/tests/test_tc04_tc05_open_transfer_merge.py).
- TC06–10 nằm trong [test_tc06_tc10_order_kitchen.py](../../backend/tests/test_tc06_tc10_order_kitchen.py).
- TC11–13 nằm trong [test_tc11_tc13_billing_clean.py](../../backend/tests/test_tc11_tc13_billing_clean.py).
- Bổ sung [test_phase1.py](../../backend/tests/test_phase1.py), [S1–S4](../../tests_b3/phase1.py), [S5](../../tests_b3/phase1.mjs), [S6](../../tests_b3/benchmark_nfr.py).
- B2 chạy [mvpFlows.test.js](../../frontend/tests/mvpFlows.test.js) trên hai adapter. E2E dùng [browser_e2e_evidence.mjs](../../tests_b3/browser_e2e_evidence.mjs). B1 có thêm [luồng xuyên suốt](../../backend/tests/test_luong_xuyen_suot.py).

UC-15 đến UC-20 nằm ngoài đợt nghiệm thu. FR-08 cần nhóm thống nhất câu chữ như [REVIEW.md](REVIEW.md).
