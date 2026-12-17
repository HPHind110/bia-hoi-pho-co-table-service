"""APIController — 22 endpoint của API Contract (UC-01..UC-14).

Mỗi hàm: (1) xác thực + kiểm tra vai trò qua require_roles (ma trận quyền 5.7.1),
(2) kiểm tra dữ liệu vào bằng schemas, (3) gọi Service tương ứng, (4) trả envelope.
Tên hàm Service khớp với biểu đồ lớp/tuần tự thiết kế (FullA.docx mục 5.3–5.4, 5.8).
"""
from typing import Annotated, Optional

from fastapi import APIRouter, Body, Depends, Path

from app import schemas
from app.api.responses import ok
from app.core.deps import (ALL_ROLES, CASHIER, KITCHEN, MANAGER, WAITER, CurrentUser,
                           get_current_user, require_roles)
from app.services.auth_service import AuthService
from app.services.billing_service import BillingService
from app.services.menu_service import MenuService
from app.services.order_service import OrderService
from app.services.table_service import TableService
from app.services.user_service import UserService

router = APIRouter(prefix="/api")
IdPath = Annotated[int, Path(gt=0)]


# ======================= 4.1 Xác thực, tài khoản, bàn =======================
@router.post("/auth/login", tags=["UC-01/02 Xác thực"], summary="UC-01 Đăng nhập (công khai)")
def login(body: schemas.LoginRequest):
    return ok(AuthService.login(body.username, body.password), "Đăng nhập thành công")


@router.post("/auth/logout", tags=["UC-01/02 Xác thực"], summary="UC-02 Đăng xuất (tất cả)")
def logout(user: CurrentUser = Depends(get_current_user)):
    return ok(AuthService.logout(user.id, user.token), "Đăng xuất thành công")


@router.get("/users", tags=["UC-03 Tài khoản"], summary="UC-03 Danh sách tài khoản (M)")
def list_users(user: CurrentUser = Depends(require_roles(MANAGER))):
    return ok(UserService.list_users())


@router.post("/users", tags=["UC-03 Tài khoản"], summary="UC-03 Tạo tài khoản (M)")
def create_user(body: schemas.UserCreateRequest, user: CurrentUser = Depends(require_roles(MANAGER))):
    data = UserService.create_user(user.id, body.username, body.password, body.full_name, body.role)
    return ok(data, "Tạo tài khoản thành công", 201)


@router.patch("/users/{user_id}", tags=["UC-03 Tài khoản"], summary="UC-03 Sửa/khóa tài khoản (M)")
def update_user(body: schemas.UserUpdateRequest, user_id: IdPath,
                user: CurrentUser = Depends(require_roles(MANAGER))):
    data = UserService.update_user(user.id, user_id, body.full_name, body.role, body.is_active)
    return ok(data, "Cập nhật tài khoản thành công")


@router.get("/tables", tags=["UC-04/05/06/14 Bàn"], summary="UC-04 Xem sơ đồ, trạng thái bàn (W,C,M)")
def list_tables(area: Optional[str] = None, status: Optional[str] = None,
                user: CurrentUser = Depends(require_roles(WAITER, CASHIER, MANAGER))):
    return ok(TableService.list_tables(area, status))


@router.post("/tables/transfer", tags=["UC-04/05/06/14 Bàn"], summary="UC-06 Chuyển bàn (W,C)")
def transfer_table(body: schemas.TransferRequest,
                   user: CurrentUser = Depends(require_roles(WAITER, CASHIER))):
    return ok(TableService.transfer_table(user.id, body.from_table_id, body.to_table_id), "Chuyển bàn thành công")


@router.post("/tables/merge", tags=["UC-04/05/06/14 Bàn"], summary="UC-06 Gộp bàn (W,C)")
def merge_tables(body: schemas.MergeRequest,
                 user: CurrentUser = Depends(require_roles(WAITER, CASHIER))):
    return ok(TableService.merge_tables(user.id, body.source_table_id, body.target_table_id), "Gộp bàn thành công")


@router.post("/tables/{table_id}/open", tags=["UC-04/05/06/14 Bàn"], summary="UC-05 Mở bàn (W)")
def open_table(body: schemas.OpenTableRequest, table_id: IdPath,
               user: CurrentUser = Depends(require_roles(WAITER))):
    return ok(TableService.open_table(user.id, table_id, body.guest_count, body.note), "Mở bàn thành công", 201)


@router.patch("/tables/{table_id}/clean", tags=["UC-04/05/06/14 Bàn"], summary="UC-14 Xác nhận dọn bàn (W)")
def clean_table(table_id: IdPath, user: CurrentUser = Depends(require_roles(WAITER))):
    return ok(TableService.mark_cleaned(user.id, table_id), "Bàn đã sẵn sàng")


# ======================= 4.2 Thực đơn và đơn hàng =======================
@router.get("/menu", tags=["UC-07/11 Thực đơn"], summary="UC-07/11 Xem thực đơn (tất cả)")
def list_menu(category: Optional[str] = None, available: Optional[bool] = None,
              user: CurrentUser = Depends(require_roles(*ALL_ROLES))):
    return ok(MenuService.list_menu(category, available))


@router.patch("/menu/{item_id}/availability", tags=["UC-07/11 Thực đơn"], summary="UC-11 Báo hết / mở bán (K,M)")
def set_availability(body: schemas.AvailabilityRequest, item_id: IdPath,
                     user: CurrentUser = Depends(require_roles(KITCHEN, MANAGER))):
    return ok(MenuService.set_availability(user.id, item_id, body.is_available), "Cập nhật tình trạng món thành công")


@router.get("/orders/{order_id}", tags=["UC-07/08/10/12 Đơn hàng"], summary="Xem chi tiết đơn (W,C,M)")
def get_order(order_id: IdPath, user: CurrentUser = Depends(require_roles(WAITER, CASHIER, MANAGER))):
    return ok(OrderService.get_order_detail(order_id))


@router.post("/orders/{order_id}/items", tags=["UC-07/08/10/12 Đơn hàng"], summary="UC-07 Gọi món / gọi thêm (W)")
def add_items(body: schemas.AddItemsRequest, order_id: IdPath,
              user: CurrentUser = Depends(require_roles(WAITER))):
    items = [i.model_dump() for i in body.items]
    return ok(OrderService.add_items(user.id, order_id, items), "Gọi món thành công", 201)


@router.patch("/order-items/{item_id}", tags=["UC-07/08/10/12 Đơn hàng"], summary="UC-08 Sửa số lượng (W)")
def update_item(body: schemas.UpdateItemRequest, item_id: IdPath,
                user: CurrentUser = Depends(require_roles(WAITER))):
    note_provided = "note" in body.model_fields_set
    return ok(OrderService.update_item_qty(user.id, item_id, body.quantity, body.note, note_provided),
              "Cập nhật món thành công")


# ======================= 4.3 Điều chỉnh, chế biến, thanh toán =======================
@router.post("/order-items/{item_id}/cancel", tags=["UC-07/08/10/12 Đơn hàng"], summary="UC-08 Hủy món (W,M)")
def cancel_item(item_id: IdPath, body: Optional[schemas.CancelItemRequest] = Body(default=None),
                user: CurrentUser = Depends(require_roles(WAITER, MANAGER))):
    reason = body.reason if body else None
    return ok(OrderService.cancel_item(user.id, user.role, item_id, reason), "Hủy món thành công")


@router.get("/kitchen/items", tags=["UC-09/10 Chế biến, phục vụ"], summary="UC-09 Hàng đợi Bếp/Quầy (K)")
def kitchen_items(category: Optional[str] = None, user: CurrentUser = Depends(require_roles(KITCHEN))):
    return ok(OrderService.list_kitchen_queue(category))


@router.patch("/order-items/{item_id}/status", tags=["UC-09/10 Chế biến, phục vụ"],
              summary="UC-09 Cập nhật chế biến PREPARING|READY (K)")
def update_item_status(body: schemas.ItemStatusRequest, item_id: IdPath,
                       user: CurrentUser = Depends(require_roles(KITCHEN))):
    return ok(OrderService.update_item_status(user.id, item_id, body.status), "Cập nhật trạng thái thành công")


@router.patch("/order-items/{item_id}/serve", tags=["UC-09/10 Chế biến, phục vụ"], summary="UC-10 Xác nhận phục vụ (W)")
def serve_item(item_id: IdPath, user: CurrentUser = Depends(require_roles(WAITER))):
    return ok(OrderService.mark_served(user.id, item_id), "Đã xác nhận phục vụ")


@router.post("/orders/{order_id}/invoice", tags=["UC-12/13 Thanh toán"], summary="UC-12 Lập hóa đơn (C)")
def create_invoice(order_id: IdPath, body: Optional[schemas.CreateInvoiceRequest] = Body(default=None),
                   user: CurrentUser = Depends(require_roles(CASHIER))):
    discount = body.discount_amount if body else 0
    return ok(BillingService.create_invoice(user.id, order_id, discount), "Lập hóa đơn thành công", 201)


@router.get("/invoices/{invoice_id}", tags=["UC-12/13 Thanh toán"], summary="UC-12/13 Xem hóa đơn (C,M)")
def get_invoice(invoice_id: IdPath, user: CurrentUser = Depends(require_roles(CASHIER, MANAGER))):
    return ok(BillingService.get_invoice(invoice_id))


@router.post("/invoices/{invoice_id}/pay", tags=["UC-12/13 Thanh toán"], summary="UC-13 Thanh toán (C)")
def pay_invoice(body: schemas.PayRequest, invoice_id: IdPath,
                user: CurrentUser = Depends(require_roles(CASHIER))):
    return ok(BillingService.confirm_payment(user.id, invoice_id, body.method, body.amount), "Thanh toán thành công")
