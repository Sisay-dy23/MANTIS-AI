from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import operator, viewer
from ..models import Alert, Factory, Machine, User, utcnow
from ..schemas import AlertAction
from ..services import audit

router = APIRouter(prefix="/alerts", tags=["alerts"])

TRANSITIONS = {
    "acknowledged": ("open",),
    "investigating": ("open", "acknowledged"),
    "resolved": ("open", "acknowledged", "investigating"),
    "closed": ("resolved",),
}

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}


def alert_out(alert: Alert, machine: Machine | None, factory: Factory | None) -> dict:
    return {
        "id": alert.id, "rule_id": alert.rule_id, "severity": alert.severity, "title": alert.title,
        "description": alert.description, "possible_cause": alert.possible_cause,
        "recommended_action": alert.recommended_action, "status": alert.status,
        "detected_at": alert.detected_at.isoformat(),
        "acknowledged_at": alert.acknowledged_at.isoformat() if alert.acknowledged_at else None,
        "resolved_at": alert.resolved_at.isoformat() if alert.resolved_at else None,
        "resolution_note": alert.resolution_note,
        "machine_id": alert.machine_id,
        "machine_tag": machine.tag if machine else "—",
        "machine_name": machine.name if machine else "—",
        "machine_category": machine.category if machine else "—",
        "factory": factory.name if factory else "—",
        "status_history_available": True,
    }


@router.get("")
def list_alerts(status: str | None = None, severity: str | None = None, machine_id: int | None = None,
                factory_id: int | None = None, days: int = Query(default=30, ge=1, le=365),
                limit: int = Query(default=200, ge=1, le=1000),
                db: Session = Depends(get_db), _: User = Depends(viewer)):
    stmt = select(Alert).where(Alert.detected_at >= utcnow() - timedelta(days=days))
    if status and status != "all":
        if status == "active":
            stmt = stmt.where(Alert.status.in_(("open", "acknowledged", "investigating")))
        else:
            stmt = stmt.where(Alert.status == status)
    if severity and severity != "all":
        stmt = stmt.where(Alert.severity == severity)
    if machine_id:
        stmt = stmt.where(Alert.machine_id == machine_id)
    machines = {m.id: m for m in db.scalars(select(Machine)).all()}
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    alerts = list(db.scalars(stmt.order_by(Alert.detected_at.desc()).limit(limit)).all())
    if factory_id:
        alerts = [a for a in alerts if a.machine_id in machines
                  and machines[a.machine_id].factory_id == factory_id]
    rows = [alert_out(a, machines.get(a.machine_id),
                      factories.get(machines[a.machine_id].factory_id) if a.machine_id in machines else None)
            for a in alerts]
    rows.sort(key=lambda r: (SEVERITY_ORDER.get(r["severity"], 3),
                             0 if r["status"] in ("open", "acknowledged", "investigating") else 1,
                             r["detected_at"]), reverse=False)
    return {"alerts": rows, "count": len(rows)}


@router.get("/summary")
def alert_summary(db: Session = Depends(get_db), _: User = Depends(viewer)):
    rows = db.execute(select(Alert.status, Alert.severity, func.count(Alert.id))
                      .group_by(Alert.status, Alert.severity)).all()
    by_status = {k: 0 for k in ("open", "acknowledged", "investigating", "resolved", "closed")}
    by_severity = {k: 0 for k in ("critical", "warning", "info")}
    active_by_severity = {k: 0 for k in ("critical", "warning", "info")}
    for status, severity, count in rows:
        by_status[status] = by_status.get(status, 0) + count
        by_severity[severity] = by_severity.get(severity, 0) + count
        if status in ("open", "acknowledged", "investigating"):
            active_by_severity[severity] = active_by_severity.get(severity, 0) + count
    return {"by_status": by_status, "by_severity": by_severity, "active_by_severity": active_by_severity,
            "active_total": sum(active_by_severity.values())}


@router.get("/{alert_id}")
def get_alert(alert_id: int, db: Session = Depends(get_db), _: User = Depends(viewer)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    machine = db.get(Machine, alert.machine_id)
    factory = db.get(Factory, machine.factory_id) if machine else None
    return alert_out(alert, machine, factory)


def _transition(alert: Alert, target: str, user: User, note: str, db: Session) -> Alert:
    allowed = TRANSITIONS[target]
    if alert.status not in allowed:
        raise HTTPException(409, f"Cannot move an alert from '{alert.status}' to '{target}'")
    alert.status = target
    if target == "acknowledged":
        alert.acknowledged_by = user.id
        alert.acknowledged_at = utcnow()
    if target in ("resolved", "closed"):
        alert.resolved_by = user.id
        alert.resolved_at = utcnow()
        alert.resolution_note = note or alert.resolution_note
    audit(db, user.id, f"alert.{target}", "alert", alert.id,
          {"machine_id": alert.machine_id, "rule_id": alert.rule_id, "note": note})
    db.commit()
    return alert


@router.post("/{alert_id}/acknowledge")
def acknowledge(alert_id: int, payload: AlertAction, db: Session = Depends(get_db),
                user: User = Depends(operator)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    _transition(alert, "acknowledged", user, payload.note, db)
    machine = db.get(Machine, alert.machine_id)
    return alert_out(alert, machine, db.get(Factory, machine.factory_id) if machine else None)


@router.post("/{alert_id}/investigate")
def investigate(alert_id: int, payload: AlertAction, db: Session = Depends(get_db),
                user: User = Depends(operator)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    _transition(alert, "investigating", user, payload.note, db)
    machine = db.get(Machine, alert.machine_id)
    return alert_out(alert, machine, db.get(Factory, machine.factory_id) if machine else None)


@router.post("/{alert_id}/resolve")
def resolve(alert_id: int, payload: AlertAction, db: Session = Depends(get_db),
            user: User = Depends(operator)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    if not payload.note.strip():
        raise HTTPException(422, "A resolution note is required to close the investigation")
    _transition(alert, "resolved", user, payload.note, db)
    machine = db.get(Machine, alert.machine_id)
    return alert_out(alert, machine, db.get(Factory, machine.factory_id) if machine else None)


@router.post("/{alert_id}/close")
def close(alert_id: int, payload: AlertAction, db: Session = Depends(get_db),
          user: User = Depends(operator)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    _transition(alert, "closed", user, payload.note, db)
    machine = db.get(Machine, alert.machine_id)
    return alert_out(alert, machine, db.get(Factory, machine.factory_id) if machine else None)


@router.post("/{alert_id}/work-order")
def create_work_order_from_alert(alert_id: int, db: Session = Depends(get_db),
                                 user: User = Depends(operator)):
    """One-click escalation from an alert into a traceable maintenance task."""
    from ..models import MaintenanceTask
    from ..services import get_setting

    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(404, "Alert not found")
    existing = db.scalar(select(MaintenanceTask).where(MaintenanceTask.alert_id == alert.id))
    if existing:
        return {"task_id": existing.id, "already_exists": True}
    thresholds = get_setting(db, "alert_thresholds", {}) or {}
    priority = "critical" if alert.severity == "critical" else thresholds.get("default_priority", "high")
    task = MaintenanceTask(
        machine_id=alert.machine_id, alert_id=alert.id, title=alert.title,
        task_type="predictive", priority=priority if priority in ("low", "medium", "high", "critical") else "high",
        status="pending", scheduled_for=utcnow() + timedelta(days=1), estimated_hours=4,
        estimated_cost=12000, created_by=user.id, notes=alert.description,
    )
    db.add(task)
    audit(db, user.id, "maintenance.created_from_alert", "maintenance_task", task.id, {"alert_id": alert.id})
    db.commit()
    return {"task_id": task.id, "already_exists": False}
