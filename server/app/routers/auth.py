from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import ROLE_LABELS, get_current_user
from ..models import User, utcnow
from ..schemas import LoginRequest, PasswordChange
from ..security import create_access_token, hash_password, verify_password
from ..services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def user_out(user: User) -> dict:
    return {
        "id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role,
        "role_label": ROLE_LABELS.get(user.role, user.role), "factory_id": user.factory_id,
        "is_active": user.is_active,
        "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
    }


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        # Same response for unknown user and bad password: no account enumeration.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been deactivated")
    token, expires_in = create_access_token(user.id, user.role)
    user.last_login_at = utcnow()
    audit(db, user.id, "auth.login", "user", user.id)
    db.commit()
    return {"access_token": token, "token_type": "bearer", "expires_in": expires_in, "user": user_out(user)}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return user_out(user)


@router.post("/logout")
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    audit(db, user.id, "auth.logout", "user", user.id)
    db.commit()
    return {"ok": True}


@router.post("/password")
def change_password(payload: PasswordChange, user: User = Depends(get_current_user),
                    db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    user.password_hash = hash_password(payload.new_password)
    audit(db, user.id, "auth.password_changed", "user", user.id)
    db.commit()
    return {"ok": True}
