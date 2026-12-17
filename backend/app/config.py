"""Cấu hình ứng dụng, đọc từ biến môi trường (không hard-code địa chỉ triển khai).

Thiết kế tham chiếu: FullA.docx mục 5.1 (kiến trúc phân lớp, FastAPI + SQLite),
mục 5.7 (token phiên phía máy chủ, hết hạn sau 8 giờ).
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # thư mục backend/

# Đường dẫn file SQLite. Mặc định: backend/data/restaurant.db
DB_PATH = os.environ.get("DB_PATH", str(BASE_DIR / "data" / "restaurant.db"))

# Thời hạn phiên (giờ) — API Contract mục 1: "hết hạn sau 8 giờ".
SESSION_HOURS = float(os.environ.get("SESSION_HOURS", "8"))

# Danh sách origin được phép gọi API từ trình duyệt (Frontend B2), phân tách bởi dấu phẩy.
# "*" = cho phép tất cả (phù hợp demo trong mạng LAN).
CORS_ORIGINS = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]

# (Tùy chọn) Thư mục chứa Frontend tĩnh của B2. Nếu đặt, backend phục vụ luôn giao diện
# tại "/" để Frontend và API cùng origin (không cần CORS).
FRONTEND_DIR = os.environ.get("FRONTEND_DIR", "")

SCHEMA_PATH = Path(__file__).resolve().parent / "db" / "schema.sql"
