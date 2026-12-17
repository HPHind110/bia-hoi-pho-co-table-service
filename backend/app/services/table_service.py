"""TableService — UC-04 Xem bàn, UC-05 Mở bàn, UC-06 Chuyển/Gộp, UC-14 Dọn bàn.

Thuật toán theo FullA.docx mục 5.6.4 (openTable, transfer / merge) và trạng thái mục 5.5.1.
Mọi thao tác ghi: BEGIN IMMEDIATE -> đọc lại điều kiện -> ghi -> audit -> COMMIT / ROLLBACK.
"""
from app import dto, errors
from app.core.unit_of_work import UnitOfWork

TABLE_STATUSES = ("AVAILABLE", "OCCUPIED", "WAITING_PAYMENT", "CLEANING")


class TableService:
    # ---------------- UC-04 ----------------
    @staticmethod
    def list_tables(area: str | None, status: str | None) -> list[dict]:
        if status is not None and status not in TABLE_STATUSES:
            raise errors.validation(f"status phải thuộc {', '.join(TABLE_STATUSES)}")
        with UnitOfWork() as uow:
            return [dto.table_view(r) for r in uow.tables.list_view(area or None, status)]

    # ---------------- UC-05 (QT-01, QT-02) ----------------
    @staticmethod
    def open_table(actor_id: int, table_id: int, guest_count: int, note: str | None) -> dict:
        with UnitOfWork(write=True) as uow:
            table = uow.tables.get(table_id)
            if table is None:
                raise errors.not_found("bàn")
            if table["status"] != "AVAILABLE" or uow.orders.get_active_by_table(table_id) is not None:
                raise errors.conflict(errors.QT01_TABLE_OCCUPIED, "Bàn không còn trống")
            order_id = uow.orders.insert(table_id, actor_id, guest_count, note)
            uow.tables.set_status(table_id, "OCCUPIED")
            uow.audit.log(actor_id, "TABLE_OPEN", "order", order_id, {
                "table_id": table_id, "table_status": {"before": "AVAILABLE", "after": "OCCUPIED"},
                "guest_count": guest_count, "note": note,
            })
            return {"order_id": order_id, "table_status": "OCCUPIED"}

    # ---------------- UC-06 chuyển bàn (QT-05) ----------------
    @staticmethod
    def transfer_table(actor_id: int, from_table_id: int, to_table_id: int) -> dict:
        if from_table_id == to_table_id:
            raise errors.conflict(errors.QT05_TRANSFER_INVALID, "Bàn nguồn trùng bàn đích")
        with UnitOfWork(write=True) as uow:
            src = uow.tables.get(from_table_id)
            dst = uow.tables.get(to_table_id)
            if src is None:
                raise errors.not_found("bàn nguồn")
            if dst is None:
                raise errors.not_found("bàn đích")
            order = uow.orders.get_active_by_table(from_table_id)
            if src["status"] != "OCCUPIED" or order is None or order["status"] != "OPEN":
                raise errors.conflict(errors.QT05_TRANSFER_INVALID,
                                      "Bàn nguồn phải đang phục vụ và đơn chưa chốt")
            if dst["status"] != "AVAILABLE" or uow.orders.get_active_by_table(to_table_id) is not None:
                raise errors.conflict(errors.QT05_TRANSFER_INVALID, "Bàn đích phải đang trống")
            uow.orders.set_table(order["id"], to_table_id)
            uow.tables.set_status(from_table_id, "AVAILABLE")
            uow.tables.set_status(to_table_id, "OCCUPIED")
            uow.audit.log(actor_id, "TABLE_TRANSFER", "order", order["id"], {
                "from_table_id": from_table_id, "to_table_id": to_table_id,
            })
            return {"order_id": order["id"], "new_table_id": to_table_id}

    # ---------------- UC-06 gộp bàn (QT-05) ----------------
    @staticmethod
    def merge_tables(actor_id: int, source_table_id: int, target_table_id: int) -> dict:
        if source_table_id == target_table_id:
            raise errors.conflict(errors.QT05_TRANSFER_INVALID, "Bàn nguồn trùng bàn đích")
        with UnitOfWork(write=True) as uow:
            src = uow.tables.get(source_table_id)
            dst = uow.tables.get(target_table_id)
            if src is None:
                raise errors.not_found("bàn nguồn")
            if dst is None:
                raise errors.not_found("bàn đích")
            s_order = uow.orders.get_active_by_table(source_table_id)
            t_order = uow.orders.get_active_by_table(target_table_id)
            if src["status"] != "OCCUPIED" or s_order is None or s_order["status"] != "OPEN":
                raise errors.conflict(errors.QT05_TRANSFER_INVALID,
                                      "Bàn nguồn phải đang phục vụ và đơn chưa chốt")
            if dst["status"] != "OCCUPIED" or t_order is None or t_order["status"] != "OPEN":
                raise errors.conflict(errors.QT05_TRANSFER_INVALID,
                                      "Bàn đích phải đang phục vụ và đơn chưa chốt")

            # Đánh lại batch_no: giữ thứ tự nhóm cũ, bắt đầu từ MAX(batch đích) + 1
            base = uow.orders.max_batch(t_order["id"])
            items = uow.orders.list_items(s_order["id"])
            old_batches = sorted({i["batch_no"] for i in items})
            batch_map = {old: base + idx + 1 for idx, old in enumerate(old_batches)}
            moved = []
            for it in items:
                new_batch = batch_map[it["batch_no"]]
                uow.orders.move_item(it["id"], t_order["id"], new_batch)
                moved.append({"item_id": it["id"], "old_order_id": s_order["id"],
                              "new_order_id": t_order["id"], "old_batch_no": it["batch_no"],
                              "new_batch_no": new_batch})

            new_guests = t_order["guest_count"] + s_order["guest_count"]
            uow.orders.set_guest_count(t_order["id"], new_guests)
            uow.orders.close(s_order["id"], "MERGED", merged_into=t_order["id"])
            uow.tables.set_status(source_table_id, "AVAILABLE")
            uow.audit.log(actor_id, "TABLE_MERGE", "order", t_order["id"], {
                "source_table_id": source_table_id, "target_table_id": target_table_id,
                "source_order_id": s_order["id"], "target_order_id": t_order["id"],
                "guest_count": {"before": t_order["guest_count"], "after": new_guests},
                "moved_items": moved,
            })
            return {"target_order_id": t_order["id"]}

    # ---------------- UC-14 dọn bàn (QT-01, QT-08) ----------------
    @staticmethod
    def mark_cleaned(actor_id: int, table_id: int) -> dict:
        with UnitOfWork(write=True) as uow:
            table = uow.tables.get(table_id)
            if table is None:
                raise errors.not_found("bàn")
            if table["status"] != "CLEANING":
                raise errors.conflict(errors.QT01_TABLE_NOT_CLEANING,
                                      "Chỉ xác nhận dọn bàn khi bàn đang ở trạng thái dọn (đã thanh toán)")
            uow.tables.set_status(table_id, "AVAILABLE")
            uow.audit.log(actor_id, "TABLE_CLEAN", "table", table_id,
                          {"status": {"before": "CLEANING", "after": "AVAILABLE"}})
            return {"table_status": "AVAILABLE"}
