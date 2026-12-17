"""DTO phản hồi — đúng tên trường theo API Contract mục 5 (FullA.docx mục 5.7.3).

Chuyển 0/1 của SQLite sang boolean JSON; timestamp sang ISO 8601 UTC (hợp đồng mục 9).
Không bao giờ trả password_hash.
"""
from app.db.database import to_iso


def user_view(r) -> dict:
    return {
        "id": r["id"],
        "username": r["username"],
        "full_name": r["full_name"],
        "role": r["role"],
        "is_active": bool(r["is_active"]),
    }


def table_view(r) -> dict:
    return {
        "id": r["id"],
        "code": r["code"],
        "area_name": r["area_name"],
        "capacity": r["capacity"],
        "status": r["status"],
        "active_order_id": r["active_order_id"],
        "opened_at": to_iso(r["opened_at"]),
        "invoice_id": r["invoice_id"],
    }


def menu_view(r) -> dict:
    return {
        "id": r["id"],
        "name": r["name"],
        "category": r["category"],
        "price": r["price"],
        "is_available": bool(r["is_available"]),
        "is_active": bool(r["is_active"]),
    }


def item_view(r) -> dict:
    return {
        "id": r["id"],
        "order_id": r["order_id"],
        "menu_item_id": r["menu_item_id"],
        "name": r["name"],
        "category": r["category"],
        "batch_no": r["batch_no"],
        "quantity": r["quantity"],
        "unit_price": r["unit_price"],
        "note": r["note"],
        "status": r["status"],
        "created_at": to_iso(r["created_at"]),
        "served_at": to_iso(r["served_at"]),
        "cancel_reason": r["cancel_reason"],
        "approved_by": r["approved_by"],
    }


def queue_item(r) -> dict:
    d = item_view(r)
    d["table_code"] = r["table_code"]
    return d


def order_detail(order, items, subtotal_served: int, invoice_id) -> dict:
    return {
        "id": order["id"],
        "table_id": order["table_id"],
        "guest_count": order["guest_count"],
        "note": order["note"],
        "status": order["status"],
        "opened_at": to_iso(order["opened_at"]),
        "items": [item_view(i) for i in items],
        "subtotal_served": subtotal_served,
        "invoice_id": invoice_id,
    }


def payment_view(p) -> dict | None:
    if p is None:
        return None
    return {
        "method": p["method"],
        "amount": p["amount"],
        "confirmed_by": p["confirmed_by"],
        "paid_at": to_iso(p["paid_at"]),
    }


def invoice_detail(inv, served_items, payment) -> dict:
    return {
        "id": inv["id"],
        "invoice_code": inv["invoice_code"],
        "order_id": inv["order_id"],
        "table_id": inv["table_id"],
        "cashier_id": inv["cashier_id"],
        "subtotal": inv["subtotal"],
        "discount_amount": inv["discount_amount"],
        "total_amount": inv["total_amount"],
        "status": inv["status"],
        "created_at": to_iso(inv["created_at"]),
        "items": [item_view(i) for i in served_items],
        "payment": payment_view(payment),
    }
