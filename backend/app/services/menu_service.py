"""MenuService — UC-07 tra cứu thực đơn, UC-11 Báo hết / mở bán (FR-12, QT-10)."""
from app import dto, errors
from app.core.unit_of_work import UnitOfWork

CATEGORIES = ("FOOD", "DRINK")


class MenuService:
    @staticmethod
    def list_menu(category: str | None, available: bool | None) -> list[dict]:
        if category is not None and category not in CATEGORIES:
            raise errors.validation("category phải là FOOD hoặc DRINK")
        with UnitOfWork() as uow:
            return [dto.menu_view(m) for m in uow.menu.list_active(category, available)]

    @staticmethod
    def set_availability(actor_id: int, item_id: int, is_available: bool) -> dict:
        with UnitOfWork(write=True) as uow:
            item = uow.menu.get(item_id)
            if item is None or not item["is_active"]:
                raise errors.not_found("món")
            before = bool(item["is_available"])
            uow.menu.set_availability(item_id, is_available)
            uow.audit.log(actor_id, "MENU_AVAILABILITY", "menu_item", item_id,
                          {"is_available": {"before": before, "after": is_available}})
            return dto.menu_view(uow.menu.get(item_id))
