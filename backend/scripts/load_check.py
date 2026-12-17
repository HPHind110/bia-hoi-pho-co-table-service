"""Đo sơ bộ thời gian phản hồi với N client đồng thời (tham khảo cho NFR-01; B3 cần đo lại trên máy demo).

Chạy:  python -m scripts.load_check [BASE_URL] [SO_CLIENT] [SO_VONG]
Mỗi client: đăng nhập 1 lần, rồi lặp: GET /api/tables, GET /api/menu, GET /api/kitchen/items
(mô phỏng polling 2 giây của giao diện nhưng gọi liên tục để tạo tải cao hơn).
"""
import json
import os
import statistics
import sys
import threading
import time
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
N = int(sys.argv[2]) if len(sys.argv) > 2 else 30
ROUNDS = int(sys.argv[3]) if len(sys.argv) > 3 else 20
PW = os.environ.get("DEMO_PASSWORD", "123456")
lat, errors_ = [], []
lock = threading.Lock()


def req(method, path, token=None, body=None):
    r = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body else None)
    r.add_header("Content-Type", "application/json")
    if token:
        r.add_header("Authorization", "Bearer " + token)
    t0 = time.perf_counter()
    with urllib.request.urlopen(r, timeout=30) as resp:
        data = json.loads(resp.read())
    return time.perf_counter() - t0, data


def client(i):
    user = ("waiter_demo", "kitchen_demo", "cashier_demo")[i % 3]
    _, d = req("POST", "/api/auth/login", body={"username": user, "password": PW})
    tok = d["data"]["token"]
    paths = ["/api/menu", "/api/kitchen/items" if user == "kitchen_demo" else "/api/tables"]
    for _ in range(ROUNDS):
        for p in paths:
            try:
                dt, _ = req("GET", p, tok)
                with lock:
                    lat.append(dt)
            except Exception as e:  # noqa
                with lock:
                    errors_.append(str(e))


ts = [threading.Thread(target=client, args=(i,)) for i in range(N)]
t0 = time.perf_counter()
[t.start() for t in ts]
[t.join() for t in ts]
total = time.perf_counter() - t0
lat.sort()
print(f"Máy chủ: {BASE} | client đồng thời: {N} | yêu cầu: {len(lat)} | lỗi: {len(errors_)} | thời gian: {total:.1f}s")
if lat:
    p95 = lat[int(len(lat) * 0.95) - 1]
    print(f"Thời gian phản hồi (ms): trung bình {statistics.mean(lat)*1000:.1f} | "
          f"trung vị {statistics.median(lat)*1000:.1f} | p95 {p95*1000:.1f} | lớn nhất {lat[-1]*1000:.1f}")
    print(f"Tỷ lệ yêu cầu <= 2 giây: {sum(1 for x in lat if x <= 2) / len(lat) * 100:.1f}%")
