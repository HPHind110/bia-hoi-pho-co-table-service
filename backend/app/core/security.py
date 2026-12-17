"""PasswordHasher — băm mật khẩu có salt (FullA.docx mục 5.2, từ điển dữ liệu users.password_hash).

PBKDF2-HMAC-SHA256 của thư viện chuẩn Python, 200.000 vòng, salt ngẫu nhiên 16 byte.
Định dạng lưu: pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>
"""
import hashlib
import hmac
import secrets

ALGO = "pbkdf2_sha256"
ITERATIONS = 200_000


class PasswordHasher:
    @staticmethod
    def hash(password: str) -> str:
        salt = secrets.token_bytes(16)
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, ITERATIONS)
        return f"{ALGO}${ITERATIONS}${salt.hex()}${digest.hex()}"

    @staticmethod
    def verify(password: str, stored: str) -> bool:
        try:
            algo, iterations, salt_hex, hash_hex = stored.split("$")
            if algo != ALGO:
                return False
            digest = hashlib.pbkdf2_hmac(
                "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
            )
            return hmac.compare_digest(digest.hex(), hash_hex)
        except (ValueError, AttributeError):
            return False
