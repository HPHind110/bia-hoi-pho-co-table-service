"""Run only against the isolated loopback server created by run_phase1.py."""
import json
import os
import sqlite3
import sys
from pathlib import Path

import httpx

url = sys.argv[1]
assert url.startswith("http://127.0.0.1:") and os.environ["PHASE1_URL"] == url
db = Path(os.environ["B3_DB_PATH"]).resolve(strict=True)
assert db.name == "test.db" and db.parent.name.startswith("phase1-")
conn = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)
assert conn.execute("SELECT count(*) FROM orders").fetchone()[0] == 0
client = httpx.Client(base_url=url + "/api/", timeout=10)
tokens = {}


def call(role, method, path, body=None, status=200):
    headers = {"Authorization": "Bearer " + tokens[role]} if role else {}
    r = client.request(method, path, json=body, headers=headers)
    assert r.status_code == status, (method, path, r.status_code, r.json().get("error_code"))
    return r.json().get("data") if status < 400 else r.json()["error_code"]


def login(name, password="123456", status=200):
    return call(None, "POST", "auth/login", {"username": name + "_demo", "password": password}, status)


def open_table(t, guests=2):
    return call("w", "POST", f"tables/{t}/open", {"guest_count": guests}, 201)["order_id"]


def add(o, *ids, status=201):
    return call("w", "POST", f"orders/{o}/items",
                {"items": [{"menu_item_id": m, "quantity": 1} for m in ids]}, status)


def step(role, item, state):
    call(role, "PATCH", f"order-items/{item}/status", {"status": state})


assert login("waiter", "wrong", 401) == "AUTH_INVALID_CREDENTIALS"
for name in ("waiter", "manager", "cashier", "kitchen", "bar"):
    result = login(name)
    tokens[name[0]] = result["token"]
    if name == "manager":
        manager = result["user"]["id"]
tables = call("w", "GET", "tables")
assert len(tables) == 25 and sum(t["capacity"] for t in tables) == 150
assert [t["code"] for t in sorted(tables, key=lambda t: t["id"])][:4] == [f"T1-0{i}" for i in range(1, 5)]
o = open_table(1, 4)
beer, nuts, tofu = [i["id"] for i in add(o, 1, 8, 9)["created_items"]]
call("w", "PATCH", f"order-items/{beer}", {"quantity": 4})
for role, item in (("b", beer), ("k", nuts), ("k", tofu)):
    step(role, item, "PREPARING")
    if item != tofu:
        step(role, item, "READY")
for item in (beer, nuts):
    call("w", "PATCH", f"order-items/{item}/serve")
assert call("c", "POST", f"orders/{o}/invoice", {}, 409) == "QT06_INVOICE_BLOCKED"
cancel = f"order-items/{tofu}/cancel"
assert call("w", "POST", cancel, {}, 403) == "QT03_APPROVAL_REQUIRED"
call("m", "POST", cancel, {"reason": "  "}, 400)
reason = "Khách không chờ được"
item = call("m", "POST", cancel, {"reason": reason})
assert item["approved_by"] == manager and item["cancel_reason"] == reason
actor, detail = conn.execute("SELECT actor_id, detail FROM audit_events WHERE action='ITEM_CANCEL' AND entity_id=?", (tofu,)).fetchone()
audit = json.loads(detail)
assert actor == audit["approved_by"] == manager and audit["reason"] == reason
invoice = call("c", "POST", f"orders/{o}/invoice", {"discount_amount": 10000}, 201)
assert (invoice["subtotal"], invoice["discount_amount"], invoice["total_amount"]) == (80000, 10000, 70000)
pay = "invoices/{}/pay".format(invoice["id"])
assert call("c", "POST", pay, {"method": "CASH", "amount": 80000}, 409) == "QT08_PAYMENT_MISMATCH"
paid = call("c", "POST", pay, {"method": "TRANSFER", "amount": 70000})
assert paid["payment"]["amount"] == 70000 and len(paid["items"]) == 2
assert conn.execute("SELECT count(*) FROM payments WHERE invoice_id=?", (invoice["id"],)).fetchone()[0] == 1
call("w", "PATCH", "tables/1/clean")
assert next(t for t in call("w", "GET", "tables") if t["id"] == 1)["status"] == "AVAILABLE"
print("S1 PASS | T1-01 | 409 blocked | cancel audit | 80000 - 10000 = 70000 | wrong amount 409 | 1 payment | AVAILABLE")
src, dst = open_table(2), open_table(3)
add(src, 1)
add(dst, 8)
call("w", "POST", "tables/transfer", {"from_table_id": 2, "to_table_id": 4})
assert call("w", "GET", f"orders/{src}")["table_id"] == 4
call("w", "POST", "tables/merge", {"source_table_id": 4, "target_table_id": 3})
merged = call("w", "GET", f"orders/{dst}")
assert merged["guest_count"] == 4 and merged["table_id"] == 3
assert sorted((i["menu_item_id"], i["batch_no"]) for i in merged["items"]) == [(1, 2), (8, 1)]
assert sum(i["quantity"]*i["unit_price"] for i in merged["items"]) == 35000
assert conn.execute("SELECT status, merged_into_order_id FROM orders WHERE id=?", (src,)).fetchone() == ("MERGED", dst)
assert conn.execute("SELECT action, entity_id FROM audit_events WHERE action IN ('TABLE_TRANSFER','TABLE_MERGE') ORDER BY id").fetchall() == [("TABLE_TRANSFER", src), ("TABLE_MERGE", dst)]
print("S2 PASS | T1-02 -> T1-04 -> T1-03 | 4 guests | batches 1,2 | ordered 35000 | MERGED | transfer + merge audit")
call("k", "PATCH", "menu/8/availability", {"is_available": False})
assert add(dst, 8, status=409) == "QT10_MENU_UNAVAILABLE"
assert call("w", "GET", f"orders/{dst}")["items"] == merged["items"]
call("k", "PATCH", "menu/8/availability", {"is_available": True})
assert add(dst, 8)["batch_no"] == 3
print("S3 PASS | existing rows unchanged | new order 409 | reopened")
call("w", "GET", "users", status=403)
uid = next(u["id"] for u in call("m", "GET", "users") if u["username"] == "waiter_demo")
call("m", "PATCH", f"users/{uid}", {"is_active": False})
assert call("w", "GET", "tables", status=403) == "AUTH_ACCOUNT_LOCKED"
call("c", "POST", "auth/logout")
call("c", "GET", "tables", status=401)
print("S4 PASS | wrong login 401 | wrong role 403 | live lock 403 | logout -> old token 401")
client.close()
conn.close()
