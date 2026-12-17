"""BillingService — UC-12 Lập hóa đơn, UC-13 Thanh toán (FR-13, FR-14, QT-06, QT-07, QT-08).

Thuật toán: FullA.docx mục 5.6.4 (createInvoice, confirmPayment); trạng thái mục 5.5.3.
"""
from app import dto, errors
from app.core.unit_of_work import UnitOfWork


def _invoice_detail(uow, invoice_id: int) -> dict:
    inv = uow.invoices.get(invoice_id)
    served = uow.orders.list_items_by_status(inv["order_id"], ("SERVED",))
    return dto.invoice_detail(inv, served, uow.invoices.get_payment(invoice_id))


class BillingService:
    # ---------------- UC-12 ----------------
    @staticmethod
    def create_invoice(actor_id: int, order_id: int, discount_amount: int) -> dict:
        with UnitOfWork(write=True) as uow:
            order = uow.orders.get(order_id)
            if order is None:
                raise errors.not_found("đơn hàng")
            if uow.invoices.get_by_order(order_id) is not None:
                raise errors.conflict(errors.QT06_INVOICE_BLOCKED, "Đơn đã được lập hóa đơn")
            table = uow.tables.get(order["table_id"])
            if order["status"] != "OPEN" or table["status"] != "OCCUPIED":
                raise errors.conflict(errors.QT06_INVOICE_BLOCKED, "Đơn đã chốt hoặc không còn đang phục vụ")
            if uow.orders.count_unfinished(order_id) > 0:
                raise errors.conflict(errors.QT06_INVOICE_BLOCKED,
                                      "Còn món chưa phục vụ hoặc chưa hủy (PENDING/PREPARING/READY)")
            subtotal = uow.orders.served_subtotal(order_id)  # SUM(quantity × unit_price) chỉ SERVED
            if discount_amount > subtotal:
                raise errors.validation("Giảm giá phải trong khoảng 0 đến tạm tính")
            invoice_id = uow.invoices.insert(order_id, actor_id, subtotal, discount_amount)
            uow.orders.set_status(order_id, "CHECKOUT")
            uow.tables.set_status(order["table_id"], "WAITING_PAYMENT")
            uow.audit.log(actor_id, "INVOICE_CREATE", "invoice", invoice_id, {
                "order_id": order_id, "subtotal": subtotal, "discount_amount": discount_amount,
                "total_amount": subtotal - discount_amount,
                "order_status": {"before": "OPEN", "after": "CHECKOUT"},
                "table_status": {"before": "OCCUPIED", "after": "WAITING_PAYMENT"},
            })
            return _invoice_detail(uow, invoice_id)

    @staticmethod
    def get_invoice(invoice_id: int) -> dict:
        with UnitOfWork() as uow:
            if uow.invoices.get(invoice_id) is None:
                raise errors.not_found("hóa đơn")
            return _invoice_detail(uow, invoice_id)

    # ---------------- UC-13 ----------------
    @staticmethod
    def confirm_payment(actor_id: int, invoice_id: int, method: str, amount: int) -> dict:
        with UnitOfWork(write=True) as uow:
            inv = uow.invoices.get(invoice_id)
            if inv is None:
                raise errors.not_found("hóa đơn")
            if inv["status"] != "UNPAID" or uow.invoices.get_payment(invoice_id) is not None:
                raise errors.conflict(errors.QT08_ALREADY_PAID, "Hóa đơn đã được thanh toán")
            order = uow.orders.get(inv["order_id"])
            table = uow.tables.get(order["table_id"])
            if order["status"] != "CHECKOUT" or table["status"] != "WAITING_PAYMENT":
                raise errors.conflict(errors.QT08_PAYMENT_MISMATCH, "Trạng thái đơn/bàn không hợp lệ để thanh toán")
            if amount != inv["total_amount"]:
                raise errors.conflict(errors.QT08_PAYMENT_MISMATCH,
                                      f"Số tiền thu ({amount}) phải bằng tổng hóa đơn ({inv['total_amount']})")
            uow.invoices.insert_payment(invoice_id, method, amount, actor_id)  # UNIQUE chống thu trùng
            uow.invoices.set_paid(invoice_id)
            uow.orders.close(order["id"], "PAID")
            uow.tables.set_status(order["table_id"], "CLEANING")
            uow.audit.log(actor_id, "PAYMENT_CONFIRM", "invoice", invoice_id, {
                "method": method, "amount": amount, "order_id": order["id"],
                "invoice_status": {"before": "UNPAID", "after": "PAID"},
                "order_status": {"before": "CHECKOUT", "after": "PAID"},
                "table_status": {"before": "WAITING_PAYMENT", "after": "CLEANING"},
            })
            result = _invoice_detail(uow, invoice_id)
            result["table_status"] = "CLEANING"
            return result
