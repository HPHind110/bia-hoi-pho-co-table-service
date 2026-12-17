"""Xác thực và phân quyền ở tầng API (APIController, FullA.docx mục 5.2, 5.7.1; QT-09).

- Lấy token từ header Authorization: Bearer <token>.
- Mỗi request đọc lại user từ DB để kiểm tra is_active và role hiện hành.
- Không nhận danh tính/quyền từ body.
"""
from dataclasses import dataclass

from fastapi import Depends, Request

from app import errors
from app.core.session_store import session_store
from app.core.unit_of_work import UnitOfWork

WAITER, KITCHEN, CASHIER, MANAGER = "WAITER", "KITCHEN", "CASHIER", "MANAGER"
ALL_ROLES = (WAITER, KITCHEN, CASHIER, MANAGER)


@dataclass(frozen=True)
class CurrentUser:
    id: int
    username: str
    full_name: str
    role: str
    token: str


def _extract_token(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise errors.unauthorized("Thiếu token xác thực")
    return token.strip()


def get_current_user(request: Request) -> CurrentUser:
    token = _extract_token(request)
    user_id = session_store.get_user_id(token)
    if user_id is None:
        raise errors.unauthorized()
    with UnitOfWork() as uow:
        user = uow.users.get(user_id)
    if user is None:
        session_store.revoke(token)
        raise errors.unauthorized()
    if not user["is_active"]:
        raise errors.account_locked()
    return CurrentUser(user["id"], user["username"], user["full_name"], user["role"], token)


def require_roles(*roles: str):
    """Dependency: chỉ cho phép các vai trò được liệt kê (ma trận quyền mục 5.7.1)."""

    def checker(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in roles:
            raise errors.forbidden()
        return user

    return checker
