# Demo trước giảng viên · 9 phút

## Chuẩn bị

1. Mở [localhost:8067](http://localhost:8067/). Nếu không truy cập được, nhấp đúp **Demo_Windows.cmd** trong thư mục dự án, đợi Uvicorn báo sẵn sàng rồi mở [localhost:8068](http://localhost:8068/). Đây là hai phiên dùng hai DB riêng. Dùng một địa chỉ xuyên suốt cả buổi.
2. Kiểm tra đường dẫn /api/health, mở năm tab **mới** trên cùng trình duyệt. Mỗi tab đăng nhập nhanh một tài khoản dưới đây. Không nhân bản tab đã đăng nhập vì trình duyệt có thể sao chép sessionStorage.
3. Đảm bảo T1-01 đến T1-04 trống, ba món mẫu còn bán. Nếu muốn diễn tập với DB mới, dùng PowerShell tại gốc repo và chọn đường dẫn mới. Không xóa DB cũ.

```powershell
$env:PORT = '8069'
$env:DEMO_DB_PATH = Join-Path (Get-Location) ("backend\data\rehearsal-" + [guid]::NewGuid() + ".db")
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start_demo.ps1
```

Với lệnh này dùng [localhost:8069](http://localhost:8069/). Dừng bằng Ctrl+C trong cửa sổ vừa chạy.

| Tab | Tài khoản | Màn hình chờ |
|---|---|---|
| 1 | waiter_demo | Sơ đồ bàn, có thể thu nhỏ để giả lập điện thoại |
| 2 | kitchen_demo | Bếp, đồ ăn |
| 3 | bar_demo | Quầy bar, đồ uống |
| 4 | manager_demo | Hủy món ngoại lệ |
| 5 | cashier_demo | Thu ngân |

Mật khẩu mẫu là `123456`. Có thể dùng waiter_demo2 làm phục vụ thứ hai. Bếp và quầy phân luồng theo loại món, cùng vai trò KITCHEN.

## Kịch bản chính

| Mốc | Thao tác | Điểm cần chỉ cho giảng viên |
|---|---|---|
| 0:00–0:45 | Mở sơ đồ, chuyển tầng, chọn T1-01 và nhập 4 khách | 15 bàn tầng 1, 10 bàn tầng 2. Tổng cộng 150 chỗ. Mở bàn sinh một đơn |
| 0:45–2:00 | Chọn 1 Bia hơi Hà Nội (cốc), 1 Lạc rang và 1 Đậu phụ rán. Gửi lượt, sửa bia thành 4 trước khi quầy bắt đầu | Giá đã chốt khi gọi. Chỉ dòng chờ chế biến cho phép phục vụ sửa |
| 2:00–3:20 | Tab 3 bắt đầu và hoàn tất bia. Tab 2 làm xong lạc, chỉ bắt đầu đậu | Hai hàng đợi phân loại đúng. Không bấm Đã xong cho đậu |
| 3:20–4:00 | Tab 1 chọn Món xong chờ bưng, xác nhận đã phục vụ bia và lạc | Chỉ hai món được tính tiền |
| 4:00–5:00 | Tab 5 chọn T1-01 và thử lập hóa đơn | Hệ thống từ chối vì đậu đang làm. Không lập hóa đơn để rồi sửa |
| 5:00–6:00 | Phục vụ báo trực tiếp cho quản lý. Tab 4 kiểm tra bàn, số lượng, trạng thái. Thử bỏ trống lý do rồi nhập “Khách không chờ được” và duyệt hủy | Quản lý trực tiếp hủy. Có người duyệt và lý do trong nhật ký. Không có hàng đợi yêu cầu riêng |
| 6:00–7:30 | Tab 5 đối chiếu 4 × 15.000 + 20.000 = 80.000 đồng. Giảm 10.000, lập hóa đơn. Thử thu 80.000, sau đó nhập 70.000 và xác nhận | Sai tiền bị chặn. Nếu chọn chuyển khoản, kiểm tra tiền đã vào tài khoản trước khi xác nhận. Đây là thao tác thủ công |
| 7:30–8:15 | Xem hóa đơn, mở hộp thoại in rồi hủy in. Tab 1 xác nhận dọn T1-01 | Chỉ có bia và lạc. Bàn chỉ trở về trống sau xác nhận dọn |
| 8:15–9:00 | Mở minh chứng chuyển gộp và kiểm thử hai thu ngân, giải thích transaction và ràng buộc duy nhất | Đơn nguồn MERGED, số khách cộng dồn, lượt gọi đánh lại. Thu đồng thời chỉ một Payment thành công |

## Khi được hỏi thêm

- **Chuyển và gộp** — mở T1-02 và T1-03, mỗi bàn 2 khách. Gọi 1 bia ở T1-02, 1 lạc ở T1-03. Chuyển T1-02 sang T1-04, gộp T1-04 vào T1-03. Đích có 4 khách, lạc lượt 1, bia lượt 2, giá trị món đã gọi 35.000 đồng. Tạm tính món đã phục vụ còn 0 nếu chưa phục vụ.
- **Hết món** — báo hết lạc. Dòng cũ giữ nguyên, không thêm mới được. Nhớ mở bán lại.
- **Mất Internet** — dùng các tab cùng máy, không cần mạng ngoài khi đã có venv và dist. Nếu backend dừng, mở lại đúng script và đúng DB. Đăng nhập lại trong tab cũ, vào đơn đang mở. Đối chiếu lượt cuối hoặc hóa đơn trước khi gửi lại. Tránh đăng xuất chủ động nếu cần giữ giỏ.
- **Phương án dự phòng** — dùng [ảnh](evidence/screens/), [phiếu PDF](evidence/receipt.pdf) và [log bốn tình huống](evidence/cases.txt). Nói rõ đây là minh chứng lần chạy trước.
