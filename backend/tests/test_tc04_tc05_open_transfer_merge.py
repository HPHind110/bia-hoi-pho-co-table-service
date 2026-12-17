"""TC04–TC05: UC-05 Mở bàn, UC-06 Chuyển/Gộp — FR-04/05, QT-01/02/05, NFR-05."""
import json
import sqlite3
import threading

from fastapi.testclient import TestClient

from app import config


def _audit(action):
    conn = sqlite3.connect(config.DB_PATH)
    rows = conn.execute("SELECT detail FROM audit_events WHERE action = ?", (action,)).fetchall()
    conn.close()
    return [json.loads(r[0]) for r in rows]


# ---------------- TC04 ----------------
def test_tc04_mo_ban_trong(api):
    """TC04a – Mở bàn AVAILABLE: 201, Order OPEN, bàn OCCUPIED, có audit TABLE_OPEN."""
    r = api.post("W", "/api/tables/1/open", {"guest_count": 4, "note": "Khách nhóm"})
    assert r.status_code == 201
    d = r.json()["data"]
    assert d["table_status"] == "OCCUPIED"
    order = api.get("W", f"/api/orders/{d['order_id']}").json()["data"]
    assert order["status"] == "OPEN" and order["guest_count"] == 4 and order["note"] == "Khách nhóm"
    assert _audit("TABLE_OPEN")[0]["table_id"] == 1


def test_tc04_mo_ban_dang_phuc_vu(api):
    """TC04b – Mở bàn đã mở: 409 QT01_TABLE_OCCUPIED; bàn không tồn tại: 404."""
    api.open_table(1)
    r = api.post("W", "/api/tables/1/open", {"guest_count": 2})
    assert r.status_code == 409 and r.json()["error_code"] == "QT01_TABLE_OCCUPIED"
    assert api.post("W", "/api/tables/999/open", {"guest_count": 2}).status_code == 404


def test_tc04_so_khach_sai(api):
    """TC04c – Số khách 0, âm, chuỗi, số thực, thiếu: 400 VALIDATION_ERROR."""
    for body in ({"guest_count": 0}, {"guest_count": -1}, {"guest_count": "4"}, {"guest_count": 2.5}, {}):
        r = api.post("W", "/api/tables/1/open", body)
        assert r.status_code == 400 and r.json()["error_code"] == "VALIDATION_ERROR", body
    assert api.table(1)["status"] == "AVAILABLE"


def test_tc04_hai_yeu_cau_dong_thoi(api):
    """TC04d (NFR-05) – 8 yêu cầu mở cùng một bàn đồng thời: đúng 1 thành công (201), còn lại 409."""
    from app.main import app
    token = api.h("W")
    results = []
    barrier = threading.Barrier(8)

    def worker():
        with TestClient(app) as c:
            barrier.wait()
            r = c.post("/api/tables/5/open", headers=token, json={"guest_count": 2})
            results.append(r.status_code)

    threads = [threading.Thread(target=worker) for _ in range(8)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [201] + [409] * 7
    conn = sqlite3.connect(config.DB_PATH)
    n = conn.execute("SELECT COUNT(*) FROM orders WHERE table_id = 5").fetchone()[0]
    conn.close()
    assert n == 1


def test_tc04_sai_quyen(api):
    """TC04e – Thu ngân/Bếp mở bàn: 403."""
    assert api.post("C", "/api/tables/1/open", {"guest_count": 2}).status_code == 403
    assert api.post("K", "/api/tables/1/open", {"guest_count": 2}).status_code == 403


# ---------------- TC05 ----------------
def test_tc05_chuyen_ban(api):
    """TC05a – Chuyển bàn: đơn sang bàn đích AVAILABLE; nguồn AVAILABLE, đích OCCUPIED; có audit."""
    oid = api.open_table(1)
    api.add(oid, (1, 2))
    r = api.post("C", "/api/tables/transfer", {"from_table_id": 1, "to_table_id": 2})
    assert r.status_code == 200 and r.json()["data"] == {"order_id": oid, "new_table_id": 2}
    assert api.table(1)["status"] == "AVAILABLE" and api.table(1)["active_order_id"] is None
    assert api.table(2)["status"] == "OCCUPIED" and api.table(2)["active_order_id"] == oid
    assert api.get("W", f"/api/orders/{oid}").json()["data"]["table_id"] == 2
    assert _audit("TABLE_TRANSFER")[0] == {"from_table_id": 1, "to_table_id": 2}


def test_tc05_chuyen_ban_sai(api):
    """TC05b – Chuyển: cùng bàn, đích không trống, nguồn trống: 409 QT05_TRANSFER_INVALID; bàn không tồn tại: 404."""
    api.open_table(1)
    api.open_table(2)
    for body in ({"from_table_id": 1, "to_table_id": 1}, {"from_table_id": 1, "to_table_id": 2},
                 {"from_table_id": 3, "to_table_id": 4}):
        r = api.post("W", "/api/tables/transfer", body)
        assert r.status_code == 409 and r.json()["error_code"] == "QT05_TRANSFER_INVALID", body
    assert api.post("W", "/api/tables/transfer", {"from_table_id": 1, "to_table_id": 999}).status_code == 404


def test_tc05_gop_ban(api):
    """TC05c – Gộp: dòng món sang đơn đích, đánh lại batch_no từ MAX+1, cộng khách, nguồn MERGED, bàn nguồn AVAILABLE."""
    src = api.open_table(1, guests=2)
    dst = api.open_table(2, guests=3)
    api.add(dst, (8, 1))            # đích batch 1
    api.add(src, (1, 2))            # nguồn batch 1
    api.add(src, (9, 1), (5, 1))    # nguồn batch 2
    r = api.post("W", "/api/tables/merge", {"source_table_id": 1, "target_table_id": 2})
    assert r.status_code == 200 and r.json()["data"] == {"target_order_id": dst}
    d = api.get("W", f"/api/orders/{dst}").json()["data"]
    assert d["guest_count"] == 5
    assert sorted((i["menu_item_id"], i["batch_no"]) for i in d["items"]) == [(1, 2), (5, 3), (8, 1), (9, 3)]
    s = api.get("W", f"/api/orders/{src}").json()["data"]
    assert s["status"] == "MERGED" and s["items"] == []
    assert api.table(1)["status"] == "AVAILABLE"
    moved = _audit("TABLE_MERGE")[0]["moved_items"]
    assert len(moved) == 3 and all(m["old_order_id"] == src and m["new_order_id"] == dst for m in moved)


def test_tc05_gop_ban_sai_trang_thai_va_rollback(api):
    """TC05d – Gộp vào bàn trống / đơn đã chốt: 409, không ghi một phần (rollback)."""
    src = api.open_table(1)
    api.add(src, (1, 1))
    r = api.post("W", "/api/tables/merge", {"source_table_id": 1, "target_table_id": 3})
    assert r.status_code == 409 and r.json()["error_code"] == "QT05_TRANSFER_INVALID"
    dst = api.open_table(2)
    api.serve_all(dst)
    assert api.post("C", f"/api/orders/{dst}/invoice", {}).status_code == 201  # đích CHECKOUT
    r = api.post("W", "/api/tables/merge", {"source_table_id": 1, "target_table_id": 2})
    assert r.status_code == 409
    s = api.get("W", f"/api/orders/{src}").json()["data"]
    assert s["status"] == "OPEN" and len(s["items"]) == 1 and api.table(1)["status"] == "OCCUPIED"
