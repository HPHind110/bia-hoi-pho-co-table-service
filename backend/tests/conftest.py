"""Cấu hình kiểm thử: mỗi test dùng một database SQLite mới (schema.sql của A2 + dữ liệu mẫu)."""
import json
import os
import time

import pytest
from fastapi.testclient import TestClient

from app import config
from app.core.session_store import session_store

PASSWORD = "123456"
USERS = {"W": "waiter_demo", "W2": "waiter_demo2", "K": "kitchen_demo", "B": "bar_demo",
         "C": "cashier_demo", "M": "manager_demo"}


@pytest.fixture()
def db_path(tmp_path, monkeypatch):
    path = str(tmp_path / "test.db")
    monkeypatch.setattr(config, "DB_PATH", path)
    monkeypatch.setenv("DEMO_PASSWORD", PASSWORD)
    from scripts.seed import seed
    seed(path)
    session_store.clear()
    yield path
    session_store.clear()


class Api:
    """Bọc TestClient: đăng nhập theo vai trò và gọi API kèm Bearer token."""

    def __init__(self, client: TestClient):
        self.c = client
        self.tokens: dict[str, str] = {}

    def login(self, who: str, password: str = PASSWORD):
        return self.c.post("/api/auth/login", json={"username": USERS.get(who, who), "password": password})

    def h(self, who: str) -> dict:
        if who not in self.tokens:
            r = self.login(who)
            assert r.status_code == 200, r.text
            self.tokens[who] = r.json()["data"]["token"]
        return {"Authorization": f"Bearer {self.tokens[who]}"}

    def get(self, who, url, **kw):
        return self.c.get(url, headers=self.h(who), **kw)

    def post(self, who, url, json=None):
        return self.c.post(url, headers=self.h(who), json=json)

    def patch(self, who, url, json=None):
        return self.c.patch(url, headers=self.h(who), json=json)

    # ---- tiện ích dựng tình huống ----
    def open_table(self, table_id=1, guests=4):
        r = self.post("W", f"/api/tables/{table_id}/open", {"guest_count": guests})
        assert r.status_code == 201, r.text
        return r.json()["data"]["order_id"]

    def add(self, order_id, *pairs):
        items = [{"menu_item_id": m, "quantity": q} for m, q in pairs]
        r = self.post("W", f"/api/orders/{order_id}/items", {"items": items})
        assert r.status_code == 201, r.text
        return r.json()["data"]

    def serve_all(self, order_id):
        for it in self.get("W", f"/api/orders/{order_id}").json()["data"]["items"]:
            if it["status"] == "PENDING":
                assert self.patch("K", f"/api/order-items/{it['id']}/status", {"status": "PREPARING"}).status_code == 200
                assert self.patch("K", f"/api/order-items/{it['id']}/status", {"status": "READY"}).status_code == 200
                assert self.patch("W", f"/api/order-items/{it['id']}/serve").status_code == 200

    def table(self, table_id):
        return next(t for t in self.get("M", "/api/tables").json()["data"] if t["id"] == table_id)


@pytest.fixture()
def api(db_path):
    from app.main import app
    with TestClient(app) as client:
        yield Api(client)


# ---- Ghi lại kết quả để sinh báo cáo kiểm thử (scripts/make_test_report.py) ----
_results = []


def pytest_runtest_logreport(report):
    if report.when == "call" or (report.when == "setup" and report.outcome != "passed"):
        _results.append({"nodeid": report.nodeid, "outcome": report.outcome,
                         "duration": round(report.duration, 3)})


def pytest_collection_modifyitems(items):
    for item in items:
        doc = (item.function.__doc__ or "").strip().splitlines()
        item.user_properties.append(("doc", doc[0] if doc else ""))


def pytest_sessionfinish(session, exitstatus):
    out = os.environ.get("REPORT_JSON")
    if not out:
        return
    docs = {i.nodeid: dict(i.user_properties).get("doc", "") for i in session.items}
    for r in _results:
        r["doc"] = docs.get(r["nodeid"], "")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"finished_at": time.strftime("%Y-%m-%d %H:%M:%S"), "exitstatus": int(exitstatus),
                   "results": _results}, f, ensure_ascii=False, indent=2)
