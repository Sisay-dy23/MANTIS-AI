from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import operator, viewer
from ..models import Factory, Machine, MaintenanceTask, User, utcnow
from ..schemas import TaskCreate, TaskUpdate
from ..services import audit

router = APIRouter(prefix="/maintenance", tags=["maintenance"])

ALLOWED_TRANSITIONS = {
    "pending": {"assigned", "in_progress", "completed"},
    "assigned": {"in_progress", "pending", "completed"},
    "in_progress": {"completed", "assigned"},
    "overdue": {"assigned", "in_progress", "completed", "pending"},
    "completed": set(),
}
STATUSES = {"pending", "assigned", "in_progress", "completed", "overdue"}


def effective_status(task: MaintenanceTask) -> str:
    if task.status != "completed" and task.scheduled_for and task.scheduled_for < utcnow():
        return "overdue"
    return task.status


def task_out(task: MaintenanceTask, machine: Machine | None, assignee: User | None,
             factory: Factory | None) -> dict:
    return {
        "id": task.id, "machine_id": task.machine_id,
        "machine_tag": machine.tag if machine else "—",
        "machine_name": machine.name if machine else "—",
        "factory": factory.name if factory else "—",
        "title": task.title, "task_type": task.task_type, "priority": task.priority,
        "status": effective_status(task), "stored_status": task.status,
        "assigned_to": task.assigned_to, "assignee": assignee.full_name if assignee else None,
        "scheduled_for": task.scheduled_for.isoformat() if task.scheduled_for else None,
        "started_at": task.started_at.isoformat() if task.started_at else None,
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
        "estimated_hours": task.estimated_hours, "actual_hours": task.actual_hours,
        "estimated_cost": task.estimated_cost, "actual_cost": task.actual_cost,
        "currency": task.currency, "parts_replaced": task.parts_replaced or [],
        "findings": task.findings, "notes": task.notes, "alert_id": task.alert_id,
        "created_at": task.created_at.isoformat(),
    }


def _relations(db: Session):
    return (
        {m.id: m for m in db.scalars(select(Machine)).all()},
        {u.id: u for u in db.scalars(select(User)).all()},
        {f.id: f for f in db.scalars(select(Factory)).all()},
    )


@router.get("")
def list_tasks(status: str | None = None, machine_id: int | None = None, assigned_to: int | None = None,
               factory_id: int | None = None, priority: str | None = None,
               limit: int = Query(default=200, ge=1, le=1000),
               db: Session = Depends(get_db), user: User = Depends(viewer)):
    tasks = list(db.scalars(select(MaintenanceTask).order_by(
        MaintenanceTask.scheduled_for.desc().nullslast(), MaintenanceTask.id.desc()).limit(limit)).all())
    machines, users, factories = _relations(db)
    rows = [task_out(t, machines.get(t.machine_id), users.get(t.assigned_to),
                     factories.get(machines[t.machine_id].factory_id) if t.machine_id in machines else None)
            for t in tasks]
    if status and status != "all":
        rows = [r for r in rows if r["status"] == status]
    if machine_id:
        rows = [r for r in rows if r["machine_id"] == machine_id]
    if assigned_to:
        rows = [r for r in rows if r["assigned_to"] == assigned_to]
    if factory_id:
        rows = [r for r in rows if r["factory"] == (factories.get(factory_id).name if factory_id in factories else "")]
    if priority and priority != "all":
        rows = [r for r in rows if r["priority"] == priority]
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    rows.sort(key=lambda r: (r["status"] != "overdue", order.get(r["priority"], 4), r["scheduled_for"] or ""))
    return {"tasks": rows, "count": len(rows)}


@router.get("/summary")
def task_summary(db: Session = Depends(get_db), user: User = Depends(viewer)):
    tasks = db.scalars(select(MaintenanceTask)).all()
    now = utcnow()
    counts = {"pending": 0, "assigned": 0, "in_progress": 0, "completed": 0, "overdue": 0}
    for t in tasks:
        counts[effective_status(t)] = counts.get(effective_status(t), 0) + 1
    month_ago = now - timedelta(days=30)
    completed_30 = [t for t in tasks if t.status == "completed" and t.completed_at and t.completed_at >= month_ago]
    on_time = [t for t in completed_30 if t.scheduled_for and t.completed_at and t.completed_at <= t.scheduled_for]
    cost_30 = sum(float(t.actual_cost or t.estimated_cost or 0) for t in completed_30)
    return {
        "counts": counts,
        "mine_active": sum(1 for t in tasks if t.assigned_to == user.id and t.status != "completed"),
        "completed_30d": len(completed_30),
        "on_time_rate_pct": round(len(on_time) / len(completed_30) * 100, 1) if completed_30 else None,
        "cost_30d": round(cost_30, 2),
    }


@router.get("/technicians")
def technicians(db: Session = Depends(get_db), _: User = Depends(viewer)):
    users = db.scalars(select(User).where(User.role.in_(("technician", "engineer")), User.is_active.is_(True))
                       .order_by(User.full_name)).all()
    return [{"id": u.id, "name": u.full_name, "role": u.role, "factory_id": u.factory_id} for u in users]


@router.get("/{task_id}")
def get_task(task_id: int, db: Session = Depends(get_db), _: User = Depends(viewer)):
    task = db.get(MaintenanceTask, task_id)
    if task is None:
        raise HTTPException(404, "Work order not found")
    machines, users, factories = _relations(db)
    machine = machines.get(task.machine_id)
    return task_out(task, machine, users.get(task.assigned_to),
                    factories.get(machine.factory_id) if machine else None)


@router.post("")
def create_task(payload: TaskCreate, db: Session = Depends(get_db), user: User = Depends(operator)):
    machine = db.get(Machine, payload.machine_id)
    if machine is None:
        raise HTTPException(404, "Machine not found")
    if payload.assigned_to and db.get(User, payload.assigned_to) is None:
        raise HTTPException(404, "Assigned user not found")
    task = MaintenanceTask(
        **payload.model_dump(), created_by=user.id,
        status="assigned" if payload.assigned_to else "pending",
    )
    db.add(task)
    audit(db, user.id, "maintenance.created", "maintenance_task", task.id,
          {"machine": machine.tag, "title": payload.title})
    db.commit()
    machines, users, factories = _relations(db)
    return task_out(task, machine, users.get(task.assigned_to), factories.get(machine.factory_id))


@router.patch("/{task_id}")
def update_task(task_id: int, payload: TaskUpdate, db: Session = Depends(get_db),
                user: User = Depends(operator)):
    task = db.get(MaintenanceTask, task_id)
    if task is None:
        raise HTTPException(404, "Work order not found")
    machine = db.get(Machine, task.machine_id)

    # Technicians may only progress their own work, and may not reassign or edit cost baselines.
    if user.role == "technician":
        if task.assigned_to != user.id:
            raise HTTPException(403, "You can only update work orders assigned to you")
        forbidden = {"assigned_to", "estimated_cost", "priority", "scheduled_for"}
        if forbidden & set(payload.model_dump(exclude_unset=True)):
            raise HTTPException(403, "Technicians cannot change assignment, schedule, priority or budget")

    changes = payload.model_dump(exclude_unset=True)
    if "assigned_to" in changes and changes["assigned_to"]:
        if db.get(User, changes["assigned_to"]) is None:
            raise HTTPException(404, "Assigned user not found")

    new_status = changes.pop("status", None)
    if new_status and new_status not in STATUSES:
        raise HTTPException(422, "Unknown status")
    if new_status and new_status != task.status:
        if new_status == "overdue":
            raise HTTPException(422, "Overdue is derived automatically from the scheduled date")
        if new_status not in ALLOWED_TRANSITIONS.get(task.status, set()):
            raise HTTPException(409, f"Cannot move a work order from '{task.status}' to '{new_status}'")
        if new_status == "assigned" and not (changes.get("assigned_to") or task.assigned_to):
            raise HTTPException(422, "An assignee is required before a work order can be assigned")
        task.status = new_status
        if new_status == "in_progress":
            task.started_at = utcnow()
            if machine and machine.status == "running":
                machine.status = "maintenance"
        if new_status == "completed":
            task.completed_at = utcnow()
            if task.started_at is None:
                task.started_at = task.completed_at
            if machine and machine.status == "maintenance":
                machine.status = "running"
        audit(db, user.id, "maintenance.status_changed", "maintenance_task", task.id,
              {"from": payload.status, "to": new_status, "by": user.role})

    for key, value in changes.items():
        setattr(task, key, value)
    if changes:
        audit(db, user.id, "maintenance.updated", "maintenance_task", task.id, {"fields": list(changes)})
    db.commit()
    machines, users, factories = _relations(db)
    machine = machines.get(task.machine_id)
    return task_out(task, machine, users.get(task.assigned_to),
                    factories.get(machine.factory_id) if machine else None)
