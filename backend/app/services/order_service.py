"""OrderService — UC-07 Gọi món, UC-08 Sửa/hủy, UC-09 Chế biến, UC-10 Phục vụ.

Thuật toán: FullA.docx mục 5.6.4 (addItems, updateItemQty / cancelItem);
vòng đời dòng món: mục 5.5.2 (PENDING -> PREPARING -> READY -> SERVED; CANCELLED).
"""
from app import dto, errors
from app.core.deps import MANAGER, WAITER
from app.core.unit_of_work import UnitOfWork
from app.db.database import utc_now

# Chuyển trạng thái chế biến hợp lệ (KITCHEN): chỉ một bước, đúng thứ tự
KITCHEN_TRANSITIONS = {"PENDING": "PREPARING", "PREPARING": "READY"}
FINAL_STATES = ("SERVED", "CANCELLED")


def _order_editable(uow, order) -> bool:
    """QT-02: đơn OPEN, bàn OCCUPIED, chưa có hóa đơn."""
    if order is None or order["status"] != "OPEN":
        return False
    table = uow.tables.get(order["table_id"])
    if table is None or table["status"] != "OCCUPIED":
        return False
    return uow.invoices.get_by_order(order["id"]) is None


class OrderService:
    # ---------------- Xem chi tiết đơn ----------------
    @staticmethod
    def get_order_detail(order_id: int) -> dict:
        with UnitOfWork() as uow:
            order = uow.orders.get(order_id)
            if order is None:
                raise errors.not_found("đơn hàng")
            items = uow.orders.list_items(order_id)
            subtotal = uow.orders.served_subtotal(order_id)
            inv = uow.invoices.get_by_order(order_id)
            return dto.order_detail(order, items, subtotal, inv["id"] if inv else None)

    # ---------------- UC-07 (QT-02, QT-04, QT-07, QT-10) ----------------
    @staticmethod
    def add_items(actor_id: int, order_id: int, items: list[dict]) -> dict:
        with UnitOfWork(write=True) as uow:
            order = uow.orders.get(order_id)
            if order is None:
                raise errors.not_found("đơn hàng")
            if not _order_editable(uow, order):
                raise errors.conflict(errors.QT02_ORDER_LOCKED,
                                      "Đơn đã chốt hóa đơn hoặc không còn đang phục vụ")
            # Kiểm tra toàn bộ lượt gọi trước khi ghi: một món lỗi -> chặn cả batch
            prices = {}
            for it in items:
                m = uow.menu.get(it["menu_item_id"])
                if m is None:
                    raise errors.not_found(f"món id={it['menu_item_id']}")
                if not m["is_active"] or not m["is_available"]:
                    raise errors.conflict(errors.QT10_MENU_UNAVAILABLE,
                                          f"Món '{m['name']}' tạm hết hoặc không kinh doanh")
                prices[m["id"]] = m["price"]  # QT-07: chốt giá tại CSDL
            batch_no = uow.orders.max_batch(order_id) + 1
            created_at = utc_now()
            new_ids = [
                uow.orders.insert_item(order_id, it["menu_item_id"], batch_no, it["quantity"],
                                       prices[it["menu_item_id"]], it.get("note"), created_at)
                for it in items
            ]
            created = [uow.orders.get_item(i) for i in new_ids]
            uow.audit.log(actor_id, "ORDER_ADD_ITEMS", "order", order_id, {
                "batch_no": batch_no,
                "items": [{"item_id": c["id"], "menu_item_id": c["menu_item_id"],
                           "quantity": c["quantity"], "unit_price": c["unit_price"]} for c in created],
            })
            return {"batch_no": batch_no, "created_items": [dto.item_view(c) for c in created]}

    # ---------------- UC-08 sửa số lượng (QT-03) ----------------
    @staticmethod
    def update_item_qty(actor_id: int, item_id: int, quantity: int, note, note_provided: bool) -> dict:
        with UnitOfWork(write=True) as uow:
            item = uow.orders.get_item(item_id)
            if item is None:
                raise errors.not_found("dòng món")
            order = uow.orders.get(item["order_id"])
            if not _order_editable(uow, order):
                raise errors.conflict(errors.QT03_ITEM_LOCKED, "Đơn đã chốt, không được sửa món")
            if item["status"] != "PENDING":
                raise errors.conflict(errors.QT03_ITEM_LOCKED,
                                      "Chỉ sửa số lượng món đang chờ chế biến (PENDING)")
            uow.orders.update_item_qty(item_id, quantity, note, note_provided)
            after = uow.orders.get_item(item_id)
            uow.audit.log(actor_id, "ITEM_UPDATE", "order_item", item_id, {
                "order_id": item["order_id"],
                "quantity": {"before": item["quantity"], "after": quantity},
                "note": {"before": item["note"], "after": after["note"]},
                "unit_price": item["unit_price"],  # không đổi
            })
            return dto.item_view(after)

    # ---------------- UC-08 hủy món (QT-03) ----------------
    @staticmethod
    def cancel_item(actor_id: int, actor_role: str, item_id: int, reason: str | None) -> dict:
        reason = (reason or "").strip() or None
        with UnitOfWork(write=True) as uow:
            item = uow.orders.get_item(item_id)
            if item is None:
                raise errors.not_found("dòng món")
            order = uow.orders.get(item["order_id"])
            if not _order_editable(uow, order):
                raise errors.conflict(errors.QT03_ITEM_LOCKED, "Đơn đã chốt, không được hủy món")
            status = item["status"]
            if status in FINAL_STATES:
                raise errors.conflict(errors.QT03_ITEM_LOCKED, "Món đã phục vụ hoặc đã hủy, không thể hủy")
            approved_by = None
            if status in ("PREPARING", "READY"):
                if actor_role != MANAGER:  # UC-08 3b
                    raise errors.AppError(403, errors.QT03_APPROVAL_REQUIRED,
                                          "Món đang làm/đã xong: cần Quản lý duyệt hủy")
                if not reason:  # UC-08 3a.1
                    raise errors.validation("Quản lý hủy món đang làm/đã xong phải nhập lý do")
                approved_by = actor_id
            elif actor_role not in (WAITER, MANAGER):
                raise errors.forbidden()
            uow.orders.cancel_item(item_id, reason, approved_by)
            uow.audit.log(actor_id, "ITEM_CANCEL", "order_item", item_id, {
                "order_id": item["order_id"], "status": {"before": status, "after": "CANCELLED"},
                "reason": reason, "approved_by": approved_by,
            })
            return dto.item_view(uow.orders.get_item(item_id))

    # ---------------- UC-09 hàng đợi Bếp/Quầy (QT-04) ----------------
    @staticmethod
    def list_kitchen_queue(category: str | None) -> list[dict]:
        if category is not None and category not in ("FOOD", "DRINK"):
            raise errors.validation("category phải là FOOD hoặc DRINK")
        with UnitOfWork() as uow:
            return [dto.queue_item(r) for r in uow.orders.kitchen_queue(category)]

    @staticmethod
    def update_item_status(actor_id: int, item_id: int, new_status: str) -> dict:
        with UnitOfWork(write=True) as uow:
            item = uow.orders.get_item(item_id)
            if item is None:
                raise errors.not_found("dòng món")
            order = uow.orders.get(item["order_id"])
            if order is None or order["status"] != "OPEN":
                raise errors.conflict(errors.QT03_ITEM_LOCKED, "Đơn không còn mở")
            if KITCHEN_TRANSITIONS.get(item["status"]) != new_status:
                raise errors.conflict(errors.QT04_INVALID_TRANSITION,
                                      f"Không thể chuyển {item['status']} -> {new_status}")
            uow.orders.set_item_status(item_id, new_status)
            uow.audit.log(actor_id, "ITEM_STATUS", "order_item", item_id,
                          {"status": {"before": item["status"], "after": new_status}})
            return dto.item_view(uow.orders.get_item(item_id))

    # ---------------- UC-10 xác nhận phục vụ (QT-06) ----------------
    @staticmethod
    def mark_served(actor_id: int, item_id: int) -> dict:
        with UnitOfWork(write=True) as uow:
            item = uow.orders.get_item(item_id)
            if item is None:
                raise errors.not_found("dòng món")
            if item["status"] != "READY":
                raise errors.conflict(errors.QT04_INVALID_TRANSITION,
                                      "Chỉ xác nhận phục vụ món đã chế biến xong (READY)")
            uow.orders.mark_item_served(item_id)
            after = uow.orders.get_item(item_id)
            uow.audit.log(actor_id, "ITEM_SERVE", "order_item", item_id, {
                "status": {"before": "READY", "after": "SERVED"}, "served_at": after["served_at"],
            })
            return dto.item_view(after)
