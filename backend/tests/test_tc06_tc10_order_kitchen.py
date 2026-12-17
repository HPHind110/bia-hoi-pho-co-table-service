"""TC06–TC10: UC-07 Gọi món, UC-08 Sửa/hủy, UC-09 Chế biến, UC-10 Phục vụ, UC-11 Hết món.
FR-07..FR-12, QT-02/03/04/06/07/10."""
import sqlite3

from app import config


def _set_price(menu_id, price):
    conn = sqlite3.connect(config.DB_PATH)
    conn.execute("UPDATE menu_items SET price = ? WHERE id = ?", (price, menu_id))
    conn.commit()
    conn.close()


# ---------------- TC06: gọi món ----------------
def test_tc06_hai_batch_va_gia_co_dinh(api):
    """TC06a – Hai lượt gọi -> batch 1, 2; đổi giá thực đơn sau khi gọi không làm đổi unit_price (QT-07)."""
    oid = api.open_table(1)
    b1 = api.add(oid, (1, 3), (8, 1))
    assert b1["batch_no"] == 1 and [i["unit_price"] for i in b1["created_items"]] == [15000, 20000]
    _set_price(1, 99000)
    b2 = api.add(oid, (1, 1))
    assert b2["batch_no"] == 2 and b2["created_items"][0]["unit_price"] == 99000
    items = api.get("W", f"/api/orders/{oid}").json()["data"]["items"]
    assert [(i["batch_no"], i["unit_price"], i["status"]) for i in items] == [
        (1, 15000, "PENDING"), (1, 20000, "PENDING"), (2, 99000, "PENDING")]


def test_tc06_mon_het_chan_ca_batch(api):
    """TC06b – Một món tạm hết trong batch: 409 QT10_MENU_UNAVAILABLE, không lưu dòng nào."""
    oid = api.open_table(1)
    assert api.patch("K", "/api/menu/13/availability", {"is_available": False}).status_code == 200
    r = api.post("W", f"/api/orders/{oid}/items",
                 {"items": [{"menu_item_id": 1, "quantity": 1}, {"menu_item_id": 13, "quantity": 1}]})
    assert r.status_code == 409 and r.json()["error_code"] == "QT10_MENU_UNAVAILABLE"
    assert api.get("W", f"/api/orders/{oid}").json()["data"]["items"] == []


def test_tc06_so_luong_sai(api):
    """TC06c – Danh sách rỗng, số lượng 0/âm/chuỗi: 400; món không tồn tại: 404."""
    oid = api.open_table(1)
    for items in ([], [{"menu_item_id": 1, "quantity": 0}], [{"menu_item_id": 1, "quantity": -2}],
                  [{"menu_item_id": 1, "quantity": "2"}]):
        r = api.post("W", f"/api/orders/{oid}/items", {"items": items})
        assert r.status_code == 400, items
    r = api.post("W", f"/api/orders/{oid}/items", {"items": [{"menu_item_id": 999, "quantity": 1}]})
    assert r.status_code == 404


def test_tc06_don_checkout_khong_goi_them(api):
    """TC06d – Đơn đã lập hóa đơn (CHECKOUT): gọi thêm bị 409 QT02_ORDER_LOCKED."""
    oid = api.open_table(1)
    api.add(oid, (1, 1))
    api.serve_all(oid)
    assert api.post("C", f"/api/orders/{oid}/invoice", {}).status_code == 201
    r = api.post("W", f"/api/orders/{oid}/items", {"items": [{"menu_item_id": 1, "quantity": 1}]})
    assert r.status_code == 409 and r.json()["error_code"] == "QT02_ORDER_LOCKED"


def test_tc06_khong_nhan_unit_price_tu_client(api):
    """TC06e – Client gửi unit_price giả: bị bỏ qua, giá lấy từ CSDL."""
    oid = api.open_table(1)
    r = api.post("W", f"/api/orders/{oid}/items",
                 {"items": [{"menu_item_id": 14, "quantity": 1, "unit_price": 1}]})
    assert r.json()["data"]["created_items"][0]["unit_price"] == 180000


# ---------------- TC07: sửa / hủy ----------------
def test_tc07_sua_va_huy_pending(api):
    """TC07a – PV sửa số lượng + ghi chú dòng PENDING (giữ unit_price) và hủy dòng PENDING."""
    oid = api.open_table(1)
    a, b = api.add(oid, (1, 2), (8, 1))["created_items"]
    r = api.patch("W", f"/api/order-items/{a['id']}", {"quantity": 5, "note": "Ít đá"})
    assert r.status_code == 200
    d = r.json()["data"]
    assert (d["quantity"], d["note"], d["unit_price"]) == (5, "Ít đá", 15000)
    r = api.post("W", f"/api/order-items/{b['id']}/cancel")
    assert r.status_code == 200 and r.json()["data"]["status"] == "CANCELLED"
    assert r.json()["data"]["approved_by"] is None


def test_tc07_pv_huy_mon_dang_lam_bi_chan(api):
    """TC07b – PV hủy/sửa món PREPARING: 403 QT03_APPROVAL_REQUIRED / 409 QT03_ITEM_LOCKED."""
    oid = api.open_table(1)
    it = api.add(oid, (13, 1))["created_items"][0]
    api.patch("K", f"/api/order-items/{it['id']}/status", {"status": "PREPARING"})
    r = api.post("W", f"/api/order-items/{it['id']}/cancel", {"reason": "khách đổi ý"})
    assert r.status_code == 403 and r.json()["error_code"] == "QT03_APPROVAL_REQUIRED"
    r = api.patch("W", f"/api/order-items/{it['id']}", {"quantity": 2})
    assert r.status_code == 409 and r.json()["error_code"] == "QT03_ITEM_LOCKED"


def test_tc07_ql_duyet_huy_ngoai_le(api):
    """TC07c – QL hủy món READY: thiếu lý do -> 400; có lý do -> CANCELLED, approved_by = id QL."""
    oid = api.open_table(1)
    it = api.add(oid, (13, 1))["created_items"][0]
    api.patch("K", f"/api/order-items/{it['id']}/status", {"status": "PREPARING"})
    api.patch("K", f"/api/order-items/{it['id']}/status", {"status": "READY"})
    assert api.post("M", f"/api/order-items/{it['id']}/cancel", {}).status_code == 400
    r = api.post("M", f"/api/order-items/{it['id']}/cancel", {"reason": "Khách đợi lâu, bỏ món"})
    d = r.json()["data"]
    assert r.status_code == 200 and d["status"] == "CANCELLED"
    assert d["approved_by"] == 1 and d["cancel_reason"] == "Khách đợi lâu, bỏ món"


def test_tc07_khong_sua_huy_trang_thai_cuoi_va_don_da_chot(api):
    """TC07d – Dòng SERVED/CANCELLED hoặc đơn đã chốt: sửa/hủy -> 409 QT03_ITEM_LOCKED."""
    oid = api.open_table(1)
    a, b = api.add(oid, (1, 1), (8, 1))["created_items"]
    api.post("W", f"/api/order-items/{b['id']}/cancel")
    api.serve_all(oid)
    for url, body in ((f"/api/order-items/{a['id']}/cancel", None), (f"/api/order-items/{b['id']}/cancel", None)):
        r = api.post("M", url, body)
        assert r.status_code == 409 and r.json()["error_code"] == "QT03_ITEM_LOCKED"
    assert api.patch("W", f"/api/order-items/{a['id']}", {"quantity": 3}).status_code == 409
    api.post("C", f"/api/orders/{oid}/invoice", {})
    assert api.patch("W", f"/api/order-items/{a['id']}", {"quantity": 3}).json()["error_code"] == "QT03_ITEM_LOCKED"


def test_tc07_sua_so_luong_khong_duong(api):
    """TC07e – Sửa số lượng 0: 400."""
    oid = api.open_table(1)
    it = api.add(oid, (1, 1))["created_items"][0]
    assert api.patch("W", f"/api/order-items/{it['id']}", {"quantity": 0}).status_code == 400


# ---------------- TC08: bếp / quầy ----------------
def test_tc08_phan_luong_food_drink(api):
    """TC08a – Hàng đợi FOOD chỉ có đồ ăn, DRINK chỉ có đồ uống; kèm table_code; created_at tăng dần (QT-04)."""
    oid = api.open_table(1)
    api.add(oid, (1, 2), (8, 1), (13, 1))
    food = api.get("K", "/api/kitchen/items", params={"category": "FOOD"}).json()["data"]
    drink = api.get("B", "/api/kitchen/items", params={"category": "DRINK"}).json()["data"]
    assert [i["menu_item_id"] for i in food] == [8, 13] and all(i["category"] == "FOOD" for i in food)
    assert [i["menu_item_id"] for i in drink] == [1] and drink[0]["table_code"] == "T1-01"
    assert len(api.get("K", "/api/kitchen/items").json()["data"]) == 3


def test_tc08_chuyen_trang_thai_dung_thu_tu(api):
    """TC08b – PENDING -> PREPARING -> READY; nhảy PENDING -> READY, lùi, lặp: 409 QT04_INVALID_TRANSITION."""
    oid = api.open_table(1)
    it = api.add(oid, (8, 1))["created_items"][0]
    url = f"/api/order-items/{it['id']}/status"
    r = api.patch("K", url, {"status": "READY"})
    assert r.status_code == 409 and r.json()["error_code"] == "QT04_INVALID_TRANSITION"
    assert api.patch("K", url, {"status": "PREPARING"}).json()["data"]["status"] == "PREPARING"
    assert api.patch("K", url, {"status": "PREPARING"}).status_code == 409
    assert api.patch("K", url, {"status": "READY"}).json()["data"]["status"] == "READY"
    # rời hàng đợi khi READY
    assert api.get("K", "/api/kitchen/items").json()["data"] == []
    assert api.patch("K", url, {"status": "SERVED"}).status_code == 400  # ngoài miền PREPARING|READY


def test_tc08_sai_quyen_va_tham_so(api):
    """TC08c – PV cập nhật chế biến: 403; category sai: 400."""
    oid = api.open_table(1)
    it = api.add(oid, (8, 1))["created_items"][0]
    assert api.patch("W", f"/api/order-items/{it['id']}/status", {"status": "PREPARING"}).status_code == 403
    assert api.get("K", "/api/kitchen/items", params={"category": "XYZ"}).status_code == 400


# ---------------- TC09: phục vụ ----------------
def test_tc09_ready_sang_served(api):
    """TC09a – READY -> SERVED, lưu served_at; subtotal_served cập nhật."""
    oid = api.open_table(1)
    it = api.add(oid, (8, 2))["created_items"][0]
    api.patch("K", f"/api/order-items/{it['id']}/status", {"status": "PREPARING"})
    api.patch("K", f"/api/order-items/{it['id']}/status", {"status": "READY"})
    r = api.patch("W", f"/api/order-items/{it['id']}/serve")
    d = r.json()["data"]
    assert r.status_code == 200 and d["status"] == "SERVED" and d["served_at"].endswith("Z")
    assert api.get("W", f"/api/orders/{oid}").json()["data"]["subtotal_served"] == 40000


def test_tc09_chua_ready_bi_chan(api):
    """TC09b – Xác nhận phục vụ món PENDING/PREPARING: 409; Bếp gọi serve: 403."""
    oid = api.open_table(1)
    it = api.add(oid, (8, 1))["created_items"][0]
    r = api.patch("W", f"/api/order-items/{it['id']}/serve")
    assert r.status_code == 409 and r.json()["error_code"] == "QT04_INVALID_TRANSITION"
    assert api.patch("K", f"/api/order-items/{it['id']}/serve").status_code == 403


# ---------------- TC10: hết món ----------------
def test_tc10_het_mon_khong_goi_moi_khong_mat_mon_da_goi(api):
    """TC10 – Báo hết: món vẫn hiển thị (is_available=false), không gọi mới được, dòng đã gọi giữ nguyên; mở bán lại gọi được."""
    oid = api.open_table(1)
    it = api.add(oid, (13, 1))["created_items"][0]
    r = api.patch("M", "/api/menu/13/availability", {"is_available": False})
    assert r.status_code == 200 and r.json()["data"]["is_available"] is False
    menu = api.get("W", "/api/menu").json()["data"]
    assert next(m for m in menu if m["id"] == 13)["is_available"] is False
    assert all(m["is_available"] for m in api.get("W", "/api/menu", params={"available": "true"}).json()["data"])
    r = api.post("W", f"/api/orders/{oid}/items", {"items": [{"menu_item_id": 13, "quantity": 1}]})
    assert r.status_code == 409 and r.json()["error_code"] == "QT10_MENU_UNAVAILABLE"
    items = api.get("W", f"/api/orders/{oid}").json()["data"]["items"]
    assert [i["id"] for i in items] == [it["id"]] and items[0]["status"] == "PENDING"
    api.patch("K", "/api/menu/13/availability", {"is_available": True})
    assert api.post("W", f"/api/orders/{oid}/items", {"items": [{"menu_item_id": 13, "quantity": 1}]}).status_code == 201
    assert api.patch("W", "/api/menu/13/availability", {"is_available": False}).status_code == 403
    assert api.patch("K", "/api/menu/999/availability", {"is_available": False}).status_code == 404
