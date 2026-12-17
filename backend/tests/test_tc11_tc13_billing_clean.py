"""TC11–TC13: UC-12 Lập hóa đơn, UC-13 Thanh toán, UC-14 Dọn bàn — FR-06/13/14, QT-06/07/08, NFR-05."""
import sqlite3
import threading

from fastapi.testclient import TestClient

from app import config


def _prepare(api, table_id=1):
    """Đơn có 2 món SERVED (3×15.000 + 1×150.000 = 195.000) và 1 món CANCELLED."""
    oid = api.open_table(table_id)
    items = api.add(oid, (1, 3), (13, 1), (9, 2))["created_items"]
    api.post("W", f"/api/order-items/{items[2]['id']}/cancel")
    api.serve_all(oid)
    return oid


# ---------------- TC11 ----------------
def test_tc11_tong_tien_dung(api):
    """TC11a – Tổng chỉ tính SERVED, giảm giá hợp lệ; Invoice UNPAID, Order CHECKOUT, Table WAITING_PAYMENT."""
    oid = _prepare(api)
    r = api.post("C", f"/api/orders/{oid}/invoice", {"discount_amount": 15000})
    assert r.status_code == 201
    inv = r.json()["data"]
    assert (inv["subtotal"], inv["discount_amount"], inv["total_amount"]) == (195000, 15000, 180000)
    assert inv["status"] == "UNPAID" and inv["payment"] is None and inv["table_id"] == 1
    assert inv["invoice_code"].startswith("HD-") and inv["cashier_id"] == 6
    assert sorted(i["menu_item_id"] for i in inv["items"]) == [1, 13]  # chỉ SERVED
    assert api.get("C", f"/api/orders/{oid}").json()["data"]["status"] == "CHECKOUT"
    t = api.table(1)
    assert t["status"] == "WAITING_PAYMENT" and t["invoice_id"] == inv["id"]


def test_tc11_con_mon_chua_ket_thuc(api):
    """TC11b – Còn món PENDING/PREPARING/READY: 409 QT06_INVOICE_BLOCKED, không đổi trạng thái."""
    oid = api.open_table(1)
    api.add(oid, (1, 1))
    r = api.post("C", f"/api/orders/{oid}/invoice", {})
    assert r.status_code == 409 and r.json()["error_code"] == "QT06_INVOICE_BLOCKED"
    assert api.table(1)["status"] == "OCCUPIED"


def test_tc11_giam_gia_sai(api):
    """TC11c – Giảm giá âm hoặc lớn hơn tạm tính: 400."""
    oid = _prepare(api)
    assert api.post("C", f"/api/orders/{oid}/invoice", {"discount_amount": -1}).status_code == 400
    r = api.post("C", f"/api/orders/{oid}/invoice", {"discount_amount": 195001})
    assert r.status_code == 400 and r.json()["error_code"] == "VALIDATION_ERROR"


def test_tc11_khong_hoa_don_trung(api):
    """TC11d – Lập hóa đơn lần 2: 409 QT06_INVOICE_BLOCKED; QL xem được hóa đơn; PV lập hóa đơn: 403."""
    oid = _prepare(api)
    assert api.post("W", f"/api/orders/{oid}/invoice", {}).status_code == 403
    inv = api.post("C", f"/api/orders/{oid}/invoice").json()["data"]  # không body -> giảm giá 0
    assert inv["total_amount"] == 195000
    r = api.post("C", f"/api/orders/{oid}/invoice", {})
    assert r.status_code == 409 and r.json()["error_code"] == "QT06_INVOICE_BLOCKED"
    assert api.get("M", f"/api/invoices/{inv['id']}").status_code == 200
    assert api.get("W", f"/api/invoices/{inv['id']}").status_code == 403
    assert api.get("C", "/api/invoices/999").status_code == 404


# ---------------- TC12 ----------------
def test_tc12_thu_du(api):
    """TC12a – Thu đúng tổng: Payment tạo; Invoice/Order PAID; bàn CLEANING; payment trong InvoiceDetail."""
    oid = _prepare(api)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]
    r = api.post("C", f"/api/invoices/{inv['id']}/pay", {"method": "CASH", "amount": 195000})
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["status"] == "PAID" and d["table_status"] == "CLEANING"
    assert d["payment"]["method"] == "CASH" and d["payment"]["amount"] == 195000 and d["payment"]["confirmed_by"] == 6
    assert api.get("C", f"/api/orders/{oid}").json()["data"]["status"] == "PAID"
    t = api.table(1)
    assert t["status"] == "CLEANING" and t["active_order_id"] is None


def test_tc12_sai_tien_va_thu_lap(api):
    """TC12b – Sai số tiền: 409 QT08_PAYMENT_MISMATCH (không đổi gì); thu lặp: 409 QT08_ALREADY_PAID; method sai: 400."""
    oid = _prepare(api)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]
    url = f"/api/invoices/{inv['id']}/pay"
    r = api.post("C", url, {"method": "CASH", "amount": 100000})
    assert r.status_code == 409 and r.json()["error_code"] == "QT08_PAYMENT_MISMATCH"
    assert api.get("C", f"/api/invoices/{inv['id']}").json()["data"]["status"] == "UNPAID"
    assert api.table(1)["status"] == "WAITING_PAYMENT"
    assert api.post("C", url, {"method": "CARD", "amount": 195000}).status_code == 400
    assert api.post("C", url, {"method": "TRANSFER", "amount": 195000}).status_code == 200
    r = api.post("C", url, {"method": "TRANSFER", "amount": 195000})
    assert r.status_code == 409 and r.json()["error_code"] == "QT08_ALREADY_PAID"


def test_tc12_thu_dong_thoi_chi_mot_lan(api):
    """TC12c (NFR-05) – 6 yêu cầu thanh toán đồng thời: đúng 1 thành công, chỉ 1 bản ghi payments."""
    from app.main import app
    oid = _prepare(api)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]
    h = api.h("C")
    codes = []
    barrier = threading.Barrier(6)

    def worker():
        with TestClient(app) as c:
            barrier.wait()
            codes.append(c.post(f"/api/invoices/{inv['id']}/pay", headers=h,
                                json={"method": "CASH", "amount": 195000}).status_code)

    ts = [threading.Thread(target=worker) for _ in range(6)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert sorted(codes) == [200] + [409] * 5
    conn = sqlite3.connect(config.DB_PATH)
    assert conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 1
    conn.close()


def test_tc12_rollback_khi_loi_giua_giao_dich(api, monkeypatch):
    """TC12d (NFR-05) – Lỗi xảy ra sau khi đã insert Payment: ROLLBACK toàn bộ (không payment, hóa đơn UNPAID, bàn WAITING_PAYMENT)."""
    from app.repositories.order_repository import OrderRepository
    oid = _prepare(api)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]

    original = OrderRepository.close

    def boom(self, *a, **k):
        raise RuntimeError("Lỗi giả lập giữa giao dịch")
    monkeypatch.setattr(OrderRepository, "close", boom)
    from app.main import app
    with TestClient(app, raise_server_exceptions=False) as c:  # nhận phản hồi 500 như client thật
        r = c.post(f"/api/invoices/{inv['id']}/pay", headers=api.h("C"), json={"method": "CASH", "amount": 195000})
    assert r.status_code == 500 and r.json()["error_code"] == "INTERNAL_ERROR"
    assert "Traceback" not in r.text
    monkeypatch.setattr(OrderRepository, "close", original)
    conn = sqlite3.connect(config.DB_PATH)
    assert conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 0
    assert conn.execute("SELECT status FROM invoices").fetchone()[0] == "UNPAID"
    assert conn.execute("SELECT COUNT(*) FROM audit_events WHERE action='PAYMENT_CONFIRM'").fetchone()[0] == 0
    conn.close()
    assert api.table(1)["status"] == "WAITING_PAYMENT"


def test_tc12_hoa_don_0_dong(api):
    """TC12e – Đơn không có món tính tiền: hóa đơn 0đ, xác nhận thu 0đ được chấp nhận (QT-08)."""
    oid = api.open_table(1)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]
    assert inv["total_amount"] == 0
    r = api.post("C", f"/api/invoices/{inv['id']}/pay", {"method": "CASH", "amount": 0})
    assert r.status_code == 200 and r.json()["data"]["status"] == "PAID"


# ---------------- TC13 ----------------
def test_tc13_don_ban(api):
    """TC13a – CLEANING -> AVAILABLE; bàn mở được lượt mới."""
    oid = _prepare(api)
    inv = api.post("C", f"/api/orders/{oid}/invoice", {}).json()["data"]
    api.post("C", f"/api/invoices/{inv['id']}/pay", {"method": "CASH", "amount": inv["total_amount"]})
    assert api.post("W", "/api/tables/1/open", {"guest_count": 2}).json()["error_code"] == "QT01_TABLE_OCCUPIED"
    r = api.patch("W", "/api/tables/1/clean")
    assert r.status_code == 200 and r.json()["data"] == {"table_status": "AVAILABLE"}
    assert api.post("W", "/api/tables/1/open", {"guest_count": 2}).status_code == 201


def test_tc13_tu_choi_don_khi_chua_thu(api):
    """TC13b – Dọn bàn OCCUPIED / WAITING_PAYMENT / AVAILABLE: 409 QT01_TABLE_NOT_CLEANING; Thu ngân dọn: 403."""
    oid = _prepare(api)
    r = api.patch("W", "/api/tables/1/clean")
    assert r.status_code == 409 and r.json()["error_code"] == "QT01_TABLE_NOT_CLEANING"
    api.post("C", f"/api/orders/{oid}/invoice", {})
    assert api.patch("W", "/api/tables/1/clean").status_code == 409
    assert api.patch("W", "/api/tables/2/clean").status_code == 409
    assert api.patch("C", "/api/tables/1/clean").status_code == 403
