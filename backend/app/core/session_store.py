"""SessionStore — token phiên ngẫu nhiên lưu phía máy chủ (FullA.docx mục 5.2, 5.7).

- Token ngẫu nhiên (secrets.token_urlsafe), hết hạn sau SESSION_HOURS (mặc định 8 giờ).
- Lưu trong bộ nhớ tiến trình: khởi động lại máy chủ -> mọi token cũ mất hiệu lực (đúng thiết kế).
- Chỉ lưu user_id; vai trò và is_active được đọc lại từ DB ở MỖI request (deps.get_current_user).
"""
import secrets
import threading
from datetime import datetime, timedelta, timezone

from app import config


class SessionStore:
    def __init__(self):
        self._sessions: dict[str, tuple[int, datetime]] = {}
        self._lock = threading.Lock()

    def create(self, user_id: int) -> tuple[str, datetime]:
        token = secrets.token_urlsafe(32)
        expires_at = datetime.now(timezone.utc) + timedelta(hours=config.SESSION_HOURS)
        with self._lock:
            self._purge_expired()
            self._sessions[token] = (user_id, expires_at)
        return token, expires_at

    def get_user_id(self, token: str) -> int | None:
        with self._lock:
            entry = self._sessions.get(token)
            if entry is None:
                return None
            user_id, expires_at = entry
            if expires_at <= datetime.now(timezone.utc):
                del self._sessions[token]
                return None
            return user_id

    def revoke(self, token: str) -> bool:
        with self._lock:
            return self._sessions.pop(token, None) is not None

    def clear(self):
        with self._lock:
            self._sessions.clear()

    def _purge_expired(self):
        now = datetime.now(timezone.utc)
        for t in [t for t, (_, exp) in self._sessions.items() if exp <= now]:
            del self._sessions[t]


session_store = SessionStore()
