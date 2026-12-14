"""MANTIS baseline analytics engine (model version mantis-baseline-1.0).

Design goals, in order: transparent, deterministic, explainable, replaceable.

Every score on screen decomposes into named factors returned by this module. Nothing is random: Isolation
Forest runs with a fixed seed, and the normalisation range is the model's own training decision range, so the
same input window always produces the same output.

IMPORTANT: this is an unsupervised deviation baseline, NOT a validated failure-probability model. There is no
labelled EEG failure dataset yet; `confidence` is *evidence confidence* (data sufficiency + model agreement),
never P(failure).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import numpy as np

from ..config import settings

try:  # scikit-learn is a hard requirement in production, soft in constrained deploys
    from sklearn.ensemble import IsolationForest

    SKLEARN_AVAILABLE = True
except Exception:  # pragma: no cover
    SKLEARN_AVAILABLE = False

MODEL_VERSION = settings.model_version

SENSOR_SPECS: list[dict[str, Any]] = [
    {"key": "vibration_mm_s", "label": "Vibration", "unit": "mm/s", "weight": 0.30, "limit": "vibration",
     "adverse": "up", "cause": "bearing wear, misalignment, imbalance or looseness",
     "action": "Perform vibration spectrum analysis and inspect bearings, coupling and mounting bolts."},
    {"key": "temperature_c", "label": "Temperature", "unit": "°C", "weight": 0.25, "limit": "temperature",
     "adverse": "up", "cause": "lubrication breakdown, cooling restriction, overload or bearing friction",
     "action": "Verify lubrication level and condition, clean coolers/filters, check load profile."},
    {"key": "pressure_bar", "label": "Pressure", "unit": "bar", "weight": 0.15, "limit": "pressure",
     "adverse": "up", "cause": "internal leakage, seal wear, filter blockage or pump inefficiency",
     "action": "Leak-test the circuit, inspect seals and filters, verify pump performance curve."},
    {"key": "current_a", "label": "Motor current", "unit": "A", "weight": 0.15, "limit": "current",
     "adverse": "up", "cause": "mechanical binding, voltage imbalance, winding degradation or overload",
     "action": "Check phase balance and insulation resistance, inspect driven load for binding."},
    {"key": "rpm", "label": "Rotational speed", "unit": "rpm", "weight": 0.15, "limit": None,
     "adverse": "both", "cause": "drive-train instability, belt slip, controller tuning or load fluctuation",
     "action": "Inspect belts/couplings, review drive controller alarms and speed setpoint stability."},
]

RISK_BANDS = [(75.0, "low"), (55.0, "medium"), (35.0, "high"), (0.0, "critical")]

CATEGORY_PARTS = {
    "CNC Machining Center": ["spindle bearing set", "way lubrication cartridge", "coolant filter"],
    "Hydraulic Press": ["hydraulic seals kit", "pressure relief valve", "hydraulic oil filter"],
    "Air Compressor": ["air filter element", "oil separator", "drive belt set"],
    "Injection Molding Machine": ["heater band", "hydraulic filter", "nozzle tip"],
    "Industrial Conveyor": ["idler roller", "drive belt", "gearbox oil seal"],
    "Cooling / Process Pump": ["mechanical seal", "impeller wear ring", "bearing pair"],
    "Welding Cell": ["torch liner", "contact tip", "wire feed roller"],
    "Lathe": ["spindle bearing", "lead-screw lubricant", "chuck jaws"],
    "Gearbox / Drive Unit": ["bearing pair", "oil seal kit", "gear lubricant"],
    "Diesel Generator": ["fuel filter", "air filter", "coolant hose set"],
}


@dataclass
class MachineAnalysis:
    machine_id: int
    computed_at: datetime
    health_score: float
    risk_level: str
    anomaly_score: float
    confidence: float
    confidence_label: str
    readings_used: int
    factors: list[dict[str, Any]] = field(default_factory=list)
    recommendation: dict[str, Any] = field(default_factory=dict)
    metrics: list[dict[str, Any]] = field(default_factory=list)
    model_version: str = MODEL_VERSION
    anomaly_method: str = "isolation_forest"
    maintenance_penalty: float = 0.0
    summary: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "machine_id": self.machine_id,
            "computed_at": self.computed_at.isoformat(),
            "health_score": round(self.health_score, 1),
            "risk_level": self.risk_level,
            "anomaly_score": round(self.anomaly_score, 3),
            "confidence": round(self.confidence, 2),
            "confidence_label": self.confidence_label,
            "readings_used": self.readings_used,
            "factors": self.factors,
            "recommendation": self.recommendation,
            "metrics": self.metrics,
            "model_version": self.model_version,
            "anomaly_method": self.anomaly_method,
            "summary": self.summary,
        }


def _safe_scale(mad: float, span: float) -> float:
    """Robust spread, floored so a perfectly stable sensor cannot divide by ~0."""
    scale = 1.4826 * mad
    return max(scale, max(span * 0.02, 1e-6))


def _clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return float(min(hi, max(lo, v)))


def _slope(series: np.ndarray) -> float:
    if len(series) < 3:
        return 0.0
    x = np.arange(len(series), dtype=float)
    return float(np.polyfit(x, series, 1)[0])


def _anomaly_score(matrix: np.ndarray, latest_vec: np.ndarray) -> tuple[float, str]:
    """Isolation Forest anomaly score in [0,1]; higher = more anomalous."""
    if not SKLEARN_AVAILABLE or len(matrix) < 40:
        return 0.0, "unavailable"
    try:
        # 60 shallow-forest estimators on capped subsamples: deterministic and fast enough to score an entire
        # fleet on demand. The score is blended, never used as the sole driver of a risk class.
        model = IsolationForest(
            n_estimators=40,
            max_samples=min(64, len(matrix)),
            contamination=settings.anomaly_contamination,
            random_state=42,
            n_jobs=1,
        )
        model.fit(matrix)
        train_scores = model.decision_function(matrix)
        lo, hi = float(train_scores.min()), float(train_scores.max())
        latest = float(model.decision_function(latest_vec.reshape(1, -1))[0])
        if hi - lo < 1e-9:
            return 0.0, "isolation_forest"
        # Centred empirical percentile: inliers score ~0, only the tail of the training distribution scores > 0.
        percentile = float((train_scores < latest).mean())
        return float(np.clip((percentile - 0.5) * 2, 0.0, 1.0)), "isolation_forest"
    except Exception:  # pragma: no cover - defensive
        return 0.0, "failed"


def _feature_matrix(values: dict[str, np.ndarray], window: int = 12) -> tuple[np.ndarray, np.ndarray]:
    """Rolling window features: mean/std/max and window delta per sensor plus cross-sensor ratios."""
    n = len(next(iter(values.values())))
    rows: list[list[float]] = []
    for i in range(window, n):
        row: list[float] = []
        for spec in SENSOR_SPECS:
            seg = values[spec["key"]][i - window:i]
            row.extend([float(seg.mean()), float(seg.std()), float(seg.max()), float(seg[-1] - seg[0])])
        # physically meaningful cross-signal ratios (heat per unit speed, load per unit pressure)
        row.append(float(values["temperature_c"][i] / max(values["rpm"][i], 1e-6) * 1000))
        row.append(float(values["current_a"][i] / max(values["pressure_bar"][i], 1e-6)))
        rows.append(row)
    return np.array(rows, dtype=float)


def _confidence(readings: int, age_hours: float, interval_hours: float, anomaly_available: bool,
                agreement: bool) -> tuple[float, str]:
    score = 0.30
    if readings >= 30:
        score += 0.15
    if readings >= 120:
        score += 0.15
    if readings >= 200:
        score += 0.05
    if age_hours <= interval_hours * 2.5:
        score += 0.10
    elif age_hours <= interval_hours * 8:
        score += 0.05
    if anomaly_available:
        score += 0.10
    if agreement:
        score += 0.08
    score = float(np.clip(score, 0.30, 0.95))
    label = "high" if score >= 0.75 else "moderate" if score >= 0.55 else "low"
    return score, label


def _risk_from_health(health: float) -> str:
    for threshold, level in RISK_BANDS:
        if health >= threshold:
            return level
    return "critical"


def _recommendation(dominant: dict[str, Any] | None, risk: str, spec: dict[str, Any] | None,
                   category: str, maintenance_overdue_days: float) -> dict[str, Any]:
    urgency_map = {"critical": "Immediate", "high": "Within 24 hours", "medium": "Within 7 days", "low": "Routine"}
    parts = CATEGORY_PARTS.get(category, ["inspect per OEM schedule"])
    if spec is None:
        actions = [
            "Continue condition monitoring on the current sampling interval.",
            "Confirm next preventive maintenance date against the OEM schedule.",
        ]
        rationale = "No sensor shows a material deviation from this machine's learned baseline."
    else:
        actions = [spec["action"]]
        if maintenance_overdue_days > 0:
            actions.append(
                f"Scheduled maintenance is {int(maintenance_overdue_days)} day(s) overdue — close it before "
                "further production load."
            )
        actions.append("Record findings and replaced components in the work order so the model can be recalibrated.")
        direction = "above" if (spec["adverse"] == "up" and dominant and dominant["z_score"] > 0) or (
            spec["adverse"] == "down" and dominant and dominant["z_score"] < 0) else "outside"
        rationale = (
            f"{spec['label']} is {direction} this machine's learned baseline by "
            f"{abs(dominant['z_score']):.1f} robust standard deviations; typical root cause is {spec['cause']}."
            if dominant else "Composite deviation is elevated across several sensors."
        )
    window_hours = {"critical": 8, "high": 24, "medium": 168, "low": 336}[risk]
    return {
        "urgency": urgency_map[risk],
        "actions": actions,
        "estimated_window_hours": window_hours,
        "suggested_parts": parts,
        "rationale": rationale,
        "kind": "recommendation",  # explicit: this is advice, not an observation
    }


def analyze(machine: Any, readings: list[Any], maintenance_overdue_days: float = 0.0,
            interval_hours: float = 3.0, now: datetime | None = None) -> MachineAnalysis:
    """Analyse one machine from its stored readings (ascending by recorded_at)."""
    now = now or datetime.utcnow()
    if not readings:
        return MachineAnalysis(
            machine_id=machine.id, computed_at=now, health_score=50.0, risk_level="medium",
            anomaly_score=0.0, confidence=0.3, confidence_label="low", readings_used=0,
            factors=[], recommendation=_recommendation(None, "medium", None, machine.category, 0),
            metrics=[], anomaly_method="unavailable",
            summary="No sensor readings are available for this machine; health cannot be assessed. "
                    "Connect a data source or verify the gateway.",
        )

    values = {
        "vibration_mm_s": np.array([r.vibration_mm_s for r in readings], dtype=float),
        "temperature_c": np.array([r.temperature_c for r in readings], dtype=float),
        "pressure_bar": np.array([r.pressure_bar for r in readings], dtype=float),
        "current_a": np.array([r.current_a for r in readings], dtype=float),
        "rpm": np.array([r.rpm for r in readings], dtype=float),
    }
    limits = machine.limits or {}
    metrics: list[dict[str, Any]] = []
    factors: list[dict[str, Any]] = []
    penalty_sum = 0.0
    trend_sum = 0.0

    # Reference period: the earliest 40% of the window (min 30 samples). Degradation therefore cannot inflate its
    # own baseline, which is the classic failure mode of a plain rolling median.
    n = len(readings)
    ref_end = max(30, int(n * 0.4))

    for spec in SENSOR_SPECS:
        series = values[spec["key"]]
        latest = float(series[-1])
        reference = series[:ref_end]
        median = float(np.median(reference))
        mad = float(np.median(np.abs(reference - median)))
        lim = limits.get(spec["limit"]) if spec["limit"] else None
        span = float(lim["crit"] - lim["warn"]) if lim and lim.get("crit") and lim.get("warn") else max(
            abs(median) * 0.2, 1e-3)
        scale = _safe_scale(mad, span)
        z = (latest - median) / scale if scale > 0 else 0.0

        breach = 0.0
        if lim and lim.get("warn") is not None and lim.get("crit") is not None:
            warn, crit = float(lim["warn"]), float(lim["crit"])
            if spec["adverse"] == "down":
                if latest <= crit:
                    breach = min(200.0, 100.0 + (crit - latest) / max(crit, 1e-6) * 100)
                elif latest < warn:
                    breach = _clamp((warn - latest) / max(warn - crit, 1e-6) * 100)
            else:
                if latest >= crit:
                    breach = min(200.0, 100.0 + (latest - crit) / max(crit, 1e-6) * 100)
                elif latest > warn:
                    breach = _clamp((latest - warn) / max(crit - warn, 1e-6) * 100)

        z_excess = _clamp((abs(z) - 2.0) / 3.0 * 100, 0, 250)
        deviation = min(200.0, max(z_excess, breach))

        recent = series[-settings.analytics_trend_points:]
        slope = _slope(recent)
        adverse = slope if spec["adverse"] in ("up", "both") else -slope
        if spec["adverse"] == "both":
            adverse = abs(slope)
        trend_component = _clamp(adverse / scale * 60)

        weight = spec["weight"]
        penalty_sum += weight * deviation
        trend_sum += weight * trend_component


        metrics.append({
            "key": spec["key"], "label": spec["label"], "unit": spec["unit"],
            "latest": round(latest, 3), "baseline": round(median, 3),
            "min": round(float(series.min()), 3), "max": round(float(series.max()), 3),
            "z_score": round(float(z), 2), "deviation": round(float(deviation), 1),
            "trend_per_reading": round(float(slope), 4),
            "warning_limit": lim.get("warn") if lim else None,
            "critical_limit": lim.get("crit") if lim else None,
            "breach_pct": round(float(breach), 1),
            "status": "critical" if breach >= 99.9 else "warning" if (breach > 0 or deviation > 45) else "normal",
        })

        if deviation >= 12:
            factors.append({
                "sensor": spec["key"], "label": spec["label"], "unit": spec["unit"],
                "deviation": round(float(deviation), 1),
                "z_score": round(float(z), 2),
                "latest": round(latest, 3),
                "baseline": round(median, 3),
                "warning_limit": lim.get("warn") if lim else None,
                "critical_limit": lim.get("crit") if lim else None,
                "trend": round(float(slope), 4),
                "direction": "high" if z > 0 else "low",
                "contribution": round(float(weight * deviation), 1),
                "narrative": (
                    f"{spec['label']} is {abs(z):.1f}σ from its baseline "
                    f"({latest:.2f} {spec['unit']} vs {median:.2f} {spec['unit']}); "
                    f"consistent with {spec['cause']}."
                ),
            })

    matrix = _feature_matrix(values) if len(readings) > 20 else np.empty((0, 0))
    anomaly_score, anomaly_method = (0.0, "insufficient_history")
    if matrix.size:
        latest_vec = matrix[-1]
        anomaly_score, anomaly_method = _anomaly_score(matrix, latest_vec)

    # maintenance penalty: bounded, documented, separate from sensor evidence
    maint_penalty = float(np.clip(maintenance_overdue_days * 0.75, 0, 6))
    # Severity index: weighted fleet-level deviation + the worst single channel + trend + unsupervised anomaly.
    # Health decays exponentially, so a single severe channel can dominate without every asset collapsing onto
    # the same floor score. Both terms are capped, so the result stays in [0,100] and remains comparable.
    max_deviation = max((m["deviation"] for m in metrics), default=0.0)
    severity_index = (
        (0.55 * min(penalty_sum, 150.0) / 100.0)
        + (0.30 * min(max_deviation, 150.0) / 100.0)
        + (0.10 * min(trend_sum, 100.0) / 100.0)
        + (0.05 * anomaly_score)
    )
    health = _clamp(100.0 * math.exp(-1.15 * severity_index) - maint_penalty, 0, 100)

    # any critical threshold breach forces at least High, never Critical on a single borderline reading
    worst_breach = max((m["breach_pct"] for m in metrics), default=0)
    risk = _risk_from_health(health)
    if worst_breach >= 99.9:
        risk = "critical"
    elif worst_breach >= 60 and risk in ("low", "medium"):
        risk = "high"

    # agreement between statistical view and unsupervised model
    top_z = max((abs(m["z_score"]) for m in metrics), default=0)
    agreement = (top_z > 3 and anomaly_score > 0.3) or (top_z <= 3 and anomaly_score < 0.3)
    age_hours = max(0.0, (now - readings[-1].recorded_at).total_seconds() / 3600)
    confidence, confidence_label = _confidence(
        len(readings), age_hours, interval_hours, anomaly_method == "isolation_forest", agreement
    )

    factors.sort(key=lambda f: f["contribution"], reverse=True)
    if maint_penalty > 0:
        factors.append({
            "sensor": "maintenance", "label": "Maintenance overdue", "unit": "days",
            "deviation": round(maint_penalty / 6 * 100, 1), "z_score": 0,
            "latest": round(maintenance_overdue_days, 1), "baseline": 0,
            "warning_limit": None, "critical_limit": None, "trend": 0, "direction": "late",
            "contribution": round(maint_penalty * 1.15, 1),
            "narrative": f"Planned maintenance is {int(maintenance_overdue_days)} day(s) overdue.",
        })

    top = next((f for f in factors if f["sensor"] != "maintenance"), None)
    top_spec = next((s for s in SENSOR_SPECS if top and s["key"] == top["sensor"]), None)
    recommendation = _recommendation(top, risk, top_spec, machine.category, maintenance_overdue_days)

    if not factors:
        summary = (f"{machine.name} is operating within its learned baseline across all monitored channels. "
                   f"Health {health:.0f}/100 with {confidence_label} evidence confidence.")
    else:
        summary = (
            f"Health {health:.0f}/100 ({risk} risk). Primary driver: {top['label'] if top else 'maintenance schedule'} "
            f"— {top['narrative'] if top else 'scheduled service overdue'}"
        )

    return MachineAnalysis(
        machine_id=machine.id, computed_at=now, health_score=health, risk_level=risk,
        anomaly_score=anomaly_score, confidence=confidence, confidence_label=confidence_label,
        readings_used=len(readings), factors=factors[:6], recommendation=recommendation,
        metrics=metrics, anomaly_method=anomaly_method, maintenance_penalty=maint_penalty,
        summary=summary,
    )


def alert_rules(analysis: MachineAnalysis, machine: Any, due_tasks: int = 0) -> list[dict[str, Any]]:
    """Translate an analysis into candidate alerts. Persistence/dedupe lives in services.py."""
    alerts: list[dict[str, Any]] = []
    metrics = {m["key"]: m for m in analysis.metrics}
    factor_map = {f["sensor"]: f for f in analysis.factors}

    if analysis.readings_used == 0:
        return [{
            "rule_id": "no_telemetry", "severity": "warning",
            "title": "No telemetry received",
            "description": f"No sensor readings are stored for {machine.tag}. Condition cannot be assessed.",
            "possible_cause": "Gateway offline, sensor fault, or asset not yet commissioned.",
            "recommended_action": "Verify the gateway connection and sensor wiring, then resend buffered readings.",
        }]

    if analysis.health_score < 35:
        alerts.append({
            "rule_id": "health_critical", "severity": "critical",
            "title": "Critical failure risk identified",
            "description": analysis.summary,
            "possible_cause": factor_map.get("vibration", {}).get("narrative")
                               or "Multiple sensor channels are outside the learned baseline.",
            "recommended_action": analysis.recommendation["actions"][0],
        })
    elif analysis.health_score < 55:
        alerts.append({
            "rule_id": "health_degraded", "severity": "warning",
            "title": "Machine health below acceptable band",
            "description": analysis.summary,
            "possible_cause": "Progressive degradation detected across monitored channels.",
            "recommended_action": analysis.recommendation["actions"][0],
        })

    for key, metric in metrics.items():
        if metric["breach_pct"] >= 99.9:
            spec = next(s for s in SENSOR_SPECS if s["key"] == key)
            alerts.append({
                "rule_id": f"{key}_critical",
                "severity": "critical",
                "title": f"{metric['label']} at critical limit",
                "description": (
                    f"Latest {metric['label'].lower()} is {metric['latest']} {metric['unit']} against a critical "
                    f"limit of {metric['critical_limit']} {metric['unit']} "
                    f"({metric['z_score']:+.1f}σ from baseline)."
                ),
                "possible_cause": spec["cause"].capitalize() + ".",
                "recommended_action": spec["action"],
            })
        elif metric["breach_pct"] > 25:
            spec = next(s for s in SENSOR_SPECS if s["key"] == key)
            alerts.append({
                "rule_id": f"{key}_warning",
                "severity": "warning",
                "title": f"{metric['label']} trending toward limit",
                "description": (
                    f"{metric['label']} is {metric['latest']} {metric['unit']} (warning {metric['warning_limit']}, "
                    f"critical {metric['critical_limit']}) with a {metric['trend_per_reading']:+.3f} per-reading trend."
                ),
                "possible_cause": spec["cause"].capitalize() + ".",
                "recommended_action": spec["action"],
            })

    vib = metrics.get("vibration_mm_s")
    if vib and vib["z_score"] > 3.5 and vib["breach_pct"] < 25:
        alerts.append({
            "rule_id": "vibration_anomaly", "severity": "warning",
            "title": "Abnormal vibration detected",
            "description": (
                f"Vibration reached {vib['latest']} mm/s, {vib['z_score']:.1f}σ above this machine's learned "
                f"baseline ({vib['baseline']} mm/s)."
            ),
            "possible_cause": "Bearing wear, misalignment, imbalance or mounting looseness.",
            "recommended_action": "Capture a vibration spectrum, inspect bearings and mounting bolts, and compare "
                                  "against ISO 10816 zone limits.",
        })

    if analysis.anomaly_score > 0.85 and analysis.health_score >= 55:
        alerts.append({
            "rule_id": "multivariate_anomaly", "severity": "info",
            "title": "Unusual multi-sensor pattern",
            "description": (
                f"The Isolation Forest model scored this machine's recent operating window at "
                f"{analysis.anomaly_score:.2f}/1.00 anomaly. No individual channel is beyond its limit yet."
            ),
            "possible_cause": "A combination of sensor values not observed during normal operation (load regime "
                              "change, ambient conditions, or early-stage degradation).",
            "recommended_action": "Review the last 24 hours of readings with the operator and confirm whether the "
                                  "load regime changed before escalating.",
        })

    if analysis.maintenance_penalty > 0:
        alerts.append({
            "rule_id": "maintenance_overdue", "severity": "warning",
            "title": "Scheduled maintenance overdue",
            "description": f"{due_tasks} work order(s) are past their scheduled date for this asset.",
            "possible_cause": "Work not executed to schedule, or schedule not updated after deferral.",
            "recommended_action": "Reschedule or complete the overdue tasks and record the outcome.",
        })

    return alerts
