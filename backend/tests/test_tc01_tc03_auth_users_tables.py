"""TC01–TC03: UC-01/02/03/04 — FR-01/02/03, QT-01, QT-09 (NFR-03)."""
import sqlite3

from app import config


# ---------------- TC01: đăng nhập / đăng xuất ----------------
def test_tc01_login_dung(api):
    """TC01a – Đăng nhập đúng: 200, trả token, UserView (không password_hash), expires_at."""
    r = api.login("W")
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["token"] and d["expires_at"].endswith("Z")
    assert d["user"] == {"id": 2, "username": "waiter_demo", "full_name": "Phục vụ Demo 1",
                         "role": "WAITER", "is_active": True}
    assert "password_hash" not in r.text


def test_tc01_login_sai_mat_khau(api):
    """TC01b – Sai mật khẩu hoặc tài khoản không tồn tại: 401 AUTH_INVALID_CREDENTIALS."""
    for who, pw in (("W", "sai"), ("khong_ton_tai", "123456")):
        r = api.login(who, pw)
        assert r.status_code == 401
        assert r.json()["error_code"] == "AUTH_INVALID_CREDENTIALS"


def test_tc01_login_tai_khoan_khoa(api):
    """TC01c – Tài khoản bị khóa: đăng nhập 403; token cũ của tài khoản đó cũng bị từ chối 403."""
    old = api.h("W2")
    assert api.patch("M", "/api/users/3", {"is_active": False}).status_code == 200
    r = api.login("W2")
    assert r.status_code == 403 and r.json()["error_code"] == "AUTH_ACCOUNT_LOCKED"
    r = api.c.get("/api/tables", headers=old)
    assert r.status_code == 403 and r.json()["error_code"] == "AUTH_ACCOUNT_LOCKED"


def test_tc01_logout_huy_token(api):
    """TC01d – Logout: 200 logged_out=true; dùng lại token cũ bị 401."""
    h = api.h("W")
    r = api.c.post("/api/auth/logout", headers=h)
    assert r.status_code == 200 and r.json()["data"] == {"logged_out": True}
    r = api.c.get("/api/tables", headers=h)
    assert r.status_code == 401 and r.json()["error_code"] == "AUTH_UNAUTHORIZED"


def test_tc01_thieu_token_va_token_gia(api):
    """TC01e – Thiếu token hoặc token giả: 401."""
    assert api.c.get("/api/tables").status_code == 401
    assert api.c.get("/api/tables", headers={"Authorization": "Bearer abc"}).status_code == 401


def test_tc01_mat_khau_duoc_bam_co_salt(api):
    """TC01f (NFR-03) – users.password_hash là chuỗi băm PBKDF2 có salt, không lưu mật khẩu gốc."""
    conn = sqlite3.connect(config.DB_PATH)
    hashes = [r[0] for r in conn.execute("SELECT password_hash FROM users")]
    conn.close()
    assert all(h.startswith("pbkdf2_sha256$") and "123456" not in h for h in hashes)
    assert len(set(hashes)) == len(hashes)  # cùng mật khẩu nhưng salt khác nhau


# ---------------- TC02: quản lý tài khoản ----------------
def test_tc02_tao_sua_khoa_tai_khoan(api):
    """TC02a – QL tạo (201), sửa tên/vai trò, khóa tài khoản (200); tài khoản mới đăng nhập được."""
    r = api.post("M", "/api/users", {"username": "pv_moi", "password": "abc123",
                                     "full_name": "Phục vụ mới", "role": "WAITER"})
    assert r.status_code == 201
    uid = r.json()["data"]["id"]
    assert api.login("pv_moi", "abc123").status_code == 200
    r = api.patch("M", f"/api/users/{uid}", {"full_name": "Thu ngân mới", "role": "CASHIER"})
    assert r.status_code == 200 and r.json()["data"]["role"] == "CASHIER"
    r = api.patch("M", f"/api/users/{uid}", {"is_active": False})
    assert r.json()["data"]["is_active"] is False
    assert any(u["username"] == "pv_moi" for u in api.get("M", "/api/users").json()["data"])


def test_tc02_trung_ten_dang_nhap(api):
    """TC02b – Trùng tên đăng nhập: 409 USERNAME_TAKEN."""
    r = api.post("M", "/api/users", {"username": "waiter_demo", "password": "abc123",
                                     "full_name": "X", "role": "WAITER"})
    assert r.status_code == 409 and r.json()["error_code"] == "USERNAME_TAKEN"


def test_tc02_du_lieu_sai(api):
    """TC02c – Vai trò ngoài miền, PATCH rỗng: 400; PATCH id không tồn tại: 404."""
    r = api.post("M", "/api/users", {"username": "abc", "password": "abc123", "full_name": "X", "role": "ADMIN"})
    assert r.status_code == 400 and r.json()["error_code"] == "VALIDATION_ERROR"
    assert api.patch("M", "/api/users/2", {}).status_code == 400
    assert api.patch("M", "/api/users/999", {"full_name": "X"}).status_code == 404


def test_tc02_sai_quyen(api):
    """TC02d – Vai trò khác MANAGER gọi API tài khoản: 403 FORBIDDEN."""
    for who in ("W", "K", "C"):
        r = api.get(who, "/api/users")
        assert r.status_code == 403 and r.json()["error_code"] == "FORBIDDEN"


def test_tc02_ql_khong_tu_khoa(api):
    """TC02e – QL không tự khóa/tự hạ quyền chính mình: 409 USER_SELF_LOCK."""
    r = api.patch("M", "/api/users/1", {"is_active": False})
    assert r.status_code == 409 and r.json()["error_code"] == "USER_SELF_LOCK"


# ---------------- TC03: xem bàn ----------------
def test_tc03_loc_khu_vuc_trang_thai(api):
    """TC03a – Lọc theo area/status; TableView đủ trường; 25 bàn mẫu ở 2 khu vực."""
    all_t = api.get("W", "/api/tables").json()["data"]
    assert len(all_t) == 25
    assert set(all_t[0]) == {"id", "code", "area_name", "capacity", "status",
                             "active_order_id", "opened_at", "invoice_id"}
    t2 = api.get("W", "/api/tables", params={"area": "Tầng 2"}).json()["data"]
    assert len(t2) == 10 and all(t["area_name"] == "Tầng 2" for t in t2)
    oid = api.open_table(1)
    occ = api.get("C", "/api/tables", params={"status": "OCCUPIED"}).json()["data"]
    assert [t["id"] for t in occ] == [1] and occ[0]["active_order_id"] == oid and occ[0]["opened_at"]


def test_tc03_trang_thai_sai_va_sai_quyen(api):
    """TC03b – status ngoài miền: 400; KITCHEN xem bàn: 403."""
    assert api.get("W", "/api/tables", params={"status": "XYZ"}).status_code == 400
    assert api.get("K", "/api/tables").status_code == 403
