import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app
from scripts.update_sample_capacity import update


def test_production_no_seed(tmp_path, monkeypatch):
    path = str(tmp_path / "production.db")
    monkeypatch.setattr(config, "DB_PATH", path)
    monkeypatch.setenv("SEED_ON_START", "1")
    monkeypatch.setenv("APP_MODE", "PRODUCTION")
    with TestClient(app), sqlite3.connect(path) as conn:
        assert conn.execute("SELECT count(*) FROM users").fetchone()[0] == 0


def test_capacity_and_dry_run(db_path):
    with sqlite3.connect(db_path) as conn:
        def counts():
            return conn.execute("SELECT area_name, count(*), sum(capacity) FROM tables GROUP BY area_name").fetchall()
        expected = [("Tầng 1", 15, 90), ("Tầng 2", 10, 60)]
        assert counts() == expected
        conn.execute("""UPDATE tables SET capacity=CASE
                    WHEN id<=15 AND id%3=0 THEN 6 WHEN id>15 AND id%5=0 THEN 8 ELSE 4 END""")
        conn.commit()
        update(Path(db_path))
        assert sum(r[2] for r in counts()) == 118
        update(Path(db_path), True)
        assert counts() == expected
        conn.execute("UPDATE tables SET capacity=9 WHERE id=1")
        conn.commit()
        with pytest.raises(ValueError):
            update(Path(db_path), True)


def test_manager_cancel_pending_and_final_states(api):
    order = api.open_table()
    item = api.add(order, (1, 1))["created_items"][0]["id"]
    path = f"/api/order-items/{item}"
    result = api.post("M", path + "/cancel", {})
    assert result.status_code == 200 and result.json()["data"]["approved_by"] is None
    for state in ("OPEN", "CHECKOUT", "PAID"):
        assert api.get("W", f"/api/orders/{order}").json()["data"]["status"] == state
        assert api.patch("W", path, {"quantity": 2}).status_code == 409
        assert api.post("M", path + "/cancel", {}).status_code == 409
        if state == "OPEN":
            invoice = api.post("C", f"/api/orders/{order}/invoice", {}).json()["data"]["id"]
        elif state == "CHECKOUT":
            assert api.post("C", f"/api/invoices/{invoice}/pay", {"amount": 0, "method": "CASH"}).status_code == 200
