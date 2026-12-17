"""UserService — UC-03 Quản lý tài khoản (FR-02, QT-09)."""
from app import dto, errors
from app.core.security import PasswordHasher
from app.core.unit_of_work import UnitOfWork


class UserService:
    @staticmethod
    def list_users() -> list[dict]:
        with UnitOfWork() as uow:
            return [dto.user_view(u) for u in uow.users.list_all()]

    @staticmethod
    def create_user(actor_id: int, username: str, password: str, full_name: str, role: str) -> dict:
        with UnitOfWork(write=True) as uow:
            if uow.users.get_by_username(username) is not None:
                raise errors.conflict(errors.USERNAME_TAKEN, "Tên đăng nhập đã tồn tại")
            new_id = uow.users.insert(username, PasswordHasher.hash(password), full_name, role)
            user = uow.users.get(new_id)
            uow.audit.log(actor_id, "USER_CREATE", "user", new_id,
                          {"after": dto.user_view(user)})  # không ghi mật khẩu
            return dto.user_view(user)

    @staticmethod
    def update_user(actor_id: int, user_id: int, full_name=None, role=None, is_active=None) -> dict:
        with UnitOfWork(write=True) as uow:
            user = uow.users.get(user_id)
            if user is None:
                raise errors.not_found("tài khoản")
            if user_id == actor_id and (is_active is False or (role is not None and role != "MANAGER")):
                raise errors.conflict(errors.USER_SELF_LOCK,
                                      "Không thể tự khóa hoặc tự hạ quyền tài khoản đang đăng nhập")
            fields = {}
            if full_name is not None:
                fields["full_name"] = full_name
            if role is not None:
                fields["role"] = role
            if is_active is not None:
                fields["is_active"] = 1 if is_active else 0
            before = dto.user_view(user)
            uow.users.update(user_id, fields)
            after = dto.user_view(uow.users.get(user_id))
            uow.audit.log(actor_id, "USER_UPDATE", "user", user_id, {"before": before, "after": after})
            return after
