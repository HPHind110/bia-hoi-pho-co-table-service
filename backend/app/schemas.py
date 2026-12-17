"""Mô hình request (kiểm tra dữ liệu vào) — API Contract mục 4, 9.

- ID, số lượng, số khách: số nguyên dương, KHÔNG nhận chuỗi/số thực (strict).
- Tiền: số nguyên không âm.
- Không có trường unit_price, approved_by, cashier_id, actor_id, role của người gọi:
  backend không nhận các giá trị này từ client (danh tính lấy từ phiên).
- Lỗi kiểm tra dữ liệu được chuẩn hóa về HTTP 400 (main.py).
"""
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints, model_validator

PosInt = Annotated[int, Field(strict=True, gt=0)]
NonNegInt = Annotated[int, Field(strict=True, ge=0)]
StrictBoolean = Annotated[bool, Field(strict=True)]
Note = Annotated[str, StringConstraints(max_length=500)]
Role = Literal["MANAGER", "WAITER", "KITCHEN", "CASHIER"]


# UC-01
class LoginRequest(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=200)]


# UC-03
class UserCreateRequest(BaseModel):
    username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=50,
                                                pattern=r"^[A-Za-z0-9_.\-]+$")]
    password: Annotated[str, StringConstraints(min_length=6, max_length=200)]
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    role: Role


class UserUpdateRequest(BaseModel):
    full_name: Optional[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]] = None
    role: Optional[Role] = None
    is_active: Optional[StrictBoolean] = None

    @model_validator(mode="after")
    def at_least_one(self):
        if not any(v is not None for v in (self.full_name, self.role, self.is_active)):
            raise ValueError("Cần ít nhất một trường: full_name, role hoặc is_active")
        return self


# UC-05
class OpenTableRequest(BaseModel):
    guest_count: PosInt
    note: Optional[Note] = None


# UC-06
class TransferRequest(BaseModel):
    from_table_id: PosInt
    to_table_id: PosInt


class MergeRequest(BaseModel):
    source_table_id: PosInt
    target_table_id: PosInt


# UC-11
class AvailabilityRequest(BaseModel):
    is_available: StrictBoolean


# UC-07
class OrderItemInput(BaseModel):
    menu_item_id: PosInt
    quantity: PosInt
    note: Optional[Note] = None


class AddItemsRequest(BaseModel):
    items: Annotated[list[OrderItemInput], Field(min_length=1, max_length=100)]


# UC-08
class UpdateItemRequest(BaseModel):
    quantity: PosInt
    note: Optional[Note] = None


class CancelItemRequest(BaseModel):
    reason: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]] = None


# UC-09
class ItemStatusRequest(BaseModel):
    status: Literal["PREPARING", "READY"]


# UC-12
class CreateInvoiceRequest(BaseModel):
    discount_amount: NonNegInt = 0


# UC-13
class PayRequest(BaseModel):
    method: Literal["CASH", "TRANSFER"]
    amount: NonNegInt
