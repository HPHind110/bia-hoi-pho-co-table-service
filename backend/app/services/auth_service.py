"""AuthService — UC-01 Đăng nhập, UC-02 Đăng xuất (FR-01, QT-09).

Tuần tự thiết kế: FullA.docx Hình 5.3 / mục 5.4.1:
API -> AuthService.login -> UserRepository.get_by_username -> PasswordHasher.verify
    -> SessionStore.create -> trả token, user, expires_at.
"""
from app import dto, errors
from app.core.security import PasswordHasher
from app.core.session_store import session_store
from app.core.unit_of_work import UnitOfWork


class AuthService:
    @staticmethod
    def login(username: str, password: str) -> dict:
        with UnitOfWork(write=True) as uow:
            user = uow.users.get_by_username(username)
            if user is None or not PasswordHasher.verify(password, user["password_hash"]):
                raise errors.invalid_credentials()
            if not user["is_active"]:
                raise errors.account_locked()
            uow.audit.log(user["id"], "LOGIN", "user", user["id"], {"username": user["username"]})
        # Cấp token sau khi giao dịch đã COMMIT
        token, expires_at = session_store.create(user["id"])
        return {
            "token": token,
            "user": dto.user_view(user),
            "expires_at": expires_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }

    @staticmethod
    def logout(user_id: int, token: str) -> dict:
        session_store.revoke(token)
        with UnitOfWork(write=True) as uow:
            uow.audit.log(user_id, "LOGOUT", "user", user_id, {})
        return {"logged_out": True}
