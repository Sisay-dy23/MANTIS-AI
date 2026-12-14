from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import admin_only, get_current_user, operator, viewer
from ..models import (
    Alert,
    Factory,
    HealthSnapshot,
    Machine,
    MaintenanceTask,
    SensorReading,
    User,
    utcnow,
)
from ..schemas import FactoryCreate, MachineCreate, MachineUpdate
from ..services import (
    analyze_machine,
    audit,
    latest_snapshots,
    load_readings,
    maintenance_overdue_days,
)

router = APIRouter(tags=["machines"])

STATUSES = ["running", "idle", "maintenance", "fault", "offline"]


def factory_out(f: Factory) -> dict:
    return {"id": f.id, "name": f.name, "code": f.code, "city": f.city, "country": f.country,
            "size_class": f.size_class}


def machine_base(m: Machine, factory: Factory | None, snap: HealthSnapshot | None) -> dict:
    return {
        "id": m.id, "tag": m.tag, "name": m.name, "category": m.category,
        "factory_id": m.factory_id, "factory": factory.name if factory else "—",
        "factory_code": factory.code if factory else "—",
        "line": m.line, "manufacturer": m.manufacturer, "model": m.model,
        "serial_number": m.serial_number, "installed_at": m.installed_at.isoformat(),
        "operating_hours": m.operating_hours, "status": m.status, "criticality": m.criticality,
        "limits": m.limits or {},
        "health_score": round(snap.health_score, 1) if snap else None,
        "risk_level": snap.risk_level if snap else None,
        "confidence": snap.confidence if snap else None,
        "assessed_at": snap.computed_at.isoformat() if snap else None,
        "anomaly_score": snap.anomaly_score if snap else None,
        "primary_factor": (snap.factors[0]["label"] if snap and snap.factors else "No material deviation"),
    }


@router.get("/factories")
def list_factories(db: Session = Depends(get_db), _: User = Depends(viewer)):
    factories = db.scalars(select(Factory).order_by(Factory.name)).all()
    counts = dict(db.execute(
        select(Machine.factory_id, func.count(Machine.id)).group_by(Machine.factory_id)
    ).all())
    return [{**factory_out(f), "machine_count": counts.get(f.id, 0)} for f in factories]


@router.post("/factories")
def create_factory(payload: FactoryCreate, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    if db.scalar(select(Factory).where(Factory.code == payload.code.upper())):
        raise HTTPException(409, "A factory with this code already exists")
    factory = Factory(**{**payload.model_dump(), "code": payload.code.upper()})
    db.add(factory)
    audit(db, user.id, "factory.created", "factory", payload.code)
    db.commit()
    return factory_out(factory)


@router.get("/machines")
def list_machines(
    factory_id: int | None = None,
    status: str | None = Query(default=None),
    risk: str | None = None,
    category: str | None = None,
    q: str | None = None,
    sort: str = "risk",
    db: Session = Depends(get_db),
    _: User = Depends(viewer),
):
    stmt = select(Machine)
    if factory_id:
        stmt = stmt.where(Machine.factory_id == factory_id)
    if status and status in STATUSES:
        stmt = stmt.where(Machine.status == status)
    if category:
        stmt = stmt.where(Machine.category == category)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(func.lower(Machine.tag).like(like) | func.lower(Machine.name).like(like)
                          | func.lower(Machine.category).like(like))
    machines = list(db.scalars(stmt.order_by(Machine.tag)).all())
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    snaps = latest_snapshots(db, [m.id for m in machines])
    rows = [machine_base(m, factories.get(m.factory_id), snaps.get(m.id)) for m in machines]
    if risk:
        rows = [r for r in rows if r["risk_level"] == risk]
    if sort == "health":
        rows.sort(key=lambda r: (r["health_score"] is None, r["health_score"] or 0))
    elif sort == "name":
        rows.sort(key=lambda r: r["name"])
    else:
        order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
        rows.sort(key=lambda r: (order.get(r["risk_level"] or "low", 4), r["health_score"] or 100))
    return {
        "machines": rows,
        "categories": sorted({m.category for m in db.scalars(select(Machine)).all()}),
        "counts": {
            "total": len(rows),
            "by_risk": {k: sum(1 for r in rows if r["risk_level"] == k)
                        for k in ("low", "medium", "high", "critical")},
        },
    }


@router.get("/machines/{machine_id}")
def machine_detail(machine_id: int, db: Session = Depends(get_db), _: User = Depends(viewer)):
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise HTTPException(404, "Machine not found")
    factory = db.get(Factory, machine.factory_id)
    analysis = analyze_machine(db, machine, persist=False)
    snaps = db.scalars(
        select(HealthSnapshot).where(HealthSnapshot.machine_id == machine.id)
        .order_by(HealthSnapshot.computed_at.desc()).limit(30)
    ).all()
    history = [{"computed_at": s.computed_at.isoformat(), "health_score": round(s.health_score, 1),
                "risk_level": s.risk_level, "confidence": s.confidence,
                "anomaly_score": round(s.anomaly_score, 3)} for s in reversed(snaps)]
    tasks = db.scalars(
        select(MaintenanceTask).where(MaintenanceTask.machine_id == machine.id)
        .order_by(MaintenanceTask.scheduled_for.desc().nullslast()).limit(20)
    ).all()
    alerts = db.scalars(
        select(Alert).where(Alert.machine_id == machine.id).order_by(Alert.detected_at.desc()).limit(15)
    ).all()
    overdue_days, due_count = maintenance_overdue_days(db, machine.id)
    last_reading = db.scalar(
        select(SensorReading).where(SensorReading.machine_id == machine.id)
        .order_by(SensorReading.recorded_at.desc())
    )
    last_maintenance = db.scalar(
        select(MaintenanceTask).where(
            MaintenanceTask.machine_id == machine.id, MaintenanceTask.status == "completed"
        ).order_by(MaintenanceTask.completed_at.desc())
    )
    return {
        "machine": {
            **machine_base(machine, factory, None),
            "limits": machine.limits or {},
        },
        "factory": factory_out(factory) if factory else None,
        "analysis": analysis.to_dict(),
        "health_history": history,
        "maintenance": [{
            "id": t.id, "title": t.title, "task_type": t.task_type, "priority": t.priority,
            "status": "overdue" if (t.status != "completed" and t.scheduled_for and t.scheduled_for < utcnow()) else t.status,
            "assigned_to": t.assigned_to,
            "scheduled_for": t.scheduled_for.isoformat() if t.scheduled_for else None,
            "completed_at": t.completed_at.isoformat() if t.completed_at else None,
            "actual_hours": t.actual_hours, "actual_cost": t.actual_cost,
            "estimated_cost": t.estimated_cost, "findings": t.findings,
            "parts_replaced": t.parts_replaced or [],
        } for t in tasks],
        "alerts": [{
            "id": a.id, "severity": a.severity, "status": a.status, "title": a.title,
            "detected_at": a.detected_at.isoformat(), "possible_cause": a.possible_cause,
            "recommended_action": a.recommended_action,
        } for a in alerts],
        "last_reading_at": last_reading.recorded_at.isoformat() if last_reading else None,
        "last_maintenance_at": last_maintenance.completed_at.isoformat() if last_maintenance else None,
        "overdue_days": round(overdue_days, 1),
        "overdue_tasks": due_count,
    }


@router.get("/machines/{machine_id}/readings")
def machine_readings(machine_id: int, hours: int = Query(default=168, ge=6, le=24 * 120),
                     db: Session = Depends(get_db), _: User = Depends(viewer)):
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise HTTPException(404, "Machine not found")
    since = utcnow() - timedelta(hours=hours)
    rows = db.scalars(
        select(SensorReading).where(SensorReading.machine_id == machine_id, SensorReading.recorded_at >= since)
        .order_by(SensorReading.recorded_at)
    ).all()
    analysis = analyze_machine(db, machine, persist=False)
    return {
        "machine_id": machine_id,
        "series": [{
            "t": r.recorded_at.isoformat(),
            "vibration_mm_s": r.vibration_mm_s, "temperature_c": r.temperature_c,
            "pressure_bar": r.pressure_bar, "current_a": r.current_a, "rpm": r.rpm,
            "operating_hours": r.operating_hours, "source": r.source,
        } for r in rows],
        "metrics": analysis.metrics,
        "limits": machine.limits or {},
        "hours": hours,
        "count": len(rows),
    }


@router.get("/machines/{machine_id}/history")
def machine_health_history(machine_id: int, days: int = Query(default=30, ge=1, le=180),
                          db: Session = Depends(get_db), _: User = Depends(viewer)):
    since = utcnow() - timedelta(days=days)
    rows = db.scalars(
        select(HealthSnapshot).where(HealthSnapshot.machine_id == machine_id, HealthSnapshot.computed_at >= since)
        .order_by(HealthSnapshot.computed_at)
    ).all()
    return [{"computed_at": r.computed_at.isoformat(), "health_score": round(r.health_score, 1),
             "risk_level": r.risk_level, "anomaly_score": round(r.anomaly_score, 3),
             "confidence": r.confidence} for r in rows]


@router.post("/machines")
def create_machine(payload: MachineCreate, db: Session = Depends(get_db),
                   user: User = Depends(operator)):
    if payload.tag.upper() in {m.tag for m in db.scalars(select(Machine)).all()}:
        raise HTTPException(409, "A machine with this tag already exists")
    if db.get(Factory, payload.factory_id) is None:
        raise HTTPException(404, "Factory not found")
    data = payload.model_dump()
    data["tag"] = payload.tag.upper()
    data["limits"] = {k: v for k, v in (payload.limits or {}).items()}
    machine = Machine(**data)
    db.add(machine)
    audit(db, user.id, "machine.created", "machine", machine.tag)
    db.commit()
    return {"id": machine.id, "tag": machine.tag}


@router.patch("/machines/{machine_id}")
def update_machine(machine_id: int, payload: MachineUpdate, db: Session = Depends(get_db),
                   user: User = Depends(operator)):
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise HTTPException(404, "Machine not found")
    changes = payload.model_dump(exclude_unset=True)
    if "limits" in changes and changes["limits"] is not None:
        changes["limits"] = {k: v for k, v in changes["limits"].items()}
    for key, value in changes.items():
        setattr(machine, key, value)
    audit(db, user.id, "machine.updated", "machine", machine.tag, {"fields": list(changes)})
    db.commit()
    return {"ok": True, "machine_id": machine.id}


@router.get("/machines/{machine_id}/readings/latest")
def latest_reading(machine_id: int, db: Session = Depends(get_db), _: User = Depends(viewer)):
    reading = db.scalar(
        select(SensorReading).where(SensorReading.machine_id == machine_id)
        .order_by(SensorReading.recorded_at.desc())
    )
    if reading is None:
        return {"reading": None}
    return {"reading": {
        "recorded_at": reading.recorded_at.isoformat(), "vibration_mm_s": reading.vibration_mm_s,
        "temperature_c": reading.temperature_c, "pressure_bar": reading.pressure_bar,
        "current_a": reading.current_a, "rpm": reading.rpm, "source": reading.source,
    }}
