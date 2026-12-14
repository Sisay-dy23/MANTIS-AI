"""Maintenance assistant.

Deliberately NOT a free-form generative model. It routes a question to a deterministic query over platform data,
then composes an answer from retrieved records. This removes the failure mode that matters most in an industrial
context: an assistant confidently inventing a sensor value. Observations and recommendations are separate fields.
"""
from __future__ import annotations

import re
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import viewer
from ..models import Alert, Factory, Machine, MaintenanceTask, User, utcnow
from ..schemas import AssistantQuery
from ..services import analyze_machine, data_mode, roi_assumptions

router = APIRouter(prefix="/assistant", tags=["assistant"])

TAG_RE = re.compile(r"\b(?:eeg-)?([a-z]{3})[- ]?([a-z]{3})[- ]?(\d{3})\b", re.IGNORECASE)
ID_RE = re.compile(r"\b(?:machine|asset)\s*#?(\d+)\b", re.IGNORECASE)


def _find_machine(db: Session, question: str, fallback_id: int | None) -> Machine | None:
    tag_match = TAG_RE.search(question)
    machines = db.scalars(select(Machine)).all()
    if tag_match:
        normalised = f"EEG-{tag_match.group(1).upper()}-{tag_match.group(2).upper()}-{tag_match.group(3)}"
        for m in machines:
            if m.tag.upper() == normalised:
                return m
    for m in machines:
        if m.name.lower() in question.lower():
            return m
        if m.tag.lower() in question.lower():
            return m
    id_match = ID_RE.search(question)
    if id_match:
        return db.get(Machine, int(id_match.group(1)))
    if fallback_id:
        return db.get(Machine, fallback_id)
    return None


def _machine_brief(db: Session, machine: Machine) -> dict:
    analysis = analyze_machine(db, machine, persist=False)
    factory = db.get(Factory, machine.factory_id)
    return {
        "tag": machine.tag, "name": machine.name, "id": machine.id,
        "factory": factory.name if factory else "—",
        "health": round(analysis.health_score, 1), "risk": analysis.risk_level,
        "confidence": analysis.confidence, "summary": analysis.summary,
        "factors": analysis.factors[:3], "recommendation": analysis.recommendation,
        "metrics": analysis.metrics,
    }


@router.get("/suggestions")
def suggestions(_: User = Depends(viewer)):
    return [
        "Which machines currently have the highest failure risk?",
        "Which machines have overdue maintenance?",
        "What sensor readings are abnormal right now?",
        "Summarise the equipment health of our factories.",
        "What maintenance should be performed on the highest-risk machine?",
        "How much maintenance cost has been recorded this quarter?",
    ]


@router.post("/query")
def query(payload: AssistantQuery, db: Session = Depends(get_db), user: User = Depends(viewer)):
    q = payload.question.lower().strip()
    mode = data_mode(db)
    result: dict = {
        "question": payload.question,
        "data_mode": mode,
        "generated_at": utcnow().isoformat(),
        "observations": [],
        "recommendations": [],
        "sources": [],
        "confidence_note": (
            "Answers are computed from records stored in MANTIS AI at query time. "
            + ("The fleet is SIMULATED demo data." if mode == "demo"
               else "The fleet is in LIVE mode; values come from authenticated telemetry ingest.")
        ),
    }

    machines = db.scalars(select(Machine)).all()
    if not machines:
        result["answer"] = "No machines are registered yet. Register an asset or connect a data source first."
        result["intent"] = "empty_fleet"
        return result

    # --- intent: riskiest machines
    if any(k in q for k in ("highest risk", "riskiest", "worst", "most critical", "failure risk")):
        briefs = [_machine_brief(db, m) for m in machines]
        briefs.sort(key=lambda b: b["health"])
        top = briefs[:5]
        result["intent"] = "risk_ranking"
        result["observations"] = [
            f"{b['tag']} — {b['name']}: health {b['health']}/100, {b['risk']} risk. "
            f"Primary factor: {b['factors'][0]['label'] + ' — ' + b['factors'][0]['narrative'] if b['factors'] else 'no material deviation'}."
            for b in top
        ]
        result["recommendations"] = [b["recommendation"]["actions"][0] for b in top[:3]]
        result["answer"] = (
            f"{len([b for b in briefs if b['risk'] in ('critical', 'high')])} of {len(briefs)} monitored assets are "
            f"at high or critical risk. The five lowest health scores are listed in the observations."
        )
        result["sources"] = [{"type": "machine_analytics", "count": len(briefs),
                              "description": "Latest model assessment per asset"}]
        return result

    # --- intent: why is a machine at risk
    if q.startswith("why") or "why is" in q or "explain" in q:
        machine = _find_machine(db, payload.question, payload.machine_id)
        if machine is None:
            result["intent"] = "explain_missing_target"
            result["answer"] = ("Name a machine (tag such as EEG-KLT-PRS-006 or an asset name) and I will explain "
                               "the factors driving its score.")
            return result
        brief = _machine_brief(db, machine)
        result["intent"] = "explain_machine"
        result["observations"] = [brief["summary"]] + [
            f"{f['label']}: {f['narrative']} (contribution {f['contribution']} points)"
            for f in brief["factors"]
        ]
        if not brief["factors"]:
            result["observations"].append(
                "No sensor is contributing a material deviation; the score is driven by normal variation.")
        result["recommendations"] = brief["recommendation"]["actions"]
        result["answer"] = (
            f"{brief['tag']} scores {brief['health']}/100 ({brief['risk']} risk) with "
            f"{brief['confidence']:.0%} evidence confidence. The explanation above is derived from the stored "
            f"telemetry window and the {mode} sensor set — it is not a prediction of a specific failure."
        )
        result["sources"] = [{"type": "sensor_readings", "count": 180,
                              "description": f"Telemetry window for {brief['tag']}"},
                             {"type": "machine_analytics", "count": 1, "description": "Live model assessment"}]
        return result

    # --- intent: overdue maintenance
    if "overdue" in q or ("late" in q and "maintenance" in q):
        now = utcnow()
        tasks = db.scalars(select(MaintenanceTask).where(
            MaintenanceTask.status != "completed",
            MaintenanceTask.scheduled_for.is_not(None),
            MaintenanceTask.scheduled_for < now,
        ).order_by(MaintenanceTask.scheduled_for)).all()
        mmap = {m.id: m for m in machines}
        result["intent"] = "overdue_maintenance"
        result["observations"] = [
            f"{mmap[t.machine_id].tag if t.machine_id in mmap else '—'} — {t.title}: due "
            f"{t.scheduled_for.date().isoformat()}, {(now - t.scheduled_for).days} day(s) late, priority {t.priority}."
            for t in tasks
        ] or ["No work order is currently past its scheduled date."]
        result["recommendations"] = [
            "Re-sequence overdue critical and high-priority work orders into the next available shift.",
            "Confirm spare-part availability before dispatching a technician.",
        ] if tasks else []
        result["answer"] = (f"{len(tasks)} work order(s) are overdue across the fleet as of "
                            f"{now.date().isoformat()}.")
        result["sources"] = [{"type": "maintenance_tasks", "count": len(tasks),
                              "description": "Open work orders with a scheduled date in the past"}]
        return result

    # --- intent: abnormal readings
    if "abnormal" in q or "sensor" in q or "reading" in q:
        briefs = [_machine_brief(db, m) for m in machines]
        flagged = [b for b in briefs if b["factors"]]
        flagged.sort(key=lambda b: b["health"])
        result["intent"] = "abnormal_readings"
        result["observations"] = [
            f"{b['tag']}: " + "; ".join(
                f"{f['label']} {f['latest']} {f['unit']} vs baseline {f['baseline']} {f['unit']} "
                f"({f['z_score']:+.1f}σ)" for f in b["factors"][:2]
            ) for b in flagged[:6]
        ] or ["Every monitored channel is currently within its configured limits."]
        result["answer"] = (
            f"{len(flagged)} asset(s) have at least one channel materially outside their learned baseline. "
            "Values above are stored measurements, not estimates."
        )
        result["recommendations"] = [b["recommendation"]["actions"][0] for b in flagged[:3]]
        result["sources"] = [{"type": "sensor_readings", "count": sum(180 for _ in flagged[:6]),
                              "description": "Recent telemetry windows"}]
        return result

    # --- intent: factory summary
    if "summar" in q or "factory" in q or "overview" in q or "fleet" in q:
        briefs = [_machine_brief(db, m) for m in machines]
        by_risk = {k: sum(1 for b in briefs if b["risk"] == k) for k in ("low", "medium", "high", "critical")}
        factories = db.scalars(select(Factory)).all()
        factory_lines = []
        for f in factories:
            subset = [_machine_brief(db, m) for m in machines if m.factory_id == f.id]
            if not subset:
                continue
            avg = sum(b["health"] for b in subset) / len(subset)
            factory_lines.append(
                f"{f.name} ({f.city}): {len(subset)} assets, average health {avg:.0f}/100, "
                f"{sum(1 for b in subset if b['risk'] in ('high', 'critical'))} asset(s) at high or critical risk."
            )
        result["intent"] = "fleet_summary"
        result["observations"] = factory_lines + [
            f"Fleet risk distribution — low {by_risk['low']}, medium {by_risk['medium']}, "
            f"high {by_risk['high']}, critical {by_risk['critical']}."
        ]
        result["recommendations"] = [
            "Prioritise the critical-risk assets for physical inspection this week.",
            "Confirm that overdue preventive work is scheduled before it becomes corrective.",
        ]
        result["answer"] = (f"{len(briefs)} assets are monitored across {len(factories)} factories. "
                            f"Average fleet health is {sum(b['health'] for b in briefs) / len(briefs):.0f}/100.")
        result["sources"] = [{"type": "machine_analytics", "count": len(briefs),
                              "description": "Latest assessment for every asset"}]
        return result

    # --- intent: cost
    if "cost" in q or "spend" in q or "budget" in q:
        since = utcnow() - timedelta(days=90)
        tasks = db.scalars(select(MaintenanceTask).where(
            MaintenanceTask.created_at >= since)).all()
        total = sum(float(t.actual_cost or t.estimated_cost or 0) for t in tasks)
        completed = [t for t in tasks if t.status == "completed"]
        roi = roi_assumptions(db)
        result["intent"] = "cost_summary"
        result["observations"] = [
            f"Recorded maintenance value in the last 90 days: {total:,.0f} {roi.get('currency', 'ETB')} "
            f"across {len(tasks)} work orders ({len(completed)} completed).",
            "These are recorded costs from work orders, not projected savings.",
        ]
        result["recommendations"] = [
            "Review the highest-cost corrective tasks to see whether an earlier predictive intervention was possible."
        ]
        result["answer"] = (f"Recorded maintenance value for the last 90 days is "
                            f"{total:,.0f} {roi.get('currency', 'ETB')}.")
        result["sources"] = [{"type": "maintenance_tasks", "count": len(tasks),
                              "description": "Work orders created in the last 90 days"}]
        return result

    # --- intent: open alerts
    if "alert" in q:
        alerts = db.scalars(select(Alert).where(
            Alert.status.in_(("open", "acknowledged", "investigating")))).all()
        mmap = {m.id: m for m in machines}
        result["intent"] = "open_alerts"
        result["observations"] = [
            f"{a.severity.upper()}: {mmap[a.machine_id].tag if a.machine_id in mmap else '—'} — {a.title} "
            f"({a.status}, detected {a.detected_at.date().isoformat()})"
            for a in sorted(alerts, key=lambda a: a.detected_at, reverse=True)[:8]
        ] or ["There are no active alerts."]
        result["answer"] = f"{len(alerts)} active alert(s) require attention."
        result["recommendations"] = [
            "Acknowledge critical alerts first, then create work orders from those that need physical inspection."
        ] if alerts else []
        result["sources"] = [{"type": "alerts", "count": len(alerts), "description": "Non-terminal alerts"}]
        return result

    # --- intent: maintenance recommendation for a machine
    if "what maintenance" in q or "what should" in q or "recommend" in q:
        machine = _find_machine(db, payload.question, payload.machine_id)
        if machine is None:
            briefs = sorted((_machine_brief(db, m) for m in machines), key=lambda b: b["health"])
            brief = briefs[0]
            result["observations"] = [f"Lowest-health asset is {brief['tag']} ({brief['health']}/100)."]
        else:
            brief = _machine_brief(db, machine)
            result["observations"] = [brief["summary"]]
        rec = brief["recommendation"]
        result["intent"] = "recommendation"
        result["recommendations"] = [
            f"Urgency: {rec['urgency']} (target window {rec['estimated_window_hours']} h).",
            *rec["actions"],
            f"Parts to stage: {', '.join(rec['suggested_parts'])}.",
        ]
        result["answer"] = (f"Recommended intervention for {brief['tag']}: {rec['urgency'].lower()} action. "
                            f"Rationale: {rec['rationale']}")
        result["sources"] = [{"type": "machine_analytics", "count": 1,
                              "description": "Model assessment and rule-based recommendation"}]
        return result

    # --- fallback: fleet overview, stated as such
    briefs = [_machine_brief(db, m) for m in machines]
    briefs.sort(key=lambda b: b["health"])
    result["intent"] = "fallback_overview"
    result["observations"] = [
        f"{b['tag']} — health {b['health']}/100 ({b['risk']})." for b in briefs[:5]
    ]
    result["answer"] = (
        "I can answer questions about fleet risk, a specific machine's health drivers, abnormal sensor readings, "
        "overdue work, recorded maintenance cost and active alerts. I do not speculate beyond stored data. "
        "Here is the current lowest-health group to start from."
    )
    result["sources"] = [{"type": "machine_analytics", "count": len(briefs),
                          "description": "Latest assessment for every asset"}]
    return result
