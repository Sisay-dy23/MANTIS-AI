"""Password hashing (PBKDF2-HMAC-SHA256) and JWT issuance/verification.

PBKDF2 is used from the standard library so the demo has no compiled crypto dependency; the cost factor is
OWASP-recommended for SHA-256. Passwords are never stored or logged in plaintext.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt

from .config import settings

ITERATIONS = 240_000
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return f"pbkdf2_sha256${ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iterations, salt_hex, digest_hex = stored.split("$")
        if scheme != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(iterations))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, AttributeError):
        return False


def create_access_token(user_id: int, role: str) -> tuple[str, int]:
    expires_in = settings.token_ttl_hours * 3600
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=expires_in)).timestamp()),
        "iss": "mantis-ai",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM), expires_in


def decode_token(token: str) -> dict:
    return jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM], issuer="mantis-ai")


def hash_device_key(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def generate_device_key() -> str:
    return "mts_live_" + secrets.token_urlsafe(32)
