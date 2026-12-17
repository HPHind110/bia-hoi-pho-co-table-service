"""Mã lỗi và ngoại lệ nghiệp vụ.

Định dạng lỗi theo API Contract mục 1–2: {"error_code": "...", "message": "..."}.
Năm mã nghiệp vụ QT01/QT03/QT06/QT08/QT10 lấy nguyên từ thiết kế (mục 5.7).
Các mã còn lại là mã chi tiết B1 bổ sung (hợp đồng mục 2 yêu cầu B1/B2 thống nhất);
danh sách đầy đủ xem HuongDan_KetNoi_API.md mục 4.
"""


class AppError(Exception):
    def __init__(self, status: int, error_code: str, message: str):
        super().__init__(message)
        self.status = status
        self.error_code = error_code
        self.message = message


# ---- 400 ----
def validation(message: str = "Dữ liệu không hợp lệ") -> AppError:
    return AppError(400, "VALIDATION_ERROR", message)


# ---- 401 ----
def invalid_credentials() -> AppError:
    return AppError(401, "AUTH_INVALID_CREDENTIALS", "Sai tên đăng nhập hoặc mật khẩu")


def unauthorized(message: str = "Phiên đăng nhập không hợp lệ hoặc đã hết hạn") -> AppError:
    return AppError(401, "AUTH_UNAUTHORIZED", message)


# ---- 403 ----
def account_locked() -> AppError:
    return AppError(403, "AUTH_ACCOUNT_LOCKED", "Tài khoản đã bị khóa")


def forbidden(message: str = "Bạn không có quyền thực hiện thao tác này") -> AppError:
    return AppError(403, "FORBIDDEN", message)


# ---- 404 ----
def not_found(what: str) -> AppError:
    return AppError(404, "NOT_FOUND", f"Không tìm thấy {what}")


# ---- 409: xung đột trạng thái / ràng buộc ----
def conflict(error_code: str, message: str) -> AppError:
    return AppError(409, error_code, message)


# Mã nghiệp vụ có trong thiết kế
QT01_TABLE_OCCUPIED = "QT01_TABLE_OCCUPIED"
QT03_ITEM_LOCKED = "QT03_ITEM_LOCKED"
QT06_INVOICE_BLOCKED = "QT06_INVOICE_BLOCKED"
QT08_PAYMENT_MISMATCH = "QT08_PAYMENT_MISMATCH"
QT10_MENU_UNAVAILABLE = "QT10_MENU_UNAVAILABLE"

# Mã chi tiết B1 bổ sung (không đổi nghiệp vụ, chỉ định danh tình huống đã có trong đặc tả)
QT01_TABLE_NOT_CLEANING = "QT01_TABLE_NOT_CLEANING"      # UC-14: dọn bàn khi bàn không ở CLEANING
QT02_ORDER_LOCKED = "QT02_ORDER_LOCKED"                  # UC-07 4c: gọi món khi đơn không OPEN / bàn không OCCUPIED
QT03_APPROVAL_REQUIRED = "QT03_APPROVAL_REQUIRED"        # UC-08 3b: PV hủy món PREPARING/READY (HTTP 403)
QT04_INVALID_TRANSITION = "QT04_INVALID_TRANSITION"      # UC-09/10: nhảy/lùi trạng thái chế biến, phục vụ khi chưa READY
QT05_TRANSFER_INVALID = "QT05_TRANSFER_INVALID"          # UC-06 3a/3b: sai trạng thái bàn/đơn, nguồn trùng đích
QT08_ALREADY_PAID = "QT08_ALREADY_PAID"                  # UC-13: thanh toán lặp
USERNAME_TAKEN = "USERNAME_TAKEN"                        # UC-03: trùng tên đăng nhập
USER_SELF_LOCK = "USER_SELF_LOCK"                        # UC-03: QL tự khóa / tự hạ quyền chính mình
DB_CONFLICT = "DB_CONFLICT"                              # Ràng buộc CSDL chặn (lớp bảo vệ bổ sung)
