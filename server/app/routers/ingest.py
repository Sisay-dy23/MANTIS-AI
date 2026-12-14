"""Telemetry ingest and demo simulation control.

Ingest contract (deliberately simple so a low-cost gateway can implement it over HTTPS with store-and-forward):

    POST /api/ingest/readings
    X-Device-Key: mts_live_...
    {"readings": [{"machine_tag": "EEG-KLT-CNC-014", "recorded_at": "2026-12-14T08:00:00",
                   "vibration_mm_s": 3.4, "temperature_c": 47.2, "pressure_bar": 5.6,
                   "current_a": 18.4, "rpm": 5980}]}

The key is scoped to one factory: a gateway cannot write readings for another plant's assets.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_roles
from ..models import DeviceKey, Factory, Machine, SensorReading, User, utcnow
from ..schemas import IngestBatch
from ..security import hash_device_key
from ..services import analyze_machine, audit, data_mode, sync_alerts, advance_simulation

router = APIRouter(tags=["ingest"])

simulation_operator = require_roles("admin", "engineer")


@router.post("/ingest/readings")
def ingest(payload: IngestBatch, x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
           db: Session = Depends(get_db)):
    if not x_device_key:
        raise HTTPException(401, "A device key is required in the X-Device-Key header")
    key = db.scalar(select(DeviceKey).where(DeviceKey.key_hash == hash_device_key(x_device_key)))
    if key is None or not key.is_active:
        raise HTTPException(401, "Invalid or revoked device key")
    factory = db.get(Factory, key.factory_id)
    machines = {m.tag: m for m in db.scalars(select(Machine).where(Machine.factory_id == key.factory_id)).all()}

    accepted, skipped, rejected = 0, 0, []
    affected: dict[int, Machine] = {}
    for item in payload.readings:
        machine = machines.get(item.machine_tag.upper())
        if machine is None:
            rejected.append({"machine_tag": item.machine_tag, "reason": "unknown asset for this factory"})
            continue
        recorded_at = item.recorded_at or utcnow()
        if recorded_at.tzinfo is not None:
            recorded_at = recorded_at.replace(tzinfo=None)
        duplicate = db.scalar(select(SensorReading.id).where(
            SensorReading.machine_id == machine.id, SensorReading.recorded_at == recorded_at))
        if duplicate:
            skipped += 1
            continue
        db.add(SensorReading(
            machine_id=machine.id, recorded_at=recorded_at, source="live",
            vibration_mm_s=item.vibration_mm_s, temperature_c=item.temperature_c,
            pressure_bar=item.pressure_bar, current_a=item.current_a, rpm=item.rpm,
            operating_hours=item.operating_hours if item.operating_hours is not None else machine.operating_hours,
        ))
        if item.operating_hours is not None:
            machine.operating_hours = item.operating_hours
        affected[machine.id] = machine
        accepted += 1

    db.flush()
    alerts_created = 0
    for machine in affected.values():
        analysis = analyze_machine(db, machine, persist=False)
        from ..models import HealthSnapshot
        snapshot = HealthSnapshot(
            machine_id=machine.id, computed_at=analysis.computed_at,
            health_score=analysis.health_score, risk_level=analysis.risk_level,
            anomaly_score=analysis.anomaly_score, confidence=analysis.confidence,
            readings_used=analysis.readings_used, model_version=analysis.model_version,
            factors=analysis.factors, recommendation=analysis.recommendation,
        )
        db.add(snapshot)
        db.flush()
        from ..services import maintenance_overdue_days
        overdue_days, due_count = maintenance_overdue_days(db, machine.id)
        alerts_created += len(sync_alerts(db, machine, analysis, snapshot.id, due_count))

    key.last_seen_at = utcnow()
    audit(db, None, "ingest.readings", "device_key", key.id,
          {"accepted": accepted, "skipped": skipped, "rejected": len(rejected), "factory": factory.code})
    db.commit()
    return {
        "accepted": accepted, "skipped_duplicates": skipped, "rejected": rejected,
        "machines_updated": len(affected), "alerts_created": alerts_created,
        "device_key_prefix": key.key_prefix, "factory": factory.code,
        "data_mode": data_mode(db),
    }


@router.post("/demo/advance")
def advance(steps: int = 1, db: Session = Depends(get_db), user: User = Depends(simulation_operator)):
    if data_mode(db) != "demo":
        raise HTTPException(409, "Simulation is only available in DEMO mode")
    result = advance_simulation(db, steps)
    audit(db, user.id, "demo.advance", "fleet", steps, {"readings": result["readings_added"]})
    db.commit()
    return result


@router.post("/demo/reset")
def reset(db: Session = Depends(get_db), user: User = Depends(require_roles("admin"))):
    """Delete and regenerate the demo fleet. Admin-only and explicit."""
    from sqlalchemy import delete

    from ..models import (
        Alert, AuditLog, DeviceKey, Factory, HealthSnapshot, Machine, MaintenanceTask, SensorReading,
        SystemSetting, User as UserModel,
    )
    from ..seed import seed_if_empty

    # Children before parents: work orders and snapshots reference alerts, and audit rows reference users.
    for model in (AuditLog, MaintenanceTask, Alert, HealthSnapshot, SensorReading, Machine, DeviceKey,
                  UserModel, Factory, SystemSetting):
        db.execute(delete(model))
    db.commit()
    seed_if_empty(db)
    return {"ok": True, "message": "Demo fleet regenerated from the deterministic seed."}
