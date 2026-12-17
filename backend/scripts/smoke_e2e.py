"""Kiểm tra nhanh luồng cốt lõi trên máy chủ ĐANG CHẠY (dùng cho B2/B3 xác nhận kết nối).

Chạy:  python -m scripts.smoke_e2e [BASE_URL]      (mặc định http://localhost:8000)
Chỉ dùng thư viện chuẩn. Yêu cầu: database có dữ liệu mẫu, còn ít nhất 1 bàn AVAILABLE.
In ra từng bước kèm mã HTTP; thoát mã 1 nếu có bước sai.
"""
import json
import os
import sys
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("API_BASE", "http://localhost:8000")).rstrip("/")
PW = os.environ.get("DEMO_PASSWORD", "123456")
tokens = {}


def call(method, path, body=None, who=None):
    req = urllib.request.Request(BASE + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Content-Type", "application/json")
    if who:
        req.add_header("Authorization", "Bearer " + tokens[who])
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def step(name, status, expect, payload):
    ok = status == expect
    print(f"[{'OK ' if ok else 'LỖI'}] {name:<42} HTTP {status} (mong đợi {expect})")
    if not ok:
        print("      ->", payload)
        sys.exit(1)
    return payload.get("data")


for who, u in (("W", "waiter_demo"), ("K", "kitchen_demo"), ("B", "bar_demo"), ("C", "cashier_demo")):
    s, p = call("POST", "/api/auth/login", {"username": u, "password": PW})
    tokens[who] = step(f"Đăng nhập {u}", s, 200, p)["token"]

s, p = call("GET", "/api/tables?status=AVAILABLE", who="W")
table = step("Danh sách bàn trống", s, 200, p)[0]
s, p = call("POST", f"/api/tables/{table['id']}/open", {"guest_count": 3, "note": "smoke test"}, "W")
oid = step(f"Mở bàn {table['code']}", s, 201, p)["order_id"]
s, p = call("POST", f"/api/orders/{oid}/items",
            {"items": [{"menu_item_id": 1, "quantity": 2}, {"menu_item_id": 8, "quantity": 1}]}, "W")
items = step("Gọi món (1 đồ uống + 1 đồ ăn)", s, 201, p)["created_items"]
for it in items:
    who = "B" if it["category"] == "DRINK" else "K"
    for st in ("PREPARING", "READY"):
        s, p = call("PATCH", f"/api/order-items/{it['id']}/status", {"status": st}, who)
        step(f"{'Quầy' if who == 'B' else 'Bếp'} -> {st} ({it['name']})", s, 200, p)
    s, p = call("PATCH", f"/api/order-items/{it['id']}/serve", who="W")
    step(f"Phục vụ {it['name']}", s, 200, p)
s, p = call("POST", f"/api/orders/{oid}/invoice", {"discount_amount": 0}, "C")
inv = step("Lập hóa đơn", s, 201, p)
s, p = call("POST", f"/api/invoices/{inv['id']}/pay", {"method": "CASH", "amount": inv["total_amount"]}, "C")
step(f"Thanh toán {inv['total_amount']:,}đ", s, 200, p)
s, p = call("PATCH", f"/api/tables/{table['id']}/clean", who="W")
step("Dọn bàn -> AVAILABLE", s, 200, p)
print("\nHoàn tất luồng cốt lõi trên", BASE)
