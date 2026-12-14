from statistics import mean

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import require_roles, viewer
from ..models import Factory, Machine, User
from ..ml import engine
from ..services import analyze_machine, audit, data_mode, machines_for, run_fleet_analysis

router = APIRouter(prefix="/analytics", tags=["analytics"])

# Who may trigger a fleet-wide recompute (it writes snapshots + alerts)
analytics_operator = require_roles("admin", "engineer")


@router.get("/model")
def model_card(_: User = Depends(viewer)):
    """The exact methodology the UI displays next to every prediction."""
    return {
        "model_version": settings.model_version,
        "type": "Unsupervised deviation baseline with Isolation Forest",
        "window_readings": settings.analytics_window,
        "trend_window_readings": settings.analytics_trend_points,
        "anomaly_contamination": settings.anomaly_contamination,
        "sklearn_available": engine.SKLEARN_AVAILABLE,
        "risk_bands": [{"level": level, "min_health": th} for th, level in engine.RISK_BANDS],
        "sensors": [{"key": s["key"], "label": s["label"], "unit": s["unit"], "weight": s["weight"],
                     "adverse_direction": s["adverse"]} for s in engine.SENSOR_SPECS],
        "pipeline": [
            "Load the last N telemetry samples per asset",
            "Compute robust baseline (median, MAD) per sensor — resistant to the failure period itself",
            "Score latest deviation, limit breach and 24-sample trend",
            "Train a per-asset Isolation Forest on rolling window features (mean/std/max/delta + cross-signal ratios)",
            "Blend weighted deviation (55%), trend (25%) and anomaly score (20%) into a 0–100 health score",
            "Subtract a bounded overdue-maintenance penalty (max 6 points)",
            "Classify risk, rank contributing factors, attach evidence confidence",
            "Emit deduplicated alert candidates and maintenance recommendations",
        ],
        "limitations": [
            "Unsupervised: it detects deviation from learned behaviour, not labelled failure outcomes.",
            "No validated accuracy metric exists until labelled failure events are available from EEG.",
            "Confidence reflects data sufficiency and model agreement, never P(failure).",
            "Seasonal load changes and sensor recalibration require a baseline reset.",
            "Health is a prioritisation tool, not a guarantee that an asset will or will not fail.",
        ],
        "upgrade_path": (
            "Persist feature windows and maintenance outcomes; once >=30 labelled failure events per machine "
            "category exist, train a supervised survival model (gradient boosting + survival loss) behind the "
            "same API contract and report measured precision/recall against a held-out time split."
        ),
    }


@router.get("/fleet")
def fleet_analytics(factory_id: int | None = None, db: Session = Depends(get_db),
                    _: User = Depends(viewer)):
    machines = machines_for(db, factory_id)
    factories = {f.id: f for f in db.scalars(select(Factory)).all()}
    rows = []
    analyses = []
    for machine in machines:
        analysis = analyze_machine(db, machine, persist=False)
        analyses.append(analysis)
        rows.append({
            "machine_id": machine.id, "tag": machine.tag, "name": machine.name,
            "category": machine.category, "factory": factories[machine.factory_id].name
            if machine.factory_id in factories else "—",
            "criticality": machine.criticality, "status": machine.status,
            **analysis.to_dict(),
        })
    rows.sort(key=lambda r: r["health_score"])
    distribution = {level: sum(1 for r in rows if r["risk_level"] == level)
                    for level in ("low", "medium", "high", "critical")}
    sensor_anomalies: dict[str, int] = {}
    for analysis in analyses:
        for factor in analysis.factors:
            sensor_anomalies[factor["label"]] = sensor_anomalies.get(factor["label"], 0) + 1
    return {
        "generated_at": analyses[0].computed_at.isoformat() if analyses else None,
        "data_mode": data_mode(db),
        "model_version": settings.model_version,
        "machines": rows,
        "distribution": distribution,
        "average_health": round(mean([a.health_score for a in analyses]), 1) if analyses else 0,
        "average_confidence": round(mean([a.confidence for a in analyses]), 2) if analyses else 0,
        "anomaly_methods": sorted({a.anomaly_method for a in analyses}),
        "sensor_anomaly_counts": [{"label": k, "count": v}
                                  for k, v in sorted(sensor_anomalies.items(), key=lambda kv: kv[1], reverse=True)],
        "highest_anomaly": sorted(
            [{"machine_id": r["machine_id"], "tag": r["tag"], "name": r["name"],
              "anomaly_score": r["anomaly_score"], "health_score": r["health_score"],
              "risk_level": r["risk_level"]} for r in rows],
            key=lambda r: r["anomaly_score"], reverse=True)[:5],
    }


@router.get("/machine/{machine_id}")
def machine_analysis(machine_id: int, db: Session = Depends(get_db), _: User = Depends(viewer)):
    machine = db.get(Machine, machine_id)
    if machine is None:
        raise HTTPException(404, "Machine not found")
    return analyze_machine(db, machine, persist=False).to_dict()


@router.post("/run")
def run_analysis(factory_id: int | None = None, db: Session = Depends(get_db),
                 user: User = Depends(analytics_operator)):
    result = run_fleet_analysis(db, factory_id=factory_id, persist=True)
    audit(db, user.id, "analytics.run", "fleet", factory_id or "all",
          {"machines": result["machines_analyzed"], "alerts": result["alerts_created"]})
    db.commit()
    return result
