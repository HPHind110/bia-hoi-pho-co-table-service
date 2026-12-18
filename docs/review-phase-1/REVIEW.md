# Rà soát kỹ thuật giai đoạn 1 · 18/12/2026

## Kết luận

Có thể diễn tập MVP trên một máy với nhiều tab. Repo nguồn ở D:\bia-hoi-pho-co-table-service sạch tại main, 06019aa0d421581aee5d572a4e4ec998d5985a7e. Phiên làm việc bị từ chối tạo ref ở ổ D, nên nhánh feature/demo-refinement nằm trong bản sao Git C:\workspace\bia-hoi-pho-co-table-service cùng commit và origin. Không có AGENTS.md trong repo. Chưa commit, push, merge hoặc triển khai.

Đối chiếu FullA(1).docx, GiaiThich_A1_A2(1).docx, API_Contract(2).md và schema(2).sql. Nội dung hai tệp cuối khớp bản repo khi bỏ khoảng trắng. Hai schema SQL trong repo cùng SHA-256. Không có A1(3).docx trong bộ tài liệu đã nhận. FullA là căn cứ chính. Giữ nguyên tên trạng thái, 8 bảng, 22 thao tác API và các giao dịch. Health check nằm ngoài 22 thao tác.

## Phát hiện và xử lý

| Ưu tiên | Nguyên nhân và tác động | Xử lý và minh chứng |
|---|---|---|
| P0 · Thu sai bàn | BillingPage nạp đơn rồi hóa đơn độc lập, không kiểm tra phản hồi cũ. Số thực thu cũ có thể còn khi đổi bàn. | Chọn theo URL, ghép đúng bàn, đơn, hóa đơn rồi mới hiển thị. Hủy lần đọc cũ, xóa dữ liệu nhập khi đổi đối tượng. Kiểm thử trì hoãn hóa đơn 1 với hai số tiền khác nhau. |
| P0 · Hủy ngoại lệ | Phục vụ có thể mở hộp xác nhận dù backend sẽ từ chối. FR-08 dễ khiến người xem hiểu nhầm có hàng đợi yêu cầu. | Phục vụ thấy hướng dẫn liên hệ quản lý. Quản lý thấy món, bàn, trạng thái, lý do, trực tiếp hủy. Giữ kiểm tra và audit của OrderService. |
| P0 · DEF-01 | Toast ở góc dưới chặn nút thanh toán trong 3,8 giây. Bài E2E cũ đợi toast biến mất. | Đưa thông báo lên trên, bên dưới lớp modal. Nội dung cho phép bấm xuyên, riêng nút đóng nhận click. Bỏ bước chờ, kiểm tra CSS và thanh toán khi toast đang hiện. |
| P0 · Dữ liệu mẫu | Công thức cũ tạo 118 chỗ. | Mỗi nhóm 5 bàn có 4, 6, 6, 8, 6 ghế. Tầng 1 có 90 chỗ, tầng 2 có 60. 5 bàn 4 chỗ, 15 bàn 6 chỗ và 5 bàn 8 chỗ. Đồng bộ mock, có công cụ chuyển đổi tùy chọn. Sức chứa là dữ liệu mô tả, không tự bổ sung luật từ chối khách. |
| P0 · Cấu hình | Màn hình cũ cho mọi bản đổi URL, xem tài khoản mẫu, dùng mock. Backend mặc định tự seed. | Vite chọn bộ module theo mode, chỉ development chỉnh kết nối. Demo và production cùng origin. Chạy trực tiếp mặc định production, DB mới không có người dùng mẫu. |
| P1 · Gửi lặp | Nhiều biểu mẫu không khóa trong thời gian chờ. | Khóa đồng bộ bằng ref và vô hiệu hóa fieldset khi đang thực hiện. Thử hai click liên tiếp với POST bị trì hoãn. Transaction và ràng buộc UNIQUE tiếp tục bảo vệ phía máy chủ. |
| P1 · Mạng và phiên | Thông báo cũ hướng người dùng sang mock. Giỏ chỉ nằm trong React. | Cảnh báo mất kết nối, chỉ thử lại GET health, nạp lại khi phục hồi. Lưu giỏ theo tab, tài khoản và đơn. Hết phiên phải đăng nhập lại, đăng xuất chủ động xóa bản nháp. Giữ tối đa 20 hóa đơn vừa thu trong tab. |
| P1 · Điều hướng | Giao diện lẫn mã kỹ thuật. Cột thu ngân có kích thước inline. Trên điện thoại phải cuộn qua thực đơn dài. | Bỏ mã trên giao diện nghiệp vụ, biểu mẫu co theo chiều rộng, nút cảm ứng, thanh nhảy tới giỏ và món đã gọi gắn với mã bàn. Tách hai bước thu ngân và nhắc đối soát chuyển khoản. |

## FR-08 đề nghị nhóm duyệt

> Khi đơn còn mở, phục vụ được sửa số lượng hoặc hủy món chờ chế biến. Quản lý được hủy món chờ chế biến. Với món đang làm hoặc đã xong, phục vụ liên hệ quản lý ngoài hệ thống. Quản lý kiểm tra bàn và món, trực tiếp xác nhận hủy kèm lý do. Hệ thống lưu người duyệt, lý do và nhật ký. Cấm sửa hoặc hủy món đã phục vụ, đã hủy hay thuộc đơn đã chốt.

FullA mô tả “gửi” ở FR-08, trong khi phần thuật toán và hợp đồng chỉ có thao tác hủy. Không có thực thể yêu cầu hay trạng thái chờ duyệt. Không sửa Word. Với PENDING, approved_by để trống theo cách triển khai hiện hành, actor_id ghi người thao tác.

## Polling và giới hạn còn lại

- Bỏ bộ đếm nền trên thanh điều hướng để tránh AppShell quét lại từng đơn trên mọi trang. Số liệu và danh sách hiển thị trong trang nghiệp vụ. ReadyItemsPage và CancelApprovalsPage mỗi lần vẫn cần 1 + N GET khi có N bàn đang phục vụ, tối đa 26 GET mỗi lượt. Giới hạn 4 yêu cầu chi tiết đồng thời. Đây là giảm tải đồng thời, chưa loại bỏ N+1.
- Mỗi trang chờ lượt trước kết thúc, bù thời gian để hướng tới chu kỳ 2 giây và bỏ kết quả lỗi thời sau chuyển trang. Danh sách tài khoản làm mới 5 giây. Khi mạng chậm hoặc tab bị trình duyệt hạn chế, mốc 3 giây có thể bị vượt.
- Khi mất phản hồi ghi, kiểm tra dữ liệu trước khi gửi lại. Chưa có khóa idempotency cho lượt gọi. Phiên lưu trong RAM nên mất khi khởi động lại. Hai thiết bị cùng sửa có thể xung đột giữa hai lần đọc.
- Chưa triển khai dịch vụ thật, đo LAN, in máy in nhiệt hoặc kiểm chứng tải liên tục nhiều giờ. Không đưa số liệu trong báo cáo B3 cũ vào kết quả mới. Chi tiết về bản build ngoại tuyến và localhost trong [TEST_RESULTS.md](TEST_RESULTS.md).
