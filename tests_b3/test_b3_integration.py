"""Bộ kiểm thử tích hợp chuyên sâu B3 (IT-00 .. IT-14).

Chạy trực tiếp qua HTTP vào máy chủ tích hợp thật (Backend B1 + Frontend B2 dist)
đồng thời kiểm chứng trực tiếp tính toàn vẹn CSDL SQLite và audit_events (NFR-05).

Biến môi trường:
  B3_BASE_URL       Mặc định: http://127.0.0.1:8000
  B3_DB_PATH        Đường dẫn file SQLite của máy chủ đang chạy
  B3_AUDIT_SAMPLE   Đường dẫn xuất 15 bản ghi mẫu audit_events (JSON)
  DEMO_PASSWORD     Mật khẩu tài khoản mẫu (mặc định: 123456)
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import sqlite3
import time

import httpx
import pytest

BASE_URL = os.environ.get("B3_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB = ROOT_DIR / "backend" / "data" / "restaurant.db"
DB_PATH = Path(os.environ.get("B3_DB_PATH", str(DEFAULT_DB)))
DEFAULT_AUDIT_OUT = ROOT_DIR / "b3_deliverables" / "MinhChung_KiemThu" / "audit_events_sample.json"
AUDIT_SAMPLE_OUT = Path(os.environ.get("B3_AUDIT_SAMPLE", str(DEFAULT_AUDIT_OUT)))
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "123456")

ISSUED_TOKENS: list[str] = []


def api(method: str, path: str, token: str | None = None, json_body=None, headers: dict | None = None) -> httpx.Response:
    req_headers = dict(headers or {})
    if token:
        req_headers["Authorization"] = f"Bearer {token}"
    with httpx.Client(base_url=BASE_URL, timeout=15.0) as client:
        return client.request(method, path, json=json_body, headers=req_headers)


def login_as(username: str, password: str = DEMO_PASSWORD) -> tuple[str, dict]:
    r = api("POST", "/api/auth/login", json_body={"username": username, "password": password})
    assert r.status_code == 200, f"Đăng nhập {username} thất bại: {r.status_code} {r.text}"
    body = r.json()
    assert "data" in body and "message" in body
    token = body["data"]["token"]
    ISSUED_TOKENS.append(token)
    return token, body["data"]


def db_conn() -> sqlite3.Connection:
    assert DB_PATH.exists(), f"Không tìm thấy SQLite DB tại {DB_PATH}"
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn


def get_available_table(token: str, min_index: int = 0) -> dict:
    r = api("GET", "/api/tables?status=AVAILABLE", token=token)
    assert r.status_code == 200
    tables = r.json()["data"]
    assert len(tables) > min_index, "Không đủ bàn AVAILABLE để chạy test"
    return tables[min_index]


# ---------------------------------------------------------------------------
# IT-00: Phục vụ SPA Frontend B2 cùng origin & CORS
# ---------------------------------------------------------------------------
def test_it00_spa_hosting_and_cors():
    r_home = api("GET", "/")
    assert r_home.status_code == 200
    assert "text/html" in r_home.headers.get("content-type", "")
    assert '<div id="root">' in r_home.text

    # Kiểm tra asset JS/CSS sinh bởi Vite build đều tải được HTTP 200
    assets = re.findall(r'(?:src|href)="(/assets/[^"]+)"', r_home.text)
    assert len(assets) >= 2, f"Không thấy bundle assets trong index.html: {r_home.text}"
    for asset_path in assets:
        ra = api("GET", asset_path)
        assert ra.status_code == 200, f"Không tải được asset {asset_path}"

    # Kiểm tra health endpoint
    rh = api("GET", "/api/health")
    assert rh.status_code == 200
    assert rh.json()["data"]["status"] == "ok"

    # Kiểm tra CORS preflight cho môi trường Vite dev (localhost:5173)
    rc = api(
        "OPTIONS",
        "/api/tables",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert rc.status_code in (200, 204)
    assert rc.headers.get("access-control-allow-origin") in ("*", "http://localhost:5173")


# ---------------------------------------------------------------------------
# IT-01: Xác thực & vòng đời phiên (UC-01, UC-02, FR-01, QT-09, NFR-03)
# ---------------------------------------------------------------------------
def test_it01_auth_and_session_lifecycle():
    expected_roles = {
        "manager_demo": "MANAGER",
        "waiter_demo": "WAITER",
        "waiter_demo2": "WAITER",
        "kitchen_demo": "KITCHEN",
        "bar_demo": "KITCHEN",
        "cashier_demo": "CASHIER",
    }
    for uname, role in expected_roles.items():
        tok, data = login_as(uname)
        assert tok
        assert data["user"]["role"] == role
        assert data["user"]["is_active"] is True
        assert "password_hash" not in data["user"]
        assert data["expires_at"].endswith("Z")

    # Sai mật khẩu -> 401 AUTH_INVALID_CREDENTIALS
    r_bad = api("POST", "/api/auth/login", json_body={"username": "waiter_demo", "password": "wrong"})
    assert r_bad.status_code == 401
    assert r_bad.json()["error_code"] == "AUTH_INVALID_CREDENTIALS"

    # Thiếu token / token giả -> 401 AUTH_UNAUTHORIZED
    assert api("GET", "/api/tables").status_code == 401
    r_fake = api("GET", "/api/tables", token="invalid-token-12345")
    assert r_fake.status_code == 401
    assert r_fake.json()["error_code"] == "AUTH_UNAUTHORIZED"

    # Logout hủy token ngay lập tức
    tok_w, _ = login_as("waiter_demo")
    r_out = api("POST", "/api/auth/logout", token=tok_w)
    assert r_out.status_code == 200
    assert r_out.json()["data"]["logged_out"] is True
    r_after = api("GET", "/api/tables", token=tok_w)
    assert r_after.status_code == 401
    assert r_after.json()["error_code"] == "AUTH_UNAUTHORIZED"


# ---------------------------------------------------------------------------
# IT-02: Quản lý tài khoản & khóa phiên tức thời (UC-03, FR-02, QT-09, NFR-03)
# ---------------------------------------------------------------------------
def test_it02_user_mgmt_and_live_lock():
    tok_m, data_m = login_as("manager_demo")
    tok_w, _ = login_as("waiter_demo")

    # Vai trò khác MANAGER bị chặn 403 FORBIDDEN
    assert api("GET", "/api/users", token=tok_w).status_code == 403

    # Tạo tài khoản mới
    uname = f"b3_staff_{int(time.time() * 1000)}"
    r_create = api(
        "POST",
        "/api/users",
        token=tok_m,
        json_body={
            "username": uname,
            "password": "secret123",
            "full_name": "Nhân viên Kiểm thử B3",
            "role": "WAITER",
        },
    )
    assert r_create.status_code == 201
    created = r_create.json()["data"]
    assert created["username"] == uname
    assert "password_hash" not in created

    # Trùng username -> 409 USERNAME_TAKEN
    r_dup = api(
        "POST",
        "/api/users",
        token=tok_m,
        json_body={"username": uname, "password": "secret123", "full_name": "Dup", "role": "CASHIER"},
    )
    assert r_dup.status_code == 409
    assert r_dup.json()["error_code"] == "USERNAME_TAKEN"

    # QL không được tự khóa chính mình -> 409 USER_SELF_LOCK
    r_self = api("PATCH", f"/api/users/{data_m['user']['id']}", token=tok_m, json_body={"is_active": False})
    assert r_self.status_code == 409
    assert r_self.json()["error_code"] == "USER_SELF_LOCK"

    # Nhân viên mới đăng nhập thành công, sau đó QL khóa giữa phiên -> request kế tiếp 403 AUTH_ACCOUNT_LOCKED
    tok_new, _ = login_as(uname, "secret123")
    assert api("GET", "/api/tables", token=tok_new).status_code == 200

    r_lock = api("PATCH", f"/api/users/{created['id']}", token=tok_m, json_body={"is_active": False})
    assert r_lock.status_code == 200
    assert r_lock.json()["data"]["is_active"] is False

    r_mid_session = api("GET", "/api/tables", token=tok_new)
    assert r_mid_session.status_code == 403
    assert r_mid_session.json()["error_code"] == "AUTH_ACCOUNT_LOCKED"


# ---------------------------------------------------------------------------
# IT-03: Sơ đồ 25 bàn & bộ lọc (UC-04, FR-03, QT-01)
# ---------------------------------------------------------------------------
def test_it03_tables_and_filters():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")

    r_all = api("GET", "/api/tables", token=tok_w)
    assert r_all.status_code == 200
    all_tables = r_all.json()["data"]
    assert len(all_tables) == 25
    assert len([t for t in all_tables if t["area_name"] == "Tầng 1"]) == 15
    assert len([t for t in all_tables if t["area_name"] == "Tầng 2"]) == 10

    r_t2 = api("GET", "/api/tables?area=T%E1%BA%A7ng%202&status=AVAILABLE", token=tok_w)
    assert r_t2.status_code == 200
    assert all(t["area_name"] == "Tầng 2" and t["status"] == "AVAILABLE" for t in r_t2.json()["data"])

    r_bad_st = api("GET", "/api/tables?status=INVALID", token=tok_w)
    assert r_bad_st.status_code == 400
    assert r_bad_st.json()["error_code"] == "VALIDATION_ERROR"

    assert api("GET", "/api/tables", token=tok_k).status_code == 403


# ---------------------------------------------------------------------------
# IT-04: Mở bàn & cạnh tranh 10 luồng HTTP đồng thời (UC-05, FR-04, QT-01/02, NFR-05)
# ---------------------------------------------------------------------------
def test_it04_open_table_and_concurrency():
    tok_w, _ = login_as("waiter_demo")
    tok_c, _ = login_as("cashier_demo")
    tbl = get_available_table(tok_w)

    # Số khách không hợp lệ -> 400 VALIDATION_ERROR
    r_zero = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 0})
    assert r_zero.status_code == 400
    assert r_zero.json()["error_code"] == "VALIDATION_ERROR"

    # Thu ngân không có quyền mở bàn -> 403
    assert api("POST", f"/api/tables/{tbl['id']}/open", token=tok_c, json_body={"guest_count": 2}).status_code == 403

    # 10 luồng HTTP đồng thời mở cùng 1 bàn -> đúng 1 thành công (201), 9 bị chặn (409 QT01_TABLE_OCCUPIED)
    def try_open(_idx: int):
        return api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 4, "note": "race"})

    with ThreadPoolExecutor(max_workers=10) as pool:
        results = list(pool.map(try_open, range(10)))

    statuses = [r.status_code for r in results]
    assert statuses.count(201) == 1, f"Kỳ vọng đúng 1 lệnh 201, thực tế: {statuses}"
    assert statuses.count(409) == 9, f"Kỳ vọng 9 lệnh 409, thực tế: {statuses}"
    for r in results:
        if r.status_code == 409:
            assert r.json()["error_code"] == "QT01_TABLE_OCCUPIED"

    # Kiểm chứng SQLite: chỉ có duy nhất 1 đơn OPEN trên bàn đó
    with db_conn() as conn:
        cnt = conn.execute(
            "SELECT COUNT(*) FROM orders WHERE table_id = ? AND status IN ('OPEN','CHECKOUT')",
            (tbl["id"],),
        ).fetchone()[0]
        assert cnt == 1

    # Dọn sạch bàn test bằng luồng hóa đơn 0đ -> thanh toán -> dọn bàn
    order_id = [r.json()["data"]["order_id"] for r in results if r.status_code == 201][0]
    inv = api("POST", f"/api/orders/{order_id}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    assert api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0}).status_code == 200
    assert api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_w).status_code == 200


# ---------------------------------------------------------------------------
# IT-05: Chuyển bàn, gộp bàn & bảo toàn dữ liệu / rollback (UC-06, FR-05, QT-05)
# ---------------------------------------------------------------------------
def test_it05_transfer_merge_and_rollback():
    tok_w, _ = login_as("waiter_demo")
    tok_c, _ = login_as("cashier_demo")
    t1 = get_available_table(tok_w, 0)
    t2 = get_available_table(tok_w, 1)
    t3 = get_available_table(tok_w, 2)

    o1 = api("POST", f"/api/tables/{t1['id']}/open", token=tok_w, json_body={"guest_count": 3}).json()["data"]["order_id"]
    api("POST", f"/api/orders/{o1}/items", token=tok_w, json_body={"items": [{"menu_item_id": 1, "quantity": 2}]})
    api("POST", f"/api/orders/{o1}/items", token=tok_w, json_body={"items": [{"menu_item_id": 8, "quantity": 1}]})

    # Chuyển bàn trùng nguồn/đích -> 409 QT05_TRANSFER_INVALID
    r_same = api("POST", "/api/tables/transfer", token=tok_w, json_body={"from_table_id": t1["id"], "to_table_id": t1["id"]})
    assert r_same.status_code == 409
    assert r_same.json()["error_code"] == "QT05_TRANSFER_INVALID"

    # Chuyển t1 -> t2 (trống)
    r_tr = api("POST", "/api/tables/transfer", token=tok_w, json_body={"from_table_id": t1["id"], "to_table_id": t2["id"]})
    assert r_tr.status_code == 200
    assert r_tr.json()["data"]["new_table_id"] == t2["id"]

    # Mở t3, gọi món rồi gộp t2 vào t3
    o3 = api("POST", f"/api/tables/{t3['id']}/open", token=tok_w, json_body={"guest_count": 5}).json()["data"]["order_id"]
    api("POST", f"/api/orders/{o3}/items", token=tok_w, json_body={"items": [{"menu_item_id": 2, "quantity": 1}]})

    # Thử gộp t2 vào t1 (t1 đang AVAILABLE) -> phải bị chặn 409, không thay đổi t2
    r_bad_merge = api("POST", "/api/tables/merge", token=tok_c, json_body={"source_table_id": t2["id"], "target_table_id": t1["id"]})
    assert r_bad_merge.status_code == 409
    assert r_bad_merge.json()["error_code"] == "QT05_TRANSFER_INVALID"

    # Gộp hợp lệ t2 -> t3
    r_merge = api("POST", "/api/tables/merge", token=tok_c, json_body={"source_table_id": t2["id"], "target_table_id": t3["id"]})
    assert r_merge.status_code == 200
    assert r_merge.json()["data"]["target_order_id"] == o3

    ord3 = api("GET", f"/api/orders/{o3}", token=tok_w).json()["data"]
    assert ord3["guest_count"] == 8
    batches = sorted(it["batch_no"] for it in ord3["items"])
    # o3 có batch 1, o1 có 2 batch (1,2) -> đánh lại thành batch 2, 3 -> tổng [1, 2, 3]
    assert batches == [1, 2, 3], f"Batch sau gộp không đúng: {batches}"

    with db_conn() as conn:
        src_ord = conn.execute("SELECT status, merged_into_order_id, closed_at FROM orders WHERE id = ?", (o1,)).fetchone()
        assert src_ord["status"] == "MERGED"
        assert src_ord["merged_into_order_id"] == o3
        assert src_ord["closed_at"] is not None
        tbl2_row = conn.execute("SELECT status FROM tables WHERE id = ?", (t2["id"],)).fetchone()
        assert tbl2_row["status"] == "AVAILABLE"
        aud = conn.execute(
            "SELECT detail FROM audit_events WHERE action = 'TABLE_MERGE' AND entity_id = ? ORDER BY id DESC LIMIT 1",
            (o3,),
        ).fetchone()
        assert aud is not None and "moved_items" in aud["detail"]

    # Dọn đơn o3 cho sạch bàn
    for it in ord3["items"]:
        api("POST", f"/api/order-items/{it['id']}/cancel", token=tok_w, json_body={"reason": "Dọn test IT05"})
    inv = api("POST", f"/api/orders/{o3}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0})
    api("PATCH", f"/api/tables/{t3['id']}/clean", token=tok_w)


# ---------------------------------------------------------------------------
# IT-06..IT-13: Toàn bộ luồng gọi món, chốt giá, bếp/quầy, hủy ngoại lệ,
#               tạm hết món, lập hóa đơn, thanh toán đồng thời, dọn bàn
# ---------------------------------------------------------------------------
def test_it06_order_batches_price_lock_and_unavailable():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_c, _ = login_as("cashier_demo")
    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 4}).json()["data"]["order_id"]

    # Gọi lượt 1 gửi kèm unit_price giả -> backend phải bỏ qua và lấy giá trong DB
    r1 = api(
        "POST",
        f"/api/orders/{oid}/items",
        token=tok_w,
        json_body={"items": [{"menu_item_id": 1, "quantity": 2, "unit_price": 1, "note": "Ít đá"}]},
    )
    assert r1.status_code == 201
    b1 = r1.json()["data"]
    assert b1["batch_no"] == 1
    orig_price = b1["created_items"][0]["unit_price"]
    assert orig_price == 15000

    # Đổi giá món #1 trực tiếp trong DB rồi gọi lượt 2 và kiểm tra dòng cũ giữ nguyên giá (QT-07)
    with db_conn() as conn:
        conn.execute("UPDATE menu_items SET price = 25000 WHERE id = 1")
        conn.commit()
    try:
        r2 = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 1}]},
        )
        assert r2.status_code == 201
        assert r2.json()["data"]["batch_no"] == 2
        assert r2.json()["data"]["created_items"][0]["unit_price"] == 25000

        ord_detail = api("GET", f"/api/orders/{oid}", token=tok_w).json()["data"]
        prices = [it["unit_price"] for it in ord_detail["items"]]
        assert prices == [15000, 25000]
    finally:
        with db_conn() as conn:
            conn.execute("UPDATE menu_items SET price = ? WHERE id = 1", (orig_price,))
            conn.commit()

    # Báo hết món #8 -> gọi batch gồm món #1 (còn) + #8 (hết) -> 409 QT10_MENU_UNAVAILABLE, KHÔNG lưu món #1
    api("PATCH", "/api/menu/8/availability", token=tok_k, json_body={"is_available": False})
    try:
        r_unavail = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 1}, {"menu_item_id": 8, "quantity": 1}]},
        )
        assert r_unavail.status_code == 409
        assert r_unavail.json()["error_code"] == "QT10_MENU_UNAVAILABLE"
        ord_after = api("GET", f"/api/orders/{oid}", token=tok_w).json()["data"]
        assert len(ord_after["items"]) == 2
    finally:
        api("PATCH", "/api/menu/8/availability", token=tok_k, json_body={"is_available": True})

    # Dọn bàn test
    for it in api("GET", f"/api/orders/{oid}", token=tok_w).json()["data"]["items"]:
        api("POST", f"/api/order-items/{it['id']}/cancel", token=tok_w, json_body={"reason": "Dọn test IT06"})
    inv = api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0})
    api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_w)


def cleanup_order(table_id: int, order_id: int, tok_w: str, tok_m: str, tok_c: str):
    """Đưa bàn test về AVAILABLE sạch sẽ sau mỗi ca kiểm thử."""
    ord_d = api("GET", f"/api/orders/{order_id}", token=tok_w).json()["data"]
    if ord_d["status"] == "OPEN":
        for it in ord_d["items"]:
            if it["status"] in ("PENDING", "PREPARING", "READY"):
                api("POST", f"/api/order-items/{it['id']}/cancel", token=tok_m, json_body={"reason": "Dọn test B3"})
        inv = api("POST", f"/api/orders/{order_id}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    elif ord_d["status"] == "CHECKOUT" and ord_d["invoice_id"]:
        inv = api("GET", f"/api/invoices/{ord_d['invoice_id']}", token=tok_c).json()["data"]
    else:
        inv = None

    if inv and inv["status"] == "UNPAID":
        api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": inv["total_amount"]})

    tbl_list = api("GET", "/api/tables", token=tok_w).json()["data"]
    tbl = next((t for t in tbl_list if t["id"] == table_id), None)
    if tbl and tbl["status"] == "CLEANING":
        api("PATCH", f"/api/tables/{table_id}/clean", token=tok_w)


def test_it07_adjust_and_exception_cancel():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_b, _ = login_as("bar_demo")
    tok_m, data_m = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 4}).json()["data"]["order_id"]
    try:
        items = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={
                "items": [
                    {"menu_item_id": 1, "quantity": 2, "note": "Ít bọt"},
                    {"menu_item_id": 8, "quantity": 1},
                    {"menu_item_id": 9, "quantity": 1},
                ]
            },
        ).json()["data"]["created_items"]
        beer, peanut, tofu = items[0], items[1], items[2]

        # WAITER sửa số lượng & ghi chú PENDING (giữ nguyên unit_price)
        r_upd = api("PATCH", f"/api/order-items/{beer['id']}", token=tok_w, json_body={"quantity": 4, "note": "Thêm đá"})
        assert r_upd.status_code == 200
        assert r_upd.json()["data"]["quantity"] == 4
        assert r_upd.json()["data"]["unit_price"] == beer["unit_price"]

        # WAITER hủy món PENDING thành công
        r_cancel_p = api("POST", f"/api/order-items/{peanut['id']}/cancel", token=tok_w)
        assert r_cancel_p.status_code == 200
        assert r_cancel_p.json()["data"]["status"] == "CANCELLED"

        # Đưa tofu -> PREPARING, beer -> READY
        api("PATCH", f"/api/order-items/{tofu['id']}/status", token=tok_k, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"})

        # WAITER hủy PREPARING -> 403 QT03_APPROVAL_REQUIRED
        r_w_err = api("POST", f"/api/order-items/{tofu['id']}/cancel", token=tok_w, json_body={"reason": "Khách đổi ý"})
        assert r_w_err.status_code == 403
        assert r_w_err.json()["error_code"] == "QT03_APPROVAL_REQUIRED"

        # MANAGER hủy PREPARING thiếu lý do -> 400; có lý do -> 200 CANCELLED + approved_by
        assert api("POST", f"/api/order-items/{tofu['id']}/cancel", token=tok_m, json_body={"reason": "  "}).status_code == 400
        r_m_ok = api("POST", f"/api/order-items/{tofu['id']}/cancel", token=tok_m, json_body={"reason": "Chảo hỏng"})
        assert r_m_ok.status_code == 200
        assert r_m_ok.json()["data"]["status"] == "CANCELLED"
        assert r_m_ok.json()["data"]["approved_by"] == data_m["user"]["id"]

        # Phục vụ beer -> SERVED; sửa hoặc hủy lại SERVED/CANCELLED -> 409 QT03_ITEM_LOCKED
        api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_w)
        r_lock_edit = api("PATCH", f"/api/order-items/{beer['id']}", token=tok_w, json_body={"quantity": 1})
        assert r_lock_edit.status_code == 409
        assert r_lock_edit.json()["error_code"] == "QT03_ITEM_LOCKED"
        r_lock_cancel = api("POST", f"/api/order-items/{tofu['id']}/cancel", token=tok_m, json_body={"reason": "Lặp"})
        assert r_lock_cancel.status_code == 409
        assert r_lock_cancel.json()["error_code"] == "QT03_ITEM_LOCKED"
    finally:
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)


def test_it08_kitchen_routing_and_transitions():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_b, _ = login_as("bar_demo")
    tok_m, _ = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 2}).json()["data"]["order_id"]
    try:
        items = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 1}, {"menu_item_id": 8, "quantity": 1}]},
        ).json()["data"]["created_items"]
        beer = next(i for i in items if i["category"] == "DRINK")
        food = next(i for i in items if i["category"] == "FOOD")

        q_drink = api("GET", "/api/kitchen/items?category=DRINK", token=tok_b).json()["data"]
        q_food = api("GET", "/api/kitchen/items?category=FOOD", token=tok_k).json()["data"]
        assert any(q["id"] == beer["id"] and q["table_code"] == tbl["code"] for q in q_drink)
        assert all(q["category"] == "DRINK" for q in q_drink)
        assert any(q["id"] == food["id"] and q["table_code"] == tbl["code"] for q in q_food)
        assert all(q["category"] == "FOOD" for q in q_food)

        # Kiểm tra thứ tự created_at tăng dần
        food_times = [q["created_at"] for q in q_food]
        assert food_times == sorted(food_times)

        # Nhảy cóc PENDING -> READY bị chặn 409 QT04_INVALID_TRANSITION
        r_jump = api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"})
        assert r_jump.status_code == 409
        assert r_jump.json()["error_code"] == "QT04_INVALID_TRANSITION"

        # Chuyển tuần tự PENDING -> PREPARING -> READY, rồi thử lùi -> 409
        assert api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"}).status_code == 200
        assert api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"}).status_code == 200
        r_back = api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"})
        assert r_back.status_code == 409
        assert r_back.json()["error_code"] == "QT04_INVALID_TRANSITION"
    finally:
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)


def test_it09_serve_item():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_b, _ = login_as("bar_demo")
    tok_m, _ = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 2}).json()["data"]["order_id"]
    try:
        beer = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 3}]},
        ).json()["data"]["created_items"][0]

        # Chưa READY -> 409 QT04_INVALID_TRANSITION
        r_early = api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_w)
        assert r_early.status_code == 409
        assert r_early.json()["error_code"] == "QT04_INVALID_TRANSITION"

        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"})

        # KITCHEN gọi serve -> 403 FORBIDDEN
        assert api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_k).status_code == 403

        r_srv = api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_w)
        assert r_srv.status_code == 200
        srv = r_srv.json()["data"]
        assert srv["status"] == "SERVED"
        assert srv["served_at"] and srv["served_at"].endswith("Z")

        ord_d = api("GET", f"/api/orders/{oid}", token=tok_w).json()["data"]
        assert ord_d["subtotal_served"] == 3 * 15000
    finally:
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)


def test_it10_menu_availability():
    tok_w, _ = login_as("waiter_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_m, _ = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 2}).json()["data"]["order_id"]
    try:
        api("POST", f"/api/orders/{oid}/items", token=tok_w, json_body={"items": [{"menu_item_id": 1, "quantity": 2}]})

        # Báo tạm hết món #1 -> GET /api/menu vẫn hiển thị với is_available=False; món đã gọi giữ nguyên
        r_off = api("PATCH", "/api/menu/1/availability", token=tok_k, json_body={"is_available": False})
        assert r_off.status_code == 200
        assert r_off.json()["data"]["is_available"] is False

        menu = api("GET", "/api/menu", token=tok_w).json()["data"]
        assert any(m["id"] == 1 and m["is_available"] is False for m in menu)
        ord_d = api("GET", f"/api/orders/{oid}", token=tok_w).json()["data"]
        assert len(ord_d["items"]) == 1

        # Gọi mới món #1 -> 409 QT10_MENU_UNAVAILABLE
        r_call = api("POST", f"/api/orders/{oid}/items", token=tok_w, json_body={"items": [{"menu_item_id": 1, "quantity": 1}]})
        assert r_call.status_code == 409
        assert r_call.json()["error_code"] == "QT10_MENU_UNAVAILABLE"

        # Mở bán lại -> gọi bình thường
        assert api("PATCH", "/api/menu/1/availability", token=tok_m, json_body={"is_available": True}).status_code == 200
        assert api("POST", f"/api/orders/{oid}/items", token=tok_w, json_body={"items": [{"menu_item_id": 1, "quantity": 1}]}).status_code == 201
    finally:
        api("PATCH", "/api/menu/1/availability", token=tok_m, json_body={"is_available": True})
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)


def test_it11_invoice_rules():
    tok_w, _ = login_as("waiter_demo")
    tok_b, _ = login_as("bar_demo")
    tok_k, _ = login_as("kitchen_demo")
    tok_m, _ = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 4}).json()["data"]["order_id"]
    try:
        items = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 4}, {"menu_item_id": 8, "quantity": 1}]},
        ).json()["data"]["created_items"]
        beer, peanut = items[0], items[1]

        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"})
        api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_w)

        # Còn món peanut PENDING -> 409 QT06_INVOICE_BLOCKED
        r_blk = api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 0})
        assert r_blk.status_code == 409
        assert r_blk.json()["error_code"] == "QT06_INVOICE_BLOCKED"

        api("PATCH", f"/api/order-items/{peanut['id']}/status", token=tok_k, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{peanut['id']}/status", token=tok_k, json_body={"status": "READY"})
        api("PATCH", f"/api/order-items/{peanut['id']}/serve", token=tok_w)

        # Subtotal = 4*15000 + 20000 = 80000; giảm giá âm hoặc > subtotal -> 400
        assert api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": -1000}).status_code == 400
        assert api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 85000}).status_code == 400
        # WAITER không được lập hóa đơn -> 403
        assert api("POST", f"/api/orders/{oid}/invoice", token=tok_w, json_body={"discount_amount": 0}).status_code == 403

        r_inv = api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 10000})
        assert r_inv.status_code == 201
        inv = r_inv.json()["data"]
        assert inv["subtotal"] == 80000
        assert inv["discount_amount"] == 10000
        assert inv["total_amount"] == 70000
        assert inv["status"] == "UNPAID"
        assert len(inv["items"]) == 2

        # Đơn CHECKOUT khóa gọi thêm (409 QT02_ORDER_LOCKED) và lập hóa đơn lần 2 (409 QT06_INVOICE_BLOCKED)
        r_add = api("POST", f"/api/orders/{oid}/items", token=tok_w, json_body={"items": [{"menu_item_id": 1, "quantity": 1}]})
        assert r_add.status_code == 409
        assert r_add.json()["error_code"] == "QT02_ORDER_LOCKED"
        assert api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 0}).status_code == 409

        # MANAGER xem được hóa đơn; WAITER bị 403
        assert api("GET", f"/api/invoices/{inv['id']}", token=tok_m).status_code == 200
        assert api("GET", f"/api/invoices/{inv['id']}", token=tok_w).status_code == 403
    finally:
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)


def test_it12_payment_concurrency_and_zero_invoice():
    tok_w, _ = login_as("waiter_demo")
    tok_b, _ = login_as("bar_demo")
    tok_m, _ = login_as("manager_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 3}).json()["data"]["order_id"]
    try:
        beer = api(
            "POST",
            f"/api/orders/{oid}/items",
            token=tok_w,
            json_body={"items": [{"menu_item_id": 1, "quantity": 2}]},
        ).json()["data"]["created_items"][0]
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "PREPARING"})
        api("PATCH", f"/api/order-items/{beer['id']}/status", token=tok_b, json_body={"status": "READY"})
        api("PATCH", f"/api/order-items/{beer['id']}/serve", token=tok_w)

        inv = api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]

        # Sai số tiền -> 409 QT08_PAYMENT_MISMATCH
        r_mis = api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 10000})
        assert r_mis.status_code == 409
        assert r_mis.json()["error_code"] == "QT08_PAYMENT_MISMATCH"

        # 8 luồng HTTP đồng thời thanh toán -> đúng 1 luồng 200, 7 luồng 409 QT08_ALREADY_PAID
        def try_pay(_idx: int):
            return api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "TRANSFER", "amount": 30000})

        with ThreadPoolExecutor(max_workers=8) as pool:
            pay_res = list(pool.map(try_pay, range(8)))

        codes = [r.status_code for r in pay_res]
        assert codes.count(200) == 1
        assert codes.count(409) == 7
        for r in pay_res:
            if r.status_code == 409:
                assert r.json()["error_code"] == "QT08_ALREADY_PAID"
            else:
                d = r.json()["data"]
                assert d["status"] == "PAID"
                assert d["table_status"] == "CLEANING"

        with db_conn() as conn:
            p_cnt = conn.execute("SELECT COUNT(*) FROM payments WHERE invoice_id = ?", (inv["id"],)).fetchone()[0]
            assert p_cnt == 1
            o_row = conn.execute("SELECT status, closed_at FROM orders WHERE id = ?", (oid,)).fetchone()
            assert o_row["status"] == "PAID" and o_row["closed_at"] is not None
    finally:
        cleanup_order(tbl["id"], oid, tok_w, tok_m, tok_c)

    # Kiểm chứng hóa đơn 0 đồng thanh toán hợp lệ
    tbl2 = get_available_table(tok_w)
    oid2 = api("POST", f"/api/tables/{tbl2['id']}/open", token=tok_w, json_body={"guest_count": 1}).json()["data"]["order_id"]
    try:
        inv0 = api("POST", f"/api/orders/{oid2}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
        assert inv0["total_amount"] == 0
        r_pay0 = api("POST", f"/api/invoices/{inv0['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0})
        assert r_pay0.status_code == 200
        assert r_pay0.json()["data"]["table_status"] == "CLEANING"
    finally:
        cleanup_order(tbl2["id"], oid2, tok_w, tok_m, tok_c)


def test_it13_clean_table_and_reopen():
    tok_w, _ = login_as("waiter_demo")
    tok_c, _ = login_as("cashier_demo")

    tbl = get_available_table(tok_w)
    # Bàn AVAILABLE không thể dọn -> 409 QT01_TABLE_NOT_CLEANING
    r_avail_clean = api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_w)
    assert r_avail_clean.status_code == 409
    assert r_avail_clean.json()["error_code"] == "QT01_TABLE_NOT_CLEANING"

    oid = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 2}).json()["data"]["order_id"]
    inv = api("POST", f"/api/orders/{oid}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    api("POST", f"/api/invoices/{inv['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0})

    # CASHIER dọn bàn -> 403 FORBIDDEN
    assert api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_c).status_code == 403

    # WAITER dọn bàn -> AVAILABLE và mở lại lượt mới được
    r_ok = api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_w)
    assert r_ok.status_code == 200
    assert r_ok.json()["data"]["table_status"] == "AVAILABLE"

    r_reopen = api("POST", f"/api/tables/{tbl['id']}/open", token=tok_w, json_body={"guest_count": 3})
    assert r_reopen.status_code == 201
    oid_new = r_reopen.json()["data"]["order_id"]
    inv_new = api("POST", f"/api/orders/{oid_new}/invoice", token=tok_c, json_body={"discount_amount": 0}).json()["data"]
    api("POST", f"/api/invoices/{inv_new['id']}/pay", token=tok_c, json_body={"method": "CASH", "amount": 0})
    api("PATCH", f"/api/tables/{tbl['id']}/clean", token=tok_w)


# ---------------------------------------------------------------------------
# IT-14: Kiểm tra bất biến SQLite, khóa ngoại & nhật ký kiểm toán (NFR-05)
# ---------------------------------------------------------------------------
def test_it14_sqlite_invariants_and_audit_trail():
    with db_conn() as conn:
        fk_violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        assert fk_violations == [], f"Vi phạm khóa ngoại: {[dict(x) for x in fk_violations]}"

        # Bất biến: AVAILABLE không có đơn OPEN/CHECKOUT; OCCUPIED có đúng 1 OPEN; WAITING_PAYMENT có đúng 1 CHECKOUT + 1 UNPAID
        tables = conn.execute("SELECT id, code, status FROM tables").fetchall()
        for t in tables:
            active_orders = conn.execute(
                "SELECT id, status FROM orders WHERE table_id = ? AND status IN ('OPEN','CHECKOUT')",
                (t["id"],),
            ).fetchall()
            if t["status"] in ("AVAILABLE", "CLEANING"):
                assert len(active_orders) == 0, f"Bàn {t['code']} ({t['status']}) còn đơn hoạt động"
            elif t["status"] == "OCCUPIED":
                assert len(active_orders) == 1 and active_orders[0]["status"] == "OPEN"
            elif t["status"] == "WAITING_PAYMENT":
                assert len(active_orders) == 1 and active_orders[0]["status"] == "CHECKOUT"

        # Kiểm tra không lưu mật khẩu hay token trong audit_events
        audits = conn.execute(
            "SELECT id, actor_id, action, entity_type, entity_id, detail, created_at FROM audit_events ORDER BY id DESC"
        ).fetchall()
        assert len(audits) >= 10, "Số lượng bản ghi audit_events quá ít"
        actions = {a["action"] for a in audits}
        for required_action in ("LOGIN", "LOGOUT", "TABLE_OPEN", "TABLE_MERGE", "ORDER_ADD_ITEMS", "ITEM_UPDATE", "ITEM_CANCEL", "ITEM_STATUS", "ITEM_SERVE", "INVOICE_CREATE", "PAYMENT_CONFIRM", "TABLE_CLEAN"):
            assert required_action in actions, f"Thiếu sự kiện audit {required_action}"

        sensitive_patterns = [DEMO_PASSWORD, "secret123", *ISSUED_TOKENS]
        for a in audits:
            for secret in sensitive_patterns:
                assert secret not in a["detail"], f"Phát hiện dữ liệu nhạy cảm trong audit id={a['id']}"

        sample = [
            {
                "id": a["id"],
                "actor_id": a["actor_id"],
                "action": a["action"],
                "entity_type": a["entity_type"],
                "entity_id": a["entity_id"],
                "detail": json.loads(a["detail"]),
                "created_at": a["created_at"],
            }
            for a in audits[:15]
        ]

    AUDIT_SAMPLE_OUT.parent.mkdir(parents=True, exist_ok=True)
    AUDIT_SAMPLE_OUT.write_text(json.dumps(sample, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
