"""Application services: analysis orchestration, alert lifecycle, dashboards, simulation, projections.

Routers stay thin. Anything with a side effect (snapshot, alert, audit row) lives here so the REST API and the
demo simulator behave identically.
"""
from __future__ import annotations

import csv
import io
import math
import random
import time
from datetime import datetime, timedelta
from typing import Any, Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .models import (
    Alert,
    AuditLog,
    Factory,
    HealthSnapshot,
    Machine,
    MaintenanceTask,
    SensorReading,
    SystemSetting,
    User,
    utcnow,
)
from .ml import engine

DEFAULT_ROI = {
    "downtime_cost_per_hour": 45000.0,
    "unplanned_repair_hours": 18.0,
    "planned_repair_hours": 6.0,
    "avoidable_share": 0.35,
    "platform_cost_per_machine_month": 1500.0,
    "labour_rate": 450.0,
    "currency": "ETB",
}

TERMINAL_ALERT_STATES = ("resolved", "closed")
OPEN_ALERT_STATES = ("open", "acknowledged", "investigating")


# ----------------------------------------------------------------------------- settings & audit
def get_setting(db: Session, key: str, default: Any) -> Any:
    row = db.scalar(select(SystemSetting).where(SystemSetting.key == key))
    if row is None:
        return default
    value = row.value
    if isinstance(value, dict) and "value" in value:
        return value["value"]
    return value


def set_setting(db: Session, key: str, value: Any) -> None:
    row = db.scalar(select(SystemSetting).where(SystemSetting.key == key))
    if row is None:
        db.add(SystemSetting(key=key, value={"value": value}))
    else:
        row.value = {"value": value}
        row.updated_at = utcnow()


def data_mode(db: Session) -> str:
    return str(get_setting(db, "data_mode", "demo"))


def roi_assumptions(db: Session) -> dict[str, Any]:
    stored = get_setting(db, "roi_assumptions", {}) or {}
    merged = {**DEFAULT_ROI, **{k: v for k, v in stored.items() if v is not None}}
    return merged


def audit(db: Session, user_id: int | None, action: str, entity_type: str = "", entity_id: Any = "",
          detail: dict | None = None) -> None:
    db.add(AuditLog(user_id=user_id, action=action, entity_type=entity_type,
                    entity_id=str(entity_id), detail=detail or {}))


# ----------------------------------------------------------------------------- telemetry helpers
def load_readings(db: Session, machine_id: int, limit: int = 240,
                  until: datetime | None = None) -> list[SensorReading]:
    stmt = select(SensorReading).where(SensorReading.machine_id == machine_id)
    if until is not None:
        stmt = stmt.where(SensorReading.recorded_at <= until)
    rows = db.scalars(stmt.order_by(SensorReading.recorded_at.desc()).limit(limit)).all()
    return list(reversed(rows))


def maintenance_overdue_days(db: Session, machine_id: int) -> tuple[float, int]:
    now = utcnow()
    rows = db.scalars(
        select(MaintenanceTask).where(
            MaintenanceTask.machine_id == machine_id,
            MaintenanceTask.status != "completed",
            MaintenanceTask.scheduled_for.is_not(None),
            MaintenanceTask.scheduled_for < now,
        )
    ).all()
    if not rows:
        return 0.0, 0
    oldest = min(r.scheduled_for for r in rows)
    return (now - oldest).total_seconds() / 86400, len(rows)


def latest_reading_at(db: Session, machine_id: int) -> datetime | None:
    return db.scalar(select(func.max(SensorReading.recorded_at)).where(SensorReading.machine_id == machine_id))


_ANALYSIS_CACHE: dict[tuple, tuple[float, engine.MachineAnalysis]] = {}
_CACHE_TTL_SECONDS = 90.0


def invalidate_analysis_cache() -> None:
    _ANALYSIS_CACHE.clear()


def analyze_machine(db: Session, machine: Machine, persist: bool = False) -> engine.MachineAnalysis:
    """Analyse one machine. Live (non-persisted) results are cached briefly: fleet screens ask for the same
    assessment repeatedly, and the model is deterministic for an unchanged reading window."""
    overdue_days, due_count = maintenance_overdue_days(db, machine.id)
    last_at = latest_reading_at(db, machine.id)
    count = db.scalar(select(func.count(SensorReading.id)).where(SensorReading.machine_id == machine.id)) or 0
    key = (machine.id, last_at, count, round(overdue_days, 1))
    if not persist:
        cached = _ANALYSIS_CACHE.get(key)
        if cached and (time.time() - cached[0]) < _CACHE_TTL_SECONDS:
            return cached[1]

    readings = load_readings(db, machine.id, settings.analytics_window)
    analysis = engine.analyze(machine, readings, overdue_days, settings.demo_interval_hours)
    if not persist:
        if len(_ANALYSIS_CACHE) > 500:
            _ANALYSIS_CACHE.clear()
        _ANALYSIS_CACHE[key] = (time.time(), analysis)
    if persist:
        snap = HealthSnapshot(
            machine_id=machine.id, computed_at=analysis.computed_at, health_score=analysis.health_score,
            risk_level=analysis.risk_level, anomaly_score=analysis.anomaly_score,
            confidence=analysis.confidence, readings_used=analysis.readings_used,
            model_version=analysis.model_version, factors=analysis.factors,
            recommendation=analysis.recommendation,
        )
        db.add(snap)
        db.flush()
        sync_alerts(db, machine, analysis, snap.id, due_count)
    return analysis


def sync_alerts(db: Session, machine: Machine, analysis: engine.MachineAnalysis, snapshot_id: int | None,
                due_count: int = 0) -> list[Alert]:
    """Create alerts for firing rules, auto-resolve alerts whose rule no longer fires."""
    candidates = engine.alert_rules(analysis, machine, due_count)
    firing = {c["rule_id"] for c in candidates}
    existing = db.scalars(
        select(Alert).where(Alert.machine_id == machine.id, Alert.status.in_(OPEN_ALERT_STATES))
    ).all()
    existing_by_rule: dict[str, Alert] = {}
    created: list[Alert] = []

    for alert in existing:
        if alert.rule_id not in firing:
            alert.status = "resolved"
            alert.resolved_at = utcnow()
            alert.resolution_note = "Auto-resolved: the triggering condition is no longer present in the latest analysis."
            audit(db, None, "alert.auto_resolved", "alert", alert.id,
                  {"rule_id": alert.rule_id, "machine": machine.tag})
        else:
            existing_by_rule.setdefault(alert.rule_id, alert)

    for cand in candidates:
        if cand["rule_id"] in existing_by_rule:
            continue
        alert = Alert(
            machine_id=machine.id, snapshot_id=snapshot_id, rule_id=cand["rule_id"],
            severity=cand["severity"], title=cand["title"], description=cand["description"],
            possible_cause=cand["possible_cause"], recommended_action=cand["recommended_action"],
            status="open", detected_at=utcnow(),
        )
        db.add(alert)
        created.append(alert)
    return created


def run_fleet_analysis(db: Session, factory_id: int | None = None, persist: bool = True) -> dict[str, Any]:
    invalidate_analysis_cache()
    machines = machines_for(db, factory_id)
    created_alerts = 0
    analyses = []
    for machine in machines:
        before = db.scalar(select(func.count(Alert.id)).where(Alert.machine_id == machine.id))
        analysis = analyze_machine(db, machine, persist=persist)
        analyses.append((machine, analysis))
        if persist:
            after = db.scalar(select(func.count(Alert.id)).where(Alert.machine_id == machine.id))
            created_alerts += int((after or 0) - (before or 0))
            if analysis.risk_level in ("critical", "high") and machine.status == "running":
                pass  # status is an operator-controlled field; the model never mutates it
    db.commit()
    dist = {"low": 0, "medium": 0, "high": 0, "critical": 0}
    for _, a in analyses:
        dist[a.risk_level] += 1
    return {
        "machines_analyzed": len(analyses),
        "alerts_created": created_alerts,
        "risk_distribution": dist,
        "model_version": settings.model_version,
        "average_health": round(sum(a.health_score for _, a in analyses) / max(len(analyses), 1), 1),
        "computed_at": utcnow().isoformat(),
        "mode": data_mode(db),
    }


def machines_for(db: Session, factory_id: int | None = None) -> list[Machine]:
    stmt = select(Machine).order_by(Machine.tag)
    if factory_id:
        stmt = stmt.where(Machine.factory_id == factory_id)
    return list(db.scalars(stmt).all())


def latest_snapshots(db: Session, machine_ids: Iterable[int] | None = None) -> dict[int, HealthSnapshot]:
    """Most recent snapshot per machine, without N+1 queries."""
    sub = (
        select(HealthSnapshot.machine_id, func.max(HealthSnapshot.computed_at).label("ts"))
        .group_by(HealthSnapshot.machine_id)
        .subquery()
    )
    stmt = select(HealthSnapshot).join(
        sub, (HealthSnapshot.machine_id == sub.c.machine_id) & (HealthSnapshot.computed_at == sub.c.ts)
    )
    if machine_ids:
        ids = list(machine_ids)
        if not ids:
            return {}
        stmt = stmt.where(HealthSnapshot.machine_id.in_(ids))
    rows = db.scalars(stmt).all()
    return {r.machine_id: r for r in rows}


def ensure_snapshot(db: Session, machine: Machine, cache: dict[int, HealthSnapshot]) -> HealthSnapshot:
    snap = cache.get(machine.id)
    if snap is None:
        analyze_machine(db, machine, persist=True)
        db.commit()
        cache.update(latest_snapshots(db, [machine.id]))
        snap = cache[machine.id]
    return snap


# ----------------------------------------------------------------------------- dashboard
def dashboard_payload(db: Session) -> dict[str, Any]:
    machines = machines_for(db)
    snapshots = latest_snapshots(db)
    for machine in machines:
        if machine.id not in snapshots:
            ensure_snapshot(db, machine, snapshots)

    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    now = utcnow()
    month_ago = now - timedelta(days=30)
    quarter_ago = now - timedelta(days=90)

    total = len(machines)
    risk_counts = {"low": 0, "medium": 0, "high": 0, "critical": 0}
    health_scores: list[float] = []
    for m in machines:
        s = snapshots.get(m.id)
        if s:
            risk_counts[s.risk_level] = risk_counts.get(s.risk_level, 0) + 1
            health_scores.append(s.health_score)

    available_status = {"running", "idle"}
    available_count = sum(1 for m in machines if m.status in available_status)
    availability_pct = round(available_count / total * 100, 1) if total else 0.0

    open_alerts = db.scalars(select(Alert).where(Alert.status.in_(OPEN_ALERT_STATES))).all()
    critical_alerts = [a for a in open_alerts if a.severity == "critical"]
    tasks = db.scalars(select(MaintenanceTask)).all()
    open_tasks = [t for t in tasks if t.status != "completed"]
    overdue_tasks = [t for t in open_tasks if t.scheduled_for and t.scheduled_for < now]
    completed_30 = [t for t in tasks if t.status == "completed" and t.completed_at and t.completed_at >= month_ago]
    predictive_completed_30 = [t for t in completed_30 if t.task_type in ("predictive", "preventive")]

    roi = roi_assumptions(db)
    unplanned = float(roi.get("unplanned_repair_hours", 18))
    planned = float(roi.get("planned_repair_hours", 6))
    share = float(roi.get("avoidable_share", 0.35))
    avoided_events = len(predictive_completed_30) * share
    avoided_hours = avoided_events * max(unplanned - planned, 0)

    cost_30 = sum((t.actual_cost or t.estimated_cost or 0) for t in tasks
                  if (t.completed_at or t.scheduled_for) and (t.completed_at or t.scheduled_for) >= month_ago)
    cost_90 = sum((t.actual_cost or t.estimated_cost or 0) for t in tasks
                  if (t.completed_at or t.scheduled_for) and (t.completed_at or t.scheduled_for) >= quarter_ago)

    # factory performance
    per_factory: dict[int, dict[str, Any]] = {}
    for m in machines:
        entry = per_factory.setdefault(m.factory_id, {
            "factory_id": m.factory_id,
            "name": factories[m.factory_id].name if m.factory_id in factories else "—",
            "code": factories[m.factory_id].code if m.factory_id in factories else "—",
            "machines": 0, "critical": 0, "scores": [], "available": 0,
        })
        entry["machines"] += 1
        entry["available"] += 1 if m.status in available_status else 0
        s = snapshots.get(m.id)
        if s:
            entry["scores"].append(s.health_score)
            if s.risk_level in ("critical", "high"):
                entry["critical"] += 1
    factory_rows = []
    for entry in per_factory.values():
        scores = entry.pop("scores")
        entry["avg_health"] = round(sum(scores) / len(scores), 1) if scores else 0
        entry["availability_pct"] = round(entry["available"] / entry["machines"] * 100, 1)
        entry["machines_at_risk"] = entry["critical"]
        entry["cost_30d"] = round(sum(
            (t.actual_cost or t.estimated_cost or 0) for t in tasks
            if t.machine_id in [m.id for m in machines if m.factory_id == entry["factory_id"]]
            and (t.completed_at or t.scheduled_for) and (t.completed_at or t.scheduled_for) >= month_ago
        ), 2)
        factory_rows.append(entry)
    factory_rows.sort(key=lambda r: r["avg_health"])

    # health trend from stored snapshots (one daily point during seeding + live runs)
    history_rows = db.execute(
        select(func.date(HealthSnapshot.computed_at), func.avg(HealthSnapshot.health_score),
               func.count(func.distinct(HealthSnapshot.machine_id)))
        .where(HealthSnapshot.computed_at >= now - timedelta(days=21))
        .group_by(func.date(HealthSnapshot.computed_at))
        .order_by(func.date(HealthSnapshot.computed_at))
    ).all()
    health_trend = [{"date": str(r[0]), "avg_health": round(float(r[1]), 1), "machines": int(r[2])}
                    for r in history_rows]

    ranking = []
    for m in machines:
        s = snapshots.get(m.id)
        if not s:
            continue
        top_factor = (s.factors or [{}])[0] if s.factors else {}
        ranking.append({
            "machine_id": m.id, "tag": m.tag, "name": m.name, "category": m.category,
            "factory": factories[m.factory_id].name if m.factory_id in factories else "—",
            "health_score": round(s.health_score, 1), "risk_level": s.risk_level,
            "confidence": s.confidence, "primary_factor": top_factor.get("label", "No material deviation"),
            "status": m.status,
        })
    ranking.sort(key=lambda r: r["health_score"])

    alert_rows = sorted(open_alerts, key=lambda a: (a.severity != "critical", a.detected_at), reverse=False)[:8]
    machine_map = {m.id: m for m in machines}
    recent_alerts = [{
        "id": a.id, "severity": a.severity, "title": a.title, "status": a.status,
        "detected_at": a.detected_at.isoformat(),
        "machine_tag": machine_map[a.machine_id].tag if a.machine_id in machine_map else "—",
        "machine_name": machine_map[a.machine_id].name if a.machine_id in machine_map else "—",
    } for a in alert_rows]

    timeline = sorted(
        [t for t in tasks if (t.completed_at or t.scheduled_for)],
        key=lambda t: (t.completed_at or t.scheduled_for), reverse=True
    )[:8]
    timeline_rows = [{
        "id": t.id, "title": t.title, "status": t.status, "task_type": t.task_type,
        "machine_tag": machine_map[t.machine_id].tag if t.machine_id in machine_map else "—",
        "date": (t.completed_at or t.scheduled_for).isoformat(),
        "cost": t.actual_cost if t.actual_cost is not None else t.estimated_cost,
    } for t in timeline]

    cost_by_category: dict[str, float] = {}
    for t in tasks:
        when = t.completed_at or t.scheduled_for
        if not when or when < quarter_ago:
            continue
        m = machine_map.get(t.machine_id)
        key = m.category if m else "Unassigned"
        cost_by_category[key] = cost_by_category.get(key, 0) + float(t.actual_cost or t.estimated_cost or 0)

    return {
        "generated_at": now.isoformat(),
        "data_mode": data_mode(db),
        "model_version": settings.model_version,
        "kpis": {
            "total_machines": total,
            "healthy_machines": risk_counts["low"],
            "attention_machines": risk_counts["medium"] + risk_counts["high"],
            "critical_machines": risk_counts["critical"],
            "availability_pct": availability_pct,
            "avg_health": round(sum(health_scores) / len(health_scores), 1) if health_scores else 0,
            "predicted_failures": risk_counts["critical"] + risk_counts["high"],
            "open_alerts": len(open_alerts),
            "critical_alerts": len(critical_alerts),
            "open_tasks": len(open_tasks),
            "overdue_tasks": len(overdue_tasks),
            "completed_30d": len(completed_30),
            "downtime_avoided_hours": round(avoided_hours, 1),
            "downtime_avoided_value": round(avoided_hours * float(roi.get("downtime_cost_per_hour", 0)), 2),
            "maintenance_cost_30d": round(cost_30, 2),
            "maintenance_cost_90d": round(cost_90, 2),
            "currency": roi.get("currency", "ETB"),
        },
        "health_distribution": [
            {"band": "Healthy (75–100)", "count": risk_counts["low"], "risk": "low"},
            {"band": "Monitor (55–75)", "count": risk_counts["medium"], "risk": "medium"},
            {"band": "At risk (35–55)", "count": risk_counts["high"], "risk": "high"},
            {"band": "Critical (<35)", "count": risk_counts["critical"], "risk": "critical"},
        ],
        "risk_ranking": ranking,
        "factory_performance": factory_rows,
        "health_trend": health_trend,
        "recent_alerts": recent_alerts,
        "maintenance_timeline": timeline_rows,
        "cost_by_category": [{"category": k, "cost": round(v, 2)} for k, v in
                             sorted(cost_by_category.items(), key=lambda kv: kv[1], reverse=True)],
        "projection_basis": (
            "Downtime avoided is a projection: completed predictive/preventive work orders in the last 30 days "
            f"× avoidable share ({share:.0%}) × (unplanned {unplanned:.0f}h − planned {planned:.0f}h repair time) "
            "× configured downtime cost. It is not a measured saving."
        ),
        "roi_assumptions": roi,
    }


# ----------------------------------------------------------------------------- demo simulation
def _next_reading(db: Session, machine: Machine) -> SensorReading:
    """Advance the simulated fleet by one interval using the machine's recent trajectory."""
    last = db.scalars(
        select(SensorReading).where(SensorReading.machine_id == machine.id)
        .order_by(SensorReading.recorded_at.desc()).limit(1)
    ).first()
    now = utcnow()
    interval = timedelta(hours=settings.demo_interval_hours)
    if last is None:
        recorded_at = now
        history: list[SensorReading] = []
        base = {"vibration_mm_s": 3.0, "temperature_c": 50.0, "pressure_bar": 6.0,
                "current_a": 20.0, "rpm": 1500.0}
    else:
        recorded_at = last.recorded_at + interval
        history = load_readings(db, machine.id, 24)
        base = {}

    rng = random.Random(f"{machine.id}-{recorded_at.isoformat()}")
    values: dict[str, float] = {}
    for key in ("vibration_mm_s", "temperature_c", "pressure_bar", "current_a", "rpm"):
        series = [getattr(r, key) for r in history]
        if len(series) >= 6:
            recent_slope = (series[-1] - series[-6]) / 5
            mean = sum(series) / len(series)
            projected = series[-1] + recent_slope * 0.55 + (mean - series[-1]) * 0.04
        else:
            projected = base.get(key, getattr(last, key) if last else 0)
            projected = projected * (1 + rng.uniform(-0.01, 0.01))
        jitter = max(abs(projected) * 0.004, 0.02)
        value = projected + rng.gauss(0, jitter)
        limit = (machine.limits or {}).get(
            {"vibration_mm_s": "vibration", "temperature_c": "temperature",
             "pressure_bar": "pressure", "current_a": "current"}.get(key, "")
        )
        if limit:
            value = max(value, 0.0)
        values[key] = round(value, 3)

    reading = SensorReading(
        machine_id=machine.id, recorded_at=recorded_at, source="demo",
        operating_hours=(last.operating_hours if last else machine.operating_hours)
        + settings.demo_interval_hours,
        **values,
    )
    db.add(reading)
    if machine.status == "running":
        machine.operating_hours = reading.operating_hours
    return reading


def advance_simulation(db: Session, steps: int = 1) -> dict[str, Any]:
    invalidate_analysis_cache()
    machines = machines_for(db)
    for _ in range(max(1, min(steps, 12))):
        for machine in machines:
            _next_reading(db, machine)
    db.commit()
    result = run_fleet_analysis(db, persist=True)
    result["readings_added"] = len(machines) * max(1, min(steps, 12))
    return result


# ----------------------------------------------------------------------------- ROI projection
def compute_roi(payload: dict[str, Any]) -> dict[str, Any]:
    machines = int(payload.get("machines", 24))
    downtime = float(payload.get("downtime_cost_per_hour", 45000))
    events = float(payload.get("failure_events_per_machine_year", 2.4))
    unplanned = float(payload.get("unplanned_repair_hours", 18))
    planned = float(payload.get("planned_repair_hours", 6))
    share = float(payload.get("avoidable_share", 0.35))
    platform = float(payload.get("platform_cost_per_machine_month", 1500))
    currency = payload.get("currency", "ETB")

    failures = machines * events
    converted = failures * share
    hours_saved = converted * max(unplanned - planned, 0)
    value_saved = hours_saved * downtime
    annual_platform = machines * platform * 12
    net = value_saved - annual_platform
    roi_pct = (net / annual_platform * 100) if annual_platform > 0 else 0.0
    payback_months = (annual_platform / (value_saved / 12)) if value_saved > 0 else None
    return {
        "currency": currency,
        "annual_failures_addressed": round(failures, 1),
        "failures_converted_to_planned": round(converted, 1),
        "downtime_hours_avoided_per_year": round(hours_saved, 1),
        "downtime_value_avoided_per_year": round(value_saved, 2),
        "platform_cost_per_year": round(annual_platform, 2),
        "net_annual_value": round(net, 2),
        "roi_pct": round(roi_pct, 1),
        "payback_months": round(payback_months, 1) if payback_months else None,
        "basis": (
            "Projection only. Assumes a share of failures is detectable early enough to convert into planned "
            "work, and that avoided downtime is valued at the configured hourly cost. Replace every input with "
            "plant-measured values before making a purchasing decision."
        ),
    }


# ----------------------------------------------------------------------------- CSV reports
def csv_response(rows: list[dict[str, Any]], filename: str) -> tuple[str, str]:
    buffer = io.StringIO()
    if rows:
        writer = csv.DictWriter(buffer, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    else:
        buffer.write("no data for the selected filters\n")
    return buffer.getvalue(), filename


def report_rows(db: Session, date_from: datetime, date_to: datetime, kind: str) -> list[dict[str, Any]]:
    machines = {m.id: m for m in db.scalars(select(Machine)).all()}
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    if kind == "maintenance":
        tasks = db.scalars(
            select(MaintenanceTask).where(
                MaintenanceTask.created_at >= date_from, MaintenanceTask.created_at <= date_to
            ).order_by(MaintenanceTask.created_at)
        ).all()
        return [{
            "task_id": t.id, "machine_tag": machines[t.machine_id].tag if t.machine_id in machines else "",
            "machine_name": machines[t.machine_id].name if t.machine_id in machines else "",
            "factory": factories[machines[t.machine_id].factory_id].name if t.machine_id in machines else "",
            "title": t.title, "type": t.task_type, "priority": t.priority, "status": t.status,
            "scheduled_for": t.scheduled_for.isoformat() if t.scheduled_for else "",
            "completed_at": t.completed_at.isoformat() if t.completed_at else "",
            "estimated_hours": t.estimated_hours, "actual_hours": t.actual_hours,
            "estimated_cost": t.estimated_cost, "actual_cost": t.actual_cost, "currency": t.currency,
            "findings": t.findings,
        } for t in tasks]
    if kind == "alerts":
        alerts = db.scalars(
            select(Alert).where(Alert.detected_at >= date_from, Alert.detected_at <= date_to)
            .order_by(Alert.detected_at)
        ).all()
        return [{
            "alert_id": a.id, "machine_tag": machines[a.machine_id].tag if a.machine_id in machines else "",
            "severity": a.severity, "title": a.title, "status": a.status, "rule": a.rule_id,
            "detected_at": a.detected_at.isoformat(),
            "resolved_at": a.resolved_at.isoformat() if a.resolved_at else "",
            "possible_cause": a.possible_cause, "recommended_action": a.recommended_action,
        } for a in alerts]
    if kind == "readings":
        rows = db.scalars(
            select(SensorReading).where(
                SensorReading.recorded_at >= date_from, SensorReading.recorded_at <= date_to
            ).order_by(SensorReading.recorded_at).limit(50000)
        ).all()
        return [{
            "machine_tag": machines[r.machine_id].tag if r.machine_id in machines else "",
            "recorded_at": r.recorded_at.isoformat(), "vibration_mm_s": r.vibration_mm_s,
            "temperature_c": r.temperature_c, "pressure_bar": r.pressure_bar,
            "current_a": r.current_a, "rpm": r.rpm, "operating_hours": r.operating_hours,
            "source": r.source,
        } for r in rows]
    # default: machine health summary
    snapshots = latest_snapshots(db)
    out = []
    for m in machines.values():
        s = snapshots.get(m.id)
        out.append({
            "machine_tag": m.tag, "machine_name": m.name, "category": m.category,
            "factory": factories[m.factory_id].name if m.factory_id in factories else "",
            "status": m.status, "criticality": m.criticality,
            "health_score": round(s.health_score, 1) if s else "",
            "risk_level": s.risk_level if s else "",
            "confidence": s.confidence if s else "",
            "primary_factor": (s.factors[0]["label"] if s and s.factors else "none"),
            "assessed_at": s.computed_at.isoformat() if s else "",
            "installed_at": m.installed_at.isoformat(),
            "operating_hours": m.operating_hours,
        })
    return out


def report_summary(db: Session, date_from: datetime, date_to: datetime) -> dict[str, Any]:
    machines = {m.id: m for m in db.scalars(select(Machine)).all()}
    tasks = db.scalars(
        select(MaintenanceTask).where(
            MaintenanceTask.created_at >= date_from, MaintenanceTask.created_at <= date_to
        )
    ).all()
    alerts = db.scalars(
        select(Alert).where(Alert.detected_at >= date_from, Alert.detected_at <= date_to)
    ).all()
    readings_count = db.scalar(
        select(func.count(SensorReading.id)).where(
            SensorReading.recorded_at >= date_from, SensorReading.recorded_at <= date_to
        )
    ) or 0

    cost_by_type: dict[str, float] = {}
    hours_by_type: dict[str, float] = {}
    for t in tasks:
        key = t.task_type
        cost_by_type[key] = cost_by_type.get(key, 0) + float(t.actual_cost or t.estimated_cost or 0)
        hours_by_type[key] = hours_by_type.get(key, 0) + float(t.actual_hours or t.estimated_hours or 0)

    alert_by_severity: dict[str, int] = {}
    alert_by_status: dict[str, int] = {}
    for a in alerts:
        alert_by_severity[a.severity] = alert_by_severity.get(a.severity, 0) + 1
        alert_by_status[a.status] = alert_by_status.get(a.status, 0) + 1

    # maintenance cost trend by month
    trend: dict[str, dict[str, float]] = {}
    for t in tasks:
        when = t.completed_at or t.scheduled_for or t.created_at
        key = when.strftime("%Y-%m")
        entry = trend.setdefault(key, {"cost": 0.0, "count": 0, "hours": 0.0})
        entry["cost"] += float(t.actual_cost or t.estimated_cost or 0)
        entry["hours"] += float(t.actual_hours or t.estimated_hours or 0)
        entry["count"] += 1
    cost_trend = [{"month": k, "cost": round(v["cost"], 2), "count": int(v["count"]),
                   "hours": round(v["hours"], 1)} for k, v in sorted(trend.items())]

    completed = [t for t in tasks if t.status == "completed"]
    on_time = [t for t in completed if t.scheduled_for and t.completed_at and t.completed_at <= t.scheduled_for]
    planning_efficiency = round(len(on_time) / len(completed) * 100, 1) if completed else None

    failures = [t for t in tasks if t.task_type == "corrective"]
    return {
        "date_from": date_from.isoformat(),
        "date_to": date_to.isoformat(),
        "machines_covered": len(machines),
        "readings_in_period": int(readings_count),
        "tasks_created": len(tasks),
        "tasks_completed": len(completed),
        "corrective_tasks": len(failures),
        "preventive_tasks": len([t for t in tasks if t.task_type in ("preventive", "predictive")]),
        "planning_efficiency_pct": planning_efficiency,
        "maintenance_cost": round(sum(float(t.actual_cost or t.estimated_cost or 0) for t in tasks), 2),
        "maintenance_hours": round(sum(float(t.actual_hours or t.estimated_hours or 0) for t in tasks), 1),
        "alerts_total": len(alerts),
        "alerts_by_severity": alert_by_severity,
        "alerts_by_status": alert_by_status,
        "cost_by_task_type": [{"type": k, "cost": round(v, 2), "hours": round(hours_by_type.get(k, 0), 1)}
                              for k, v in sorted(cost_by_type.items(), key=lambda kv: kv[1], reverse=True)],
        "cost_trend": cost_trend,
        "currency": roi_assumptions(db).get("currency", "ETB"),
        "note": (
            "Planning efficiency = completed work orders finished on or before their scheduled date. "
            "No downtime or availability figure in this report is inferred from an unmeasured source."
        ),
    }
