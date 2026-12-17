"""Đo thực tế các yêu cầu phi chức năng NFR-01 và NFR-02 trên máy demo (B3).

- NFR-01: Thời gian phản hồi các thao tác chính <= 2 giây với 30 thiết bị truy cập đồng thời.
  + Bài đo 1: 30 client đồng thời đọc/polling (1.200 yêu cầu).
  + Bài đo 2: 30 client đồng thời hỗn hợp (15 client thao tác ghi toàn quy trình trên 15 bàn
    tách biệt + 15 client polling liên tục).
- NFR-02: Độ trễ đồng bộ trạng thái giữa các vai trò <= 3 giây (với cơ chế polling 2 giây).
  + Mô phỏng chu kỳ polling 2.0 giây với độ lệch pha ngẫu nhiên [0, 2.0s) qua HTTP thật.

Chạy: python benchmark_nfr.py [BASE_URL]
"""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import platform
import random
import sqlite3
import statistics
import sys
import threading
import time

import fastapi
import httpx
import uvicorn

BASE_URL = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("B3_BASE_URL", "http://127.0.0.1:8000")).rstrip("/")
DEMO_PASSWORD = os.environ.get("DEMO_PASSWORD", "123456")
ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = Path(os.environ.get("B3_EVIDENCE_DIR", str(ROOT_DIR / "b3_deliverables" / "MinhChung_KiemThu")))
OUT_DIR.mkdir(parents=True, exist_ok=True)


def get_system_info() -> str:
    ram_gb = "N/A"
    try:
        import ctypes

        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        mem = MEMORYSTATUSEX()
        mem.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem))
        ram_gb = f"{mem.ullTotalPhys / (1024 ** 3):.1f} GB"
    except Exception:
        pass

    return (
        f"OS: {platform.platform()} | CPU: {platform.processor() or platform.machine()} "
        f"({os.cpu_count()} logical cores) | RAM: {ram_gb}\n"
        f"Python: {platform.python_version()} | FastAPI: {fastapi.__version__} | "
        f"Uvicorn: {uvicorn.__version__} | SQLite: {sqlite3.sqlite_version}"
    )


def summarize(lat_sec: list[float]) -> dict:
    s = sorted(lat_sec)
    n = len(s)
    p95 = s[max(0, int(n * 0.95) - 1)]
    p99 = s[max(0, int(n * 0.99) - 1)]
    le_2s = sum(1 for x in s if x <= 2.0) / n * 100.0
    return {
        "count": n,
        "avg_ms": statistics.mean(s) * 1000,
        "med_ms": statistics.median(s) * 1000,
        "p95_ms": p95 * 1000,
        "p99_ms": p99 * 1000,
        "max_ms": s[-1] * 1000,
        "le_2s_pct": le_2s,
    }


def login(client: httpx.Client, username: str) -> str:
    r = client.post("/api/auth/login", json={"username": username, "password": DEMO_PASSWORD})
    r.raise_for_status()
    return r.json()["data"]["token"]


def run_nfr01_read_only() -> str:
    n_clients = 30
    rounds = 20
    lat: list[float] = []
    errors: list[str] = []
    lock = threading.Lock()

    def worker(idx: int):
        uname = ("waiter_demo", "kitchen_demo", "cashier_demo")[idx % 3]
        with httpx.Client(base_url=BASE_URL, timeout=15.0) as c:
            tok = login(c, uname)
            headers = {"Authorization": f"Bearer {tok}"}
            paths = ["/api/menu", "/api/kitchen/items" if uname == "kitchen_demo" else "/api/tables"]
            for _ in range(rounds):
                for p in paths:
                    t0 = time.perf_counter()
                    try:
                        r = c.get(p, headers=headers)
                        dt = time.perf_counter() - t0
                        if r.status_code != 200:
                            raise RuntimeError(f"HTTP {r.status_code}: {r.text}")
                        with lock:
                            lat.append(dt)
                    except Exception as exc:
                        with lock:
                            errors.append(f"{p}: {exc}")

    t_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=n_clients) as pool:
        list(pool.map(worker, range(n_clients)))
    elapsed = time.perf_counter() - t_start
    st = summarize(lat)
    return (
        f"[Bài đo 1 — Tải đọc/polling 30 client đồng thời (20 vòng)]\n"
        f"Máy chủ: {BASE_URL} | Số client: {n_clients} | Yêu cầu thành công: {st['count']} | Lỗi: {len(errors)} | Tổng thời gian: {elapsed:.2f}s\n"
        f"Độ trễ (ms): Trung bình {st['avg_ms']:.1f} | Trung vị {st['med_ms']:.1f} | "
        f"p95 {st['p95_ms']:.1f} | p99 {st['p99_ms']:.1f} | Lớn nhất {st['max_ms']:.1f}\n"
        f"Tỷ lệ yêu cầu <= 2.000 ms (NFR-01): {st['le_2s_pct']:.2f}%"
    )


def run_nfr01_mixed_read_write() -> str:
    with httpx.Client(base_url=BASE_URL, timeout=15.0) as c:
        tok_w = login(c, "waiter_demo")
        tok_k = login(c, "kitchen_demo")
        tok_b = login(c, "bar_demo")
        tok_c = login(c, "cashier_demo")
        avail_tables = c.get("/api/tables?status=AVAILABLE", headers={"Authorization": f"Bearer {tok_w}"}).json()["data"]

    if len(avail_tables) < 15:
        raise RuntimeError(f"Cần ít nhất 15 bàn AVAILABLE để đo hỗn hợp, hiện có {len(avail_tables)}")

    write_lat: list[float] = []
    read_lat: list[float] = []
    errors: list[str] = []
    lock = threading.Lock()
    stop_readers = threading.Event()

    def timed_req(client: httpx.Client, method: str, path: str, tok: str, bucket: list[float], body=None):
        t0 = time.perf_counter()
        r = client.request(method, path, headers={"Authorization": f"Bearer {tok}"}, json=body)
        dt = time.perf_counter() - t0
        if r.status_code not in (200, 201):
            raise RuntimeError(f"{method} {path} -> {r.status_code} {r.text}")
        with lock:
            bucket.append(dt)
        return r.json()["data"]

    def write_worker(idx: int):
        tbl = avail_tables[idx]
        with httpx.Client(base_url=BASE_URL, timeout=15.0) as c:
            try:
                opened = timed_req(c, "POST", f"/api/tables/{tbl['id']}/open", tok_w, write_lat, {"guest_count": 4})
                oid = opened["order_id"]
                added = timed_req(
                    c,
                    "POST",
                    f"/api/orders/{oid}/items",
                    tok_w,
                    write_lat,
                    {"items": [{"menu_item_id": 1, "quantity": 2}, {"menu_item_id": 8, "quantity": 1}]},
                )
                for it in added["created_items"]:
                    cook_tok = tok_b if it["category"] == "DRINK" else tok_k
                    timed_req(c, "PATCH", f"/api/order-items/{it['id']}/status", cook_tok, write_lat, {"status": "PREPARING"})
                    timed_req(c, "PATCH", f"/api/order-items/{it['id']}/status", cook_tok, write_lat, {"status": "READY"})
                    timed_req(c, "PATCH", f"/api/order-items/{it['id']}/serve", tok_w, write_lat)
                inv = timed_req(c, "POST", f"/api/orders/{oid}/invoice", tok_c, write_lat, {"discount_amount": 0})
                timed_req(
                    c,
                    "POST",
                    f"/api/invoices/{inv['id']}/pay",
                    tok_c,
                    write_lat,
                    {"method": "CASH", "amount": inv["total_amount"]},
                )
                timed_req(c, "PATCH", f"/api/tables/{tbl['id']}/clean", tok_w, write_lat)
            except Exception as exc:
                with lock:
                    errors.append(f"write_worker#{idx}: {exc}")

    def read_worker(idx: int):
        tok = (tok_w, tok_k, tok_c)[idx % 3]
        path = "/api/kitchen/items" if idx % 3 == 1 else "/api/tables"
        with httpx.Client(base_url=BASE_URL, timeout=15.0) as c:
            while not stop_readers.is_set():
                try:
                    timed_req(c, "GET", path, tok, read_lat)
                except Exception as exc:
                    with lock:
                        errors.append(f"read_worker#{idx}: {exc}")
                time.sleep(0.05)

    t_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=30) as pool:
        reader_futs = [pool.submit(read_worker, i) for i in range(15)]
        writer_futs = [pool.submit(write_worker, i) for i in range(15)]
        for wf in writer_futs:
            wf.result()
        stop_readers.set()
        for rf in reader_futs:
            rf.result()
    elapsed = time.perf_counter() - t_start

    all_lat = write_lat + read_lat
    st_all = summarize(all_lat)
    st_w = summarize(write_lat)
    st_r = summarize(read_lat)
    return (
        f"[Bài đo 2 — Tải hỗn hợp 30 client đồng thời (15 luồng ghi toàn quy trình + 15 luồng polling)]\n"
        f"Tổng yêu cầu: {st_all['count']} (Ghi: {st_w['count']}, Đọc: {st_r['count']}) | Lỗi: {len(errors)} | Tổng thời gian: {elapsed:.2f}s\n"
        f"Thao tác GHI (ms): Trung bình {st_w['avg_ms']:.1f} | p95 {st_w['p95_ms']:.1f} | Lớn nhất {st_w['max_ms']:.1f} | <=2s: {st_w['le_2s_pct']:.2f}%\n"
        f"Thao tác ĐỌC (ms): Trung bình {st_r['avg_ms']:.1f} | p95 {st_r['p95_ms']:.1f} | Lớn nhất {st_r['max_ms']:.1f} | <=2s: {st_r['le_2s_pct']:.2f}%\n"
        f"Tổng hợp 30 client (ms): Trung bình {st_all['avg_ms']:.1f} | p95 {st_all['p95_ms']:.1f} | Lớn nhất {st_all['max_ms']:.1f} | <=2s: {st_all['le_2s_pct']:.2f}%"
    )


def measure_sync_event(trigger_fn, observer_fn, poll_interval: float = 2.0, seed_phase: float = 0.0) -> float:
    """Mô phỏng observer đang polling chu kỳ 2.0s với độ lệch pha ngẫu nhiên."""
    found_at: dict[str, float] = {}
    trigger_time: dict[str, float] = {}
    stop = threading.Event()
    ready = threading.Event()

    def poller():
        time.sleep(seed_phase)
        ready.set()
        while not stop.is_set():
            t_tick = time.perf_counter()
            if observer_fn():
                found_at["t"] = time.perf_counter()
                return
            sleep_left = poll_interval - (time.perf_counter() - t_tick)
            if sleep_left > 0:
                stop.wait(sleep_left)

    th = threading.Thread(target=poller, daemon=True)
    th.start()
    ready.wait()
    # Trigger xảy ra ở một thời điểm ngẫu nhiên trong chu kỳ [0, poll_interval)
    time.sleep(random.uniform(0.05, poll_interval - 0.05))
    trigger_time["t"] = time.perf_counter()
    trigger_fn()
    th.join(timeout=8.0)
    stop.set()
    if "t" not in found_at:
        raise RuntimeError("Observer không nhận được thay đổi trạng thái trong 8s")
    return (found_at["t"] - trigger_time["t"]) * 1000.0


def run_nfr02_sync() -> str:
    random.seed(20261217)
    with httpx.Client(base_url=BASE_URL, timeout=15.0) as cw, httpx.Client(base_url=BASE_URL, timeout=15.0) as ck, httpx.Client(
        base_url=BASE_URL, timeout=15.0
    ) as cc:
        tok_w = login(cw, "waiter_demo")
        tok_k = login(ck, "kitchen_demo")
        tok_c = login(cc, "cashier_demo")
        hw = {"Authorization": f"Bearer {tok_w}"}
        hk = {"Authorization": f"Bearer {tok_k}"}
        hc = {"Authorization": f"Bearer {tok_c}"}

        tbl = cw.get("/api/tables?status=AVAILABLE", headers=hw).json()["data"][0]
        oid = cw.post(f"/api/tables/{tbl['id']}/open", headers=hw, json={"guest_count": 4}).json()["data"]["order_id"]

        samples: list[tuple[str, float]] = []
        # 5 vòng x 3 mốc đồng bộ = 15 mẫu đo
        for round_idx in range(1, 6):
            created_id: dict[str, int] = {}

            def trig_order():
                r = cw.post(f"/api/orders/{oid}/items", headers=hw, json={"items": [{"menu_item_id": 8, "quantity": 1}]})
                r.raise_for_status()
                created_id["id"] = r.json()["data"]["created_items"][0]["id"]

            def obs_kitchen():
                if "id" not in created_id:
                    return False
                items = ck.get("/api/kitchen/items?category=FOOD", headers=hk).json()["data"]
                return any(x["id"] == created_id["id"] for x in items)

            d1 = measure_sync_event(trig_order, obs_kitchen, 2.0, seed_phase=0.05)
            samples.append((f"Vòng {round_idx}: Phục vụ gọi món -> Bếp thấy trên hàng đợi", d1))

            iid = created_id["id"]
            ck.patch(f"/api/order-items/{iid}/status", headers=hk, json={"status": "PREPARING"}).raise_for_status()

            def trig_ready():
                ck.patch(f"/api/order-items/{iid}/status", headers=hk, json={"status": "READY"}).raise_for_status()

            def obs_waiter_ready():
                items = cw.get(f"/api/orders/{oid}", headers=hw).json()["data"]["items"]
                return any(x["id"] == iid and x["status"] == "READY" for x in items)

            d2 = measure_sync_event(trig_ready, obs_waiter_ready, 2.0, seed_phase=0.05)
            samples.append((f"Vòng {round_idx}: Bếp báo READY -> Phục vụ thấy trạng thái READY", d2))

            cw.patch(f"/api/order-items/{iid}/serve", headers=hw).raise_for_status()

            # Đo Phục vụ cập nhật SERVED -> Thu ngân thấy trên chi tiết đơn (mỗi vòng lấy từ trạng thái thực)
            # Ở vòng 5: Thu ngân lập hóa đơn -> Phục vụ thấy WAITING_PAYMENT trên sơ đồ bàn
            if round_idx < 5:
                def trig_add_drink():
                    r = cw.post(f"/api/orders/{oid}/items", headers=hw, json={"items": [{"menu_item_id": 1, "quantity": 1}]})
                    r.raise_for_status()
                    created_id["drink"] = r.json()["data"]["created_items"][0]["id"]

                def obs_cashier_order():
                    if "drink" not in created_id:
                        return False
                    items = cc.get(f"/api/orders/{oid}", headers=hc).json()["data"]["items"]
                    return any(x["id"] == created_id["drink"] for x in items)

                d3 = measure_sync_event(trig_add_drink, obs_cashier_order, 2.0, seed_phase=0.05)
                samples.append((f"Vòng {round_idx}: Phục vụ gọi đồ uống -> Thu ngân thấy trên đơn", d3))
                cw.post(f"/api/order-items/{created_id['drink']}/cancel", headers=hw).raise_for_status()
            else:
                def trig_invoice():
                    cc.post(f"/api/orders/{oid}/invoice", headers=hc, json={"discount_amount": 0}).raise_for_status()

                def obs_waiter_table():
                    ts = cw.get("/api/tables", headers=hw).json()["data"]
                    row = next(t for t in ts if t["id"] == tbl["id"])
                    return row["status"] == "WAITING_PAYMENT"

                d3 = measure_sync_event(trig_invoice, obs_waiter_table, 2.0, seed_phase=0.05)
                samples.append((f"Vòng {round_idx}: Thu ngân lập hóa đơn -> Phục vụ thấy WAITING_PAYMENT", d3))

        # Dọn bàn
        ord_d = cw.get(f"/api/orders/{oid}", headers=hw).json()["data"]
        inv_id = ord_d["invoice_id"]
        inv = cc.get(f"/api/invoices/{inv_id}", headers=hc).json()["data"]
        cc.post(f"/api/invoices/{inv_id}/pay", headers=hc, json={"method": "CASH", "amount": inv["total_amount"]}).raise_for_status()
        cw.patch(f"/api/tables/{tbl['id']}/clean", headers=hw).raise_for_status()

    vals = sorted(v for _, v in samples)
    p95 = vals[max(0, int(len(vals) * 0.95) - 1)]
    le_3s = sum(1 for v in vals if v <= 3000.0) / len(vals) * 100.0
    lines = ["[Đo độ trễ đồng bộ trạng thái liên vai trò qua HTTP API với chu kỳ polling 2.0 giây (15 mẫu)]"]
    for idx, (desc, ms) in enumerate(samples, 1):
        lines.append(f"  {idx:02d}. {desc:<64} : {ms:7.1f} ms")
    lines.append(
        f"Tổng hợp (ms): Nhỏ nhất {vals[0]:.1f} | Trung bình {statistics.mean(vals):.1f} | "
        f"Trung vị {statistics.median(vals):.1f} | p95 {p95:.1f} | Lớn nhất {vals[-1]:.1f}"
    )
    lines.append(f"Tỷ lệ đồng bộ <= 3.000 ms (NFR-02): {le_3s:.2f}%")
    return "\n".join(lines)


if __name__ == "__main__":
    sys_info = get_system_info()
    print("=== THÔNG TIN MÔI TRƯỜNG DEMO ===")
    print(sys_info)

    nfr01_r = run_nfr01_read_only()
    nfr01_m = run_nfr01_mixed_read_write()
    nfr01_text = "\n\n".join([sys_info, nfr01_r, nfr01_m]) + "\n"
    (OUT_DIR / "log_b3_nfr01_load.txt").write_text(nfr01_text, encoding="utf-8")
    print("\n" + nfr01_text)

    nfr02_text = sys_info + "\n\n" + run_nfr02_sync() + "\n"
    (OUT_DIR / "log_b3_nfr02_sync.txt").write_text(nfr02_text, encoding="utf-8")
    print(nfr02_text)
