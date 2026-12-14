from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import admin_only, get_current_user, viewer
from ..models import Alert, AuditLog, DeviceKey, Factory, Machine, MaintenanceTask, SensorReading, User
from ..schemas import DeviceKeyCreate, SettingsUpdate, UserCreate, UserUpdate
from ..security import generate_device_key, hash_device_key, hash_password
from ..services import (
    DEFAULT_ROI,
    audit,
    data_mode,
    get_setting,
    roi_assumptions,
    set_setting,
)
from .auth import user_out

router = APIRouter(tags=["administration"])


@router.get("/users")
def list_users(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    users = db.scalars(select(User).order_by(User.full_name)).all()
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    return [{
        **user_out(u),
        "factory": factories[u.factory_id].name if u.factory_id in factories else "All plants",
    } for u in users]


@router.post("/users")
def create_user(payload: UserCreate, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    if db.scalar(select(User).where(User.email == payload.email.lower())):
        raise HTTPException(409, "A user with this email already exists")
    if payload.factory_id and db.get(Factory, payload.factory_id) is None:
        raise HTTPException(404, "Factory not found")
    new_user = User(
        email=payload.email.lower(), full_name=payload.full_name, role=payload.role,
        factory_id=payload.factory_id, password_hash=hash_password(payload.password),
    )
    db.add(new_user)
    audit(db, user.id, "user.created", "user", new_user.email, {"role": payload.role})
    db.commit()
    return user_out(new_user)


@router.patch("/users/{user_id}")
def update_user(user_id: int, payload: UserUpdate, db: Session = Depends(get_db),
                user: User = Depends(admin_only)):
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(404, "User not found")
    changes = payload.model_dump(exclude_unset=True)
    if target.id == user.id and changes.get("is_active") is False:
        raise HTTPException(422, "You cannot deactivate your own account")
    if "password" in changes and changes["password"]:
        target.password_hash = hash_password(changes.pop("password"))
    for key, value in changes.items():
        setattr(target, key, value)
    audit(db, user.id, "user.updated", "user", target.id, {"fields": list(changes)})
    db.commit()
    return user_out(target)


@router.get("/audit")
def audit_log(limit: int = Query(default=100, ge=1, le=500), db: Session = Depends(get_db),
              _: User = Depends(admin_only)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)).all()
    users = {u.id: u for u in db.scalars(select(User)).all()}
    return [{
        "id": r.id, "action": r.action, "entity_type": r.entity_type, "entity_id": r.entity_id,
        "detail": r.detail, "created_at": r.created_at.isoformat(),
        "user": users[r.user_id].full_name if r.user_id in users else "system",
    } for r in rows]


@router.get("/settings")
def read_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return {
        "data_mode": data_mode(db),
        "roi_assumptions": roi_assumptions(db),
        "alert_thresholds": get_setting(db, "alert_thresholds", {}),
        "demo_autoplay": bool(get_setting(db, "demo_autoplay", False)),
        "model_version": settings.model_version,
        "analytics_window": settings.analytics_window,
        "demo_interval_hours": settings.demo_interval_hours,
        "demo_days": settings.demo_days,
        "can_edit": user.role == "admin",
        "defaults": {"roi_assumptions": DEFAULT_ROI},
    }


@router.patch("/settings")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db),
                    user: User = Depends(admin_only)):
    if payload.data_mode:
        set_setting(db, "data_mode", payload.data_mode)
        audit(db, user.id, "settings.data_mode", "system", payload.data_mode)
    if payload.roi_assumptions is not None:
        merged = {**roi_assumptions(db), **{k: float(v) for k, v in payload.roi_assumptions.items()}}
        set_setting(db, "roi_assumptions", merged)
        audit(db, user.id, "settings.roi_updated", "system", "roi", {"keys": list(payload.roi_assumptions)})
    if payload.alert_thresholds is not None:
        set_setting(db, "alert_thresholds", payload.alert_thresholds)
        audit(db, user.id, "settings.thresholds_updated", "system", "thresholds")
    if payload.demo_autoplay is not None:
        set_setting(db, "demo_autoplay", bool(payload.demo_autoplay))
    db.commit()
    return read_settings(db, user)


@router.get("/device-keys")
def list_device_keys(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    keys = db.scalars(select(DeviceKey).order_by(DeviceKey.created_at.desc())).all()
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    return [{
        "id": k.id, "name": k.name, "prefix": k.key_prefix, "factory": factories[k.factory_id].name
        if k.factory_id in factories else "—", "is_active": k.is_active,
        "last_seen_at": k.last_seen_at.isoformat() if k.last_seen_at else None,
        "created_at": k.created_at.isoformat(),
    } for k in keys]


@router.post("/device-keys")
def create_device_key(payload: DeviceKeyCreate, db: Session = Depends(get_db),
                      user: User = Depends(admin_only)):
    if db.get(Factory, payload.factory_id) is None:
        raise HTTPException(404, "Factory not found")
    raw = generate_device_key()
    key = DeviceKey(name=payload.name, key_hash=hash_device_key(raw), key_prefix=raw[:16],
                    factory_id=payload.factory_id)
    db.add(key)
    audit(db, user.id, "device_key.created", "device_key", payload.name)
    db.commit()
    return {"id": key.id, "key": raw,
            "notice": "This key is shown once. Store it in the gateway's secret store; only a hash is retained."}


@router.post("/device-keys/{key_id}/revoke")
def revoke_device_key(key_id: int, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    key = db.get(DeviceKey, key_id)
    if key is None:
        raise HTTPException(404, "Key not found")
    key.is_active = False
    audit(db, user.id, "device_key.revoked", "device_key", key_id)
    db.commit()
    return {"ok": True}


@router.get("/system/status")
def system_status(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    mode = data_mode(db)
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "model_version": settings.model_version,
        "data_mode": mode,
        "database": "sqlite" if settings.database_url.startswith("sqlite") else "postgresql",
        "counts": {
            "machines": db.scalar(select(func.count(Machine.id))) or 0,
            "readings": db.scalar(select(func.count(SensorReading.id))) or 0,
            "users": db.scalar(select(func.count(User.id))) or 0,
            "alerts": db.scalar(select(func.count(Alert.id))) or 0,
            "work_orders": db.scalar(select(func.count(MaintenanceTask.id))) or 0,
        },
        "sensors_live": db.scalar(
            select(SensorReading.id).where(SensorReading.source == "live").limit(1)
        ) is not None,
        "notice": (
            "Demo mode: every telemetry value and cost in this environment is simulated."
            if mode == "demo" else
            "Live mode: telemetry is accepted only through the authenticated ingest API. "
            "No physical gateway is bundled with this software."
        ),
        "ingest": {
            "method": "POST",
            "path": f"{settings.api_prefix}/ingest/readings",
            "auth": "X-Device-Key header (per-gateway key, scoped to one factory)",
            "max_batch": 1000,
        },
        "role": user.role,
    }
