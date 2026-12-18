# Đề xuất sau nghiệm thu

Chưa thực hiện các hạng mục dưới đây. Ước lượng theo ngày công một người, gồm kiểm thử cơ bản, phụ thuộc quyết định nghiệp vụ của nhóm.

| Đề xuất giai đoạn 2 | Tác động API | Tác động SQLite và UML | Ước lượng |
|---|---|---|---|
| Chốt FR-08 cho mô hình quản lý hủy trực tiếp | Không đổi | Sửa câu chữ FR-08, đặc tả UC-08 và sequence để ghi rõ liên hệ ngoài hệ thống | 0,5–1 ngày |
| Nếu cần phiếu xin hủy có duyệt hoặc từ chối | Thiết kế thao tác tạo, liệt kê, quyết định và lỗi khi món đổi trạng thái | Bảng yêu cầu có người gửi, người duyệt, lý do và thời gian. Bổ sung lớp, trạng thái yêu cầu, sequence và phân quyền. Không trộn với trạng thái món | 3–5 ngày |
| Gom truy vấn món chờ phục vụ và món hủy ngoại lệ | GET tổng hợp theo trạng thái và quyền, trả kèm bàn và đơn | JOIN trên bảng hiện có, đo kế hoạch truy vấn trước khi thêm index. Cập nhật repository và sequence polling | 1–2 ngày |
| Chống gửi trùng giữa thiết bị hoặc sau timeout | Khóa idempotency cho thao tác ghi, quy định phạm vi, thời hạn và phản hồi lặp | Lưu khóa và kết quả trong cùng transaction, bổ sung nhánh retry và xung đột vào sequence | 3–5 ngày |
| Phát hiện chỉnh sửa đồng thời | Phiên bản đơn hoặc điều kiện cập nhật, mô tả xung đột | Cân nhắc cột version và migration. Đặc tả tình huống gộp, chuyển, sửa món đồng thời | 2–3 ngày |
| Cấp quản lý đầu tiên, quản lý phiên và kiểm thử triển khai | Ưu tiên công cụ quản trị riêng, xác định nhu cầu chia sẻ phiên | Xem lại SessionStore, sao lưu, khôi phục, UML triển khai. Chạy build sạch theo lockfile và đo tải kéo dài | 2–4 ngày |

## Giai đoạn 3 · HTTPS

Sau khi nhóm duyệt môi trường và tên miền, thử trên staging riêng. Dùng reverse proxy kết thúc TLS, phục vụ dist-production và chuyển /api cùng origin vào FastAPI chỉ nghe nội bộ. Cấu hình gia hạn chứng chỉ, giới hạn origin, loại bỏ thông tin xác thực khỏi log, kiểm tra quyền tệp SQLite, khôi phục bản sao lưu và có cách quay lui. Kiểm thử đa thiết bị trên Wi-Fi thật, mất mạng, hết phiên, tải cao và in nhiệt. Vẽ lại deployment diagram gồm thiết bị, proxy, backend và nơi lưu DB. Dự kiến 2–4 ngày sau khi có hạ tầng. Chưa triển khai VPS hoặc thay đổi hợp đồng.
