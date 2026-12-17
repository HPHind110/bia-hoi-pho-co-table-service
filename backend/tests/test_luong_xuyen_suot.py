"""Luồng cốt lõi xuyên suốt (FullA.docx mục 5.8.1, bước 1–7) và các quy ước chung của hợp đồng."""
import sqlite3

from app import config


def test_luong_mo_ban_den_don_ban(api):
    """E2E – Đăng nhập 4 vai trò → mở bàn → gọi 2 lượt → bếp/quầy chế biến → phục vụ → lập HĐ → thu tiền → dọn bàn."""
    oid = api.open_table(7, guests=5)                                      # 1
    api.add(oid, (2, 1), (8, 2))                                           # 2: lượt 1
    api.add(oid, (14, 1))                                                  # 2: gọi thêm lượt 2
    assert len(api.get("K", "/api/kitchen/items", params={"category": "FOOD"}).json()["data"]) == 2   # 3
    assert len(api.get("B", "/api/kitchen/items", params={"category": "DRINK"}).json()["data"]) == 1
    api.serve_all(oid)                                                     # 3, 4
    inv = api.post("C", f"/api/orders/{oid}/invoice", {"discount_amount": 0}).json()["data"]   # 5
    assert inv["total_amount"] == 120000 + 2 * 20000 + 180000
    paid = api.post("C", f"/api/invoices/{inv['id']}/pay", {"method": "TRANSFER", "amount": 340000}).json()["data"]  # 6
    assert paid["status"] == "PAID" and paid["table_status"] == "CLEANING"
    assert api.patch("W", "/api/tables/7/clean").json()["data"]["table_status"] == "AVAILABLE"   # 7
    t = api.table(7)
    assert t["status"] == "AVAILABLE" and t["active_order_id"] is None
    # Audit đủ các bước nghiệp vụ, không chứa mật khẩu/token
    conn = sqlite3.connect(config.DB_PATH)
    actions = [r[0] for r in conn.execute("SELECT action FROM audit_events ORDER BY id")]
    details = " ".join(r[0] for r in conn.execute("SELECT detail FROM audit_events"))
    conn.close()
    for a in ("TABLE_OPEN", "ORDER_ADD_ITEMS", "ITEM_STATUS", "ITEM_SERVE", "INVOICE_CREATE",
              "PAYMENT_CONFIRM", "TABLE_CLEAN"):
        assert a in actions
    assert "123456" not in details and api.tokens["W"] not in details


def test_quy_uoc_envelope_va_loi(api):
    """Quy ước – Thành công {data, message}; lỗi {error_code, message}; danh sách rỗng trả []; đường dẫn lạ 404 JSON."""
    r = api.get("K", "/api/kitchen/items")
    assert r.status_code == 200 and r.json() == {"data": [], "message": "Thành công"}
    r = api.c.get("/api/khong-ton-tai")
    assert r.status_code == 404 and set(r.json()) == {"error_code", "message"}
    r = api.c.post("/api/auth/login", content="khong-phai-json", headers={"Content-Type": "application/json"})
    assert r.status_code == 400 and r.json()["error_code"] == "VALIDATION_ERROR"


def test_ma_tran_quyen(api):
    """Ma trận quyền 5.7.1 – mỗi endpoint từ chối (403) vai trò không được phép."""
    cases = [
        ("K", "get", "/api/orders/1"), ("K", "post", "/api/orders/1/items"),
        ("C", "post", "/api/orders/1/items"), ("M", "post", "/api/orders/1/items"),
        ("C", "patch", "/api/order-items/1"), ("K", "post", "/api/order-items/1/cancel"),
        ("C", "post", "/api/order-items/1/cancel"), ("W", "get", "/api/kitchen/items"),
        ("M", "get", "/api/kitchen/items"), ("M", "patch", "/api/order-items/1/serve"),
        ("K", "post", "/api/tables/transfer"), ("M", "post", "/api/tables/merge"),
        ("M", "post", "/api/orders/1/invoice"), ("M", "post", "/api/invoices/1/pay"),
        ("C", "patch", "/api/menu/1/availability"), ("K", "post", "/api/users"),
    ]
    for who, method, url in cases:
        r = getattr(api, method)(who, url, json={}) if method != "get" else api.get(who, url)
        assert r.status_code == 403, (who, method, url, r.status_code)
    for who in ("W", "K", "C", "M"):
        assert api.get(who, "/api/menu").status_code == 200
