"""Shared API dependencies: DB session, authenticated user, role guards."""
from __future__ import annotations

from collections.abc import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .security import decode_token

bearer = HTTPBearer(auto_error=False)

ROLE_LABELS = {
    "admin": "System administrator",
    "manager": "Factory manager",
    "engineer": "Maintenance engineer",
    "technician": "Technician",
    "analyst": "Data analyst",
}


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentication required")
    try:
        payload = decode_token(creds.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please sign in again")
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid credentials")
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is inactive")
    return user


def require_roles(*roles: str) -> Callable:
    """Dependency factory: allow only the listed roles."""

    def guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role does not permit this action")
        return user

    return guard


# Convenience guards used across routers
viewer = require_roles("admin", "manager", "engineer", "technician", "analyst")
operator = require_roles("admin", "manager", "engineer", "technician")
analyst_plus = require_roles("admin", "manager", "engineer", "analyst")
admin_only = require_roles("admin")
