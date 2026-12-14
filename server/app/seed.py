"""Deterministic simulated fleet for DEMO mode.

Everything here is labelled simulated: no real EEG asset, sensor value, cost or failure event is represented.
The generator injects physically plausible degradation trajectories so the analytics engine can be demonstrated
and its behaviour inspected, not to imply validated plant performance.
"""
from __future__ import annotations

import math
import random
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .models import (
    Alert,
    DeviceKey,
    Factory,
    Machine,
    MaintenanceTask,
    SensorReading,
    User,
    utcnow,
)
from .security import hash_password, hash_device_key, generate_device_key
from .services import DEFAULT_ROI, analyze_machine, roi_assumptions, set_setting
from .ml import engine

DEMO_PASSWORD = "Mantis#2026"

CATEGORY_BASE: dict[str, dict] = {
    "CNC Machining Center": {
        "vibration": 2.3, "temperature": 44, "pressure": 5.6, "current": 18, "rpm": 6000,
        "limits": {"vibration": {"warn": 4.5, "crit": 7.1}, "temperature": {"warn": 65, "crit": 80},
                   "pressure": {"warn": 6.5, "crit": 8.0}, "current": {"warn": 24, "crit": 30}},
        "manufacturer": "DMG MORI", "model": "NHX 4000",
    },
    "Hydraulic Press": {
        "vibration": 3.4, "temperature": 48, "pressure": 172, "current": 42, "rpm": 45,
        "limits": {"vibration": {"warn": 5.8, "crit": 9.0}, "temperature": {"warn": 70, "crit": 86},
                   "pressure": {"warn": 196, "crit": 210}, "current": {"warn": 52, "crit": 60}},
        "manufacturer": "Schuler", "model": "MSP 250",
    },
    "Air Compressor": {
        "vibration": 3.0, "temperature": 62, "pressure": 8.2, "current": 55, "rpm": 2970,
        "limits": {"vibration": {"warn": 5.0, "crit": 7.5}, "temperature": {"warn": 85, "crit": 98},
                   "pressure": {"warn": 9.4, "crit": 10.2}, "current": {"warn": 66, "crit": 75}},
        "manufacturer": "Atlas Copco", "model": "GA 55",
    },
    "Injection Molding Machine": {
        "vibration": 2.5, "temperature": 58, "pressure": 145, "current": 38, "rpm": 90,
        "limits": {"vibration": {"warn": 4.8, "crit": 7.0}, "temperature": {"warn": 78, "crit": 92},
                   "pressure": {"warn": 165, "crit": 180}, "current": {"warn": 46, "crit": 54}},
        "manufacturer": "Haitian", "model": "MA 2100",
    },
    "Industrial Conveyor": {
        "vibration": 3.1, "temperature": 40, "pressure": 4.2, "current": 12, "rpm": 480,
        "limits": {"vibration": {"warn": 5.2, "crit": 8.0}, "temperature": {"warn": 60, "crit": 75},
                   "pressure": {"warn": 5.5, "crit": 6.5}, "current": {"warn": 16, "crit": 20}},
        "manufacturer": "Continental", "model": "CONV-800",
    },
    "Cooling / Process Pump": {
        "vibration": 3.3, "temperature": 54, "pressure": 4.8, "current": 22, "rpm": 1470,
        "limits": {"vibration": {"warn": 5.5, "crit": 8.5}, "temperature": {"warn": 74, "crit": 88},
                   "pressure": {"warn": 6.0, "crit": 7.0}, "current": {"warn": 28, "crit": 34}},
        "manufacturer": "Grundfos", "model": "NK 80",
    },
    "Welding Cell": {
        "vibration": 1.7, "temperature": 45, "pressure": 5.0, "current": 16, "rpm": 1200,
        "limits": {"vibration": {"warn": 3.6, "crit": 5.5}, "temperature": {"warn": 66, "crit": 80},
                   "pressure": {"warn": 6.2, "crit": 7.2}, "current": {"warn": 22, "crit": 28}},
        "manufacturer": "Fronius", "model": "TPS 400i",
    },
    "Lathe": {
        "vibration": 2.4, "temperature": 40, "pressure": 5.2, "current": 14, "rpm": 900,
        "limits": {"vibration": {"warn": 4.6, "crit": 7.2}, "temperature": {"warn": 62, "crit": 78},
                   "pressure": {"warn": 6.6, "crit": 7.8}, "current": {"warn": 20, "crit": 26}},
        "manufacturer": "Colchester", "model": "Tornado T4",
    },
    "Gearbox / Drive Unit": {
        "vibration": 4.1, "temperature": 57, "pressure": 6.0, "current": 26, "rpm": 750,
        "limits": {"vibration": {"warn": 6.4, "crit": 9.5}, "temperature": {"warn": 78, "crit": 92},
                   "pressure": {"warn": 7.5, "crit": 8.6}, "current": {"warn": 33, "crit": 40}},
        "manufacturer": "SEW-EURODRIVE", "model": "MC 90",
    },
    "Diesel Generator": {
        "vibration": 5.0, "temperature": 68, "pressure": 6.4, "current": 118, "rpm": 1500,
        "limits": {"vibration": {"warn": 7.5, "crit": 11.0}, "temperature": {"warn": 90, "crit": 104},
                   "pressure": {"warn": 8.0, "crit": 9.2}, "current": {"warn": 140, "crit": 160}},
        "manufacturer": "Caterpillar", "model": "C15 500kVA",
    },
}

# tag, name, category, factory, line, installed_years, criticality, mode, severity, status
MACHINE_SPECS: list[tuple] = [
    ("EEG-KLT-CNC-014", "CNC Vertical Machining Center 3", "CNC Machining Center", "KLT", "Machining Bay A", 7, 5, "bearing_wear", 0.75, "running"),
    ("EEG-KLT-CNC-015", "CNC Vertical Machining Center 4", "CNC Machining Center", "KLT", "Machining Bay A", 6, 4, "stable", 0.0, "running"),
    ("EEG-KLT-CNC-016", "CNC Turning Center 2", "CNC Machining Center", "KLT", "Machining Bay B", 9, 4, "stable", 0.0, "running"),
    ("EEG-KLT-LTH-021", "Precision Lathe 2", "Lathe", "KLT", "Machining Bay B", 11, 3, "bearing_wear", 0.3, "running"),
    ("EEG-KLT-PRS-006", "Hydraulic Press 250T", "Hydraulic Press", "KLT", "Press Shop", 12, 5, "bearing_wear", 0.85, "running"),
    ("EEG-KLT-PRS-007", "Hydraulic Press 160T", "Hydraulic Press", "KLT", "Press Shop", 10, 4, "stable", 0.0, "running"),
    ("EEG-KLT-CNV-032", "Press Line Conveyor", "Industrial Conveyor", "KLT", "Press Shop", 8, 3, "pressure_loss", 0.15, "running"),
    ("EEG-KLT-CMP-004", "Compressor Unit 2", "Air Compressor", "KLT", "Utility Room", 6, 4, "overheating", 0.5, "running"),
    ("EEG-AKK-CNC-101", "CNC Horizontal Machining Center", "CNC Machining Center", "AKK", "Fab Hall 1", 5, 5, "stable", 0.0, "running"),
    ("EEG-AKK-WLD-112", "Robotic Welding Cell 1", "Welding Cell", "AKK", "Fabrication Hall", 4, 3, "speed_instability", 0.35, "running"),
    ("EEG-AKK-WLD-113", "Robotic Welding Cell 2", "Welding Cell", "AKK", "Fabrication Hall", 4, 3, "stable", 0.0, "running"),
    ("EEG-AKK-PRS-118", "Hydraulic Press 400T", "Hydraulic Press", "AKK", "Heavy Press Line", 14, 5, "overheating", 0.9, "running"),
    ("EEG-AKK-GBX-125", "Main Drive Gearbox", "Gearbox / Drive Unit", "AKK", "Rolling Mill", 16, 5, "electrical", 0.42, "running"),
    ("EEG-AKK-CNV-131", "Scrap Conveyor 3", "Industrial Conveyor", "AKK", "Rolling Mill", 9, 2, "stable", 0.0, "idle"),
    ("EEG-AKK-PMP-140", "Cooling Water Pump 1", "Cooling / Process Pump", "AKK", "Utility Room", 7, 4, "pressure_loss", 0.2, "running"),
    ("EEG-AKK-PMP-141", "Cooling Water Pump 2", "Cooling / Process Pump", "AKK", "Utility Room", 7, 4, "stable", 0.0, "running"),
    ("EEG-BSH-CNC-201", "CNC Machining Center B1", "CNC Machining Center", "BSH", "Assembly Bay 1", 3, 4, "stable", 0.0, "running"),
    ("EEG-BSH-INJ-208", "Injection Molding Machine 1", "Injection Molding Machine", "BSH", "Plastics Cell", 5, 4, "bearing_wear", 0.35, "running"),
    ("EEG-BSH-INJ-209", "Injection Molding Machine 2", "Injection Molding Machine", "BSH", "Plastics Cell", 5, 4, "stable", 0.0, "running"),
    ("EEG-BSH-CMP-214", "Compressor Unit 4", "Air Compressor", "BSH", "Utility Room", 4, 4, "sudden", 0.95, "running"),
    ("EEG-BSH-CNV-220", "Assembly Conveyor Line 1", "Industrial Conveyor", "BSH", "Assembly Bay 1", 6, 2, "stable", 0.0, "running"),
    ("EEG-BSH-GEN-226", "Standby Generator 500kVA", "Diesel Generator", "BSH", "Utility Yard", 10, 4, "stable", 0.0, "idle"),
    ("EEG-BSH-LTH-231", "CNC Lathe B3", "Lathe", "BSH", "Assembly Bay 2", 6, 3, "overheating", 0.35, "running"),
    ("EEG-BSH-PMP-238", "Process Water Pump", "Cooling / Process Pump", "BSH", "Utility Room", 8, 3, "stable", 0.0, "maintenance"),
]

FACTORIES = [
    ("EEG Kaliti Manufacturing Plant", "KLT", "Addis Ababa", "large"),
    ("EEG Akaki Metal Works", "AKK", "Addis Ababa", "large"),
    ("EEG Bishoftu Assembly Plant", "BSH", "Bishoftu", "medium"),
]

PARTS_BY_CATEGORY = {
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


def _degrade(values: dict[str, float], mode: str, progress: float, severity: float,
             rng: random.Random, category: str) -> dict[str, float]:
    """Apply a plausible degradation trajectory. progress is 0..1 across the injected period."""
    if mode == "stable" or progress <= 0:
        return values
    ramp = severity * (progress ** 1.6)
    out = dict(values)
    if mode == "bearing_wear":
        out["vibration"] *= 1 + 2.2 * ramp
        out["temperature"] *= 1 + 0.30 * ramp
        out["current"] *= 1 + 0.18 * ramp
    elif mode == "overheating":
        out["temperature"] *= 1 + 0.45 * ramp
        out["vibration"] *= 1 + 0.65 * ramp
        out["current"] *= 1 + 0.15 * ramp
    elif mode == "pressure_loss":
        out["pressure"] *= 1 - 0.35 * ramp
        out["vibration"] *= 1 + 0.55 * ramp
        out["current"] *= 1 + 0.18 * ramp
    elif mode == "electrical":
        out["current"] *= 1 + 0.6 * ramp
        out["temperature"] *= 1 + 0.28 * ramp
        out["vibration"] *= 1 + 0.35 * ramp
    elif mode == "speed_instability":
        wobble = 1 + (0.06 + 0.22 * ramp) * math.sin(progress * 26 + rng.random())
        out["rpm"] *= wobble
        out["vibration"] *= 1 + 0.9 * ramp
        out["temperature"] *= 1 + 0.15 * ramp
    elif mode == "sudden":
        # healthy until the final 3% of the window, then a sharp failure precursor
        if progress > 0.94:
            out["vibration"] *= 1 + 2.4 * severity
            out["temperature"] *= 1 + 0.26 * severity
            out["current"] *= 1 + 0.20 * severity
    return out


def seed_if_empty(db: Session) -> bool:
    """Create the demo dataset once. Returns True when seeding ran."""
    existing = db.scalar(select(func.count(Machine.id)))
    if existing:
        return False
    rng = random.Random(20260101)
    now = utcnow().replace(minute=0, second=0, microsecond=0)
    interval = timedelta(hours=settings.demo_interval_hours)
    total_points = int(settings.demo_days * 24 / settings.demo_interval_hours)  # 480 at 3h/60d
    start = now - interval * (total_points - 1)

    factories: dict[str, Factory] = {}
    for name, code, city, size in FACTORIES:
        factory = Factory(name=name, code=code, city=city, size_class=size)
        db.add(factory)
        factories[code] = factory
    db.flush()

    password_hash = hash_password(DEMO_PASSWORD)
    users = [
        ("admin@eeg.et", "Almaz Bekele", "admin", None),
        ("manager@eeg.et", "Daniel Mekonnen", "manager", "KLT"),
        ("engineer@eeg.et", "Hana Tesfaye", "engineer", "KLT"),
        ("tech@eeg.et", "Yonas Girma", "technician", "KLT"),
        ("tech2@eeg.et", "Meseret Assefa", "technician", "AKK"),
        ("analyst@eeg.et", "Selam Alemu", "analyst", None),
    ]
    user_rows: list[User] = []
    for email, name, role, factory_code in users:
        user = User(email=email, full_name=name, role=role, password_hash=password_hash,
                    factory_id=factories[factory_code].id if factory_code else None)
        db.add(user)
        user_rows.append(user)
    db.flush()
    tech_klt = next(u for u in user_rows if u.email == "tech@eeg.et")
    tech_akk = next(u for u in user_rows if u.email == "tech2@eeg.et")
    engineer = next(u for u in user_rows if u.email == "engineer@eeg.et")
    manager = next(u for u in user_rows if u.email == "manager@eeg.et")

    machines: list[Machine] = []
    specs_by_tag: dict[str, tuple] = {}
    for (tag, name, category, factory_code, line, years, criticality, mode, severity, status) in MACHINE_SPECS:
        base = CATEGORY_BASE[category]
        installed = now - timedelta(days=int(years * 365.25) + rng.randint(0, 90))
        machine = Machine(
            tag=tag, name=name, category=category, factory_id=factories[factory_code].id, line=line,
            manufacturer=base["manufacturer"], model=base["model"],
            serial_number=f"SN-{tag.split('-')[-1]}-{rng.randint(1000, 9999)}",
            installed_at=installed, operating_hours=round(years * 5200 * rng.uniform(0.75, 1.1), 0),
            status=status, criticality=criticality, limits=base["limits"],
        )
        db.add(machine)
        machines.append(machine)
        specs_by_tag[tag] = (mode, severity)
    db.flush()

    readings: list[SensorReading] = []
    for machine in machines:
        base = CATEGORY_BASE[machine.category]
        mode, severity = specs_by_tag[machine.tag]
        # phase offset so machines do not move in lockstep
        phase = rng.uniform(0, 2 * math.pi)
        jitter = {k: rng.uniform(0.96, 1.04) for k in ("vibration", "temperature", "pressure", "current", "rpm")}
        degraded_from = 0.55 if mode != "sudden" else 0.0
        for i in range(total_points):
            recorded_at = start + interval * i
            hour = recorded_at.hour + recorded_at.minute / 60
            diurnal = math.sin((hour / 24) * 2 * math.pi + phase)
            load = 1 + 0.035 * diurnal
            progress = 0.0
            if mode != "stable":
                progress = max(0.0, (i / (total_points - 1) - degraded_from) / (1 - degraded_from))
            values = {
                "vibration": base["vibration"] * jitter["vibration"] * load,
                "temperature": base["temperature"] * jitter["temperature"] + 1.6 * diurnal,
                "pressure": base["pressure"] * jitter["pressure"] * (1 + 0.008 * diurnal),
                "current": base["current"] * jitter["current"] * load,
                "rpm": base["rpm"] * jitter["rpm"] * (1 + 0.004 * diurnal),
            }
            values = _degrade(values, mode, progress, severity, rng, machine.category)
            noise = {
                "vibration": values["vibration"] * 0.045,
                "temperature": 0.55,
                "pressure": max(values["pressure"] * 0.006, 0.015),
                "current": values["current"] * 0.02,
                "rpm": values["rpm"] * 0.007,
            }
            readings.append(SensorReading(
                machine_id=machine.id, recorded_at=recorded_at,
                vibration_mm_s=round(max(0.0, values["vibration"] + rng.gauss(0, noise["vibration"])), 3),
                temperature_c=round(values["temperature"] + rng.gauss(0, noise["temperature"]), 3),
                pressure_bar=round(max(0.0, values["pressure"] + rng.gauss(0, noise["pressure"])), 3),
                current_a=round(max(0.0, values["current"] + rng.gauss(0, noise["current"])), 3),
                rpm=round(max(0.0, values["rpm"] + rng.gauss(0, noise["rpm"])), 1),
                operating_hours=round(machine.operating_hours - (total_points - i) * settings.demo_interval_hours, 1),
                source="demo",
            ))
    db.add_all(readings)
    db.flush()

    # ---- maintenance history (completed), open work, and overdue items
    technicians = [tech_klt, tech_akk]
    task_seq = 0
    for machine in machines:
        parts = PARTS_BY_CATEGORY.get(machine.category, ["inspection kit"])
        history_count = 2 if machine.criticality >= 4 else 1
        for h in range(history_count):
            task_seq += 1
            completed = now - timedelta(days=20 + h * 38 + rng.randint(0, 12))
            scheduled = completed - timedelta(days=rng.randint(0, 4))
            cost = round(rng.uniform(4500, 26000), 2)
            task_type = "preventive" if h == 0 else "corrective"
            db.add(MaintenanceTask(
                machine_id=machine.id, title=(
                    f"Preventive service — {parts[0]}" if task_type == "preventive"
                    else f"Corrective repair — {parts[1] if len(parts) > 1 else parts[0]}"
                ),
                task_type=task_type, priority=rng.choice(["medium", "high"]), status="completed",
                assigned_to=rng.choice(technicians).id, scheduled_for=scheduled,
                started_at=scheduled + timedelta(hours=1), completed_at=completed,
                estimated_hours=round(rng.uniform(2, 6), 1),
                actual_hours=round(rng.uniform(2, 7), 1),
                estimated_cost=round(cost * 0.9, 2), actual_cost=cost, currency="ETB",
                parts_replaced=[{"name": parts[0], "qty": 1, "cost": round(cost * 0.6, 2)}],
                findings=("Replaced worn component; vibration and temperature returned to baseline after restart."
                          if task_type == "corrective" else "Service completed to schedule, no abnormal findings."),
                created_by=engineer.id,
                created_at=scheduled - timedelta(days=5),
            ))

    open_specs = [
        ("EEG-KLT-PRS-006", "Inspect press hydraulic seals and bearings", "predictive", "high", 0.85, "assigned", -3),
        ("EEG-KLT-CMP-004", "Cooling circuit inspection and filter replacement", "predictive", "high", 0.5, "in_progress", 1),
        ("EEG-AKK-PRS-118", "Overheating diagnosis — cooling tower and oil cooler", "corrective", "critical", 0.9, "assigned", 0),
        ("EEG-BSH-CMP-214", "Vibration spectrum analysis on compressor 4", "predictive", "critical", 0.95, "pending", 0),
        ("EEG-KLT-CNC-014", "Spindle bearing replacement (planned)", "predictive", "high", 0.75, "pending", 4),
        ("EEG-BSH-INJ-208", "Hydraulic system inspection", "preventive", "medium", 0.35, "assigned", 6),
        ("EEG-AKK-GBX-125", "Gearbox oil analysis and seal check", "predictive", "high", 0.42, "pending", 2),
        ("EEG-KLT-CNV-032", "Conveyor belt tension and idler check", "inspection", "medium", 0.15, "completed", -6),
        ("EEG-BSH-LTH-231", "Spindle lubrication service", "preventive", "medium", 0.35, "pending", -2),
        ("EEG-AKK-PMP-140", "Mechanical seal replacement", "corrective", "high", 0.2, "assigned", -1),
    ]
    for tag, title, task_type, priority, est_hours, status, day_offset in open_specs:
        machine = next(m for m in machines if m.tag == tag)
        scheduled = now + timedelta(days=day_offset)
        completed_flag = status == "completed"
        db.add(MaintenanceTask(
            machine_id=machine.id, title=title, task_type=task_type, priority=priority, status=status,
            assigned_to=rng.choice(technicians).id if status != "pending" else None,
            scheduled_for=scheduled,
            started_at=scheduled + timedelta(hours=1) if status in ("in_progress", "completed") else None,
            completed_at=now - timedelta(days=6) if completed_flag else None,
            estimated_hours=est_hours, actual_hours=est_hours + 0.5 if completed_flag else None,
            estimated_cost=round(est_hours * 3200, 2),
            actual_cost=round(est_hours * 3450, 2) if completed_flag else None,
            currency="ETB", parts_replaced=[], created_by=engineer.id if priority != "critical" else manager.id,
            created_at=scheduled - timedelta(days=rng.randint(2, 9)),
            notes="Created from a predictive recommendation." if task_type == "predictive" else "",
        ))
    db.commit()

    # ---- historical health snapshots so trends and risk history are real model output, not decoration.
    # 8 points across 21 days keeps first-boot seeding bounded while giving the dashboard a genuine trend.
    by_machine: dict[int, list[SensorReading]] = {}
    for reading in readings:
        by_machine.setdefault(reading.machine_id, []).append(reading)
    for machine in machines:
        series = by_machine.get(machine.id, [])
        for days_ago in (21, 15, 9, 4, 1):
            cutoff = now - timedelta(days=days_ago)
            window = [r for r in series if r.recorded_at <= cutoff][-settings.analytics_window:]
            if len(window) < 30:
                continue
            analysis = engine.analyze(machine, window, 0.0, settings.demo_interval_hours, now=cutoff)
            db.add(engine_snapshot(machine.id, analysis, cutoff))
    db.commit()

    # ---- current assessment: persists snapshots and raises alerts through the real rule engine
    for machine in machines:
        analyze_machine(db, machine, persist=True)
    db.commit()

    # ---- make the alert queue look like a real shift: some acknowledged / investigating / resolved
    alerts = db.scalars(select(Alert).order_by(Alert.detected_at.desc())).all()
    for index, alert in enumerate(alerts):
        if index % 5 == 0 and alert.severity != "critical":
            alert.status = "acknowledged"
            alert.acknowledged_by = tech_klt.id
            alert.acknowledged_at = now - timedelta(hours=2)
        elif index % 7 == 0:
            alert.status = "investigating"
            alert.acknowledged_by = engineer.id
            alert.acknowledged_at = now - timedelta(hours=4)
        elif index % 11 == 0:
            alert.status = "resolved"
            alert.acknowledged_by = engineer.id
            alert.acknowledged_at = now - timedelta(days=1)
            alert.resolved_by = engineer.id
            alert.resolved_at = now - timedelta(hours=6)
            alert.resolution_note = "Inspected on site; corrected during planned intervention."

    # ---- a little resolved-alert history for reporting
    for machine in rng.sample(machines, 8):
        for offset in (18, 41):
            db.add(Alert(
                machine_id=machine.id, rule_id="history_resolved", severity=rng.choice(["warning", "info"]),
                title="Resolved historical condition", status="resolved",
                description="Simulated historical alert retained for trend reporting.",
                possible_cause="Simulated condition during the demo history window.",
                recommended_action="Recorded for reporting; no action outstanding.",
                detected_at=now - timedelta(days=offset, hours=rng.randint(0, 20)),
                acknowledged_by=engineer.id, acknowledged_at=now - timedelta(days=offset, hours=2),
                resolved_by=engineer.id, resolved_at=now - timedelta(days=offset - 1),
                resolution_note="Closed after scheduled maintenance.",
            ))

    # ---- settings, device key
    set_setting(db, "data_mode", "demo")
    set_setting(db, "roi_assumptions", DEFAULT_ROI)
    set_setting(db, "alert_thresholds", {"warning": 55, "critical": 35, "vibration_z": 3.5})
    set_setting(db, "demo_autoplay", False)
    raw_key = generate_device_key()
    db.add(DeviceKey(name="Kaliti gateway (simulated commissioning key)",
                     key_hash=hash_device_key(raw_key), key_prefix=raw_key[:16],
                     factory_id=factories["KLT"].id))
    db.commit()
    print(f"[seed] demo fleet created: {len(machines)} machines, {len(readings)} readings")
    print(f"[seed] demo users: admin/manager/engineer/tech/tech2/analyst @eeg.et · password {DEMO_PASSWORD}")
    print(f"[seed] one device key exists (prefix {raw_key[:16]}…). Create a new key in Settings to view a full key.")
    return True


def engine_snapshot(machine_id: int, analysis, computed_at: datetime):
    from .models import HealthSnapshot

    return HealthSnapshot(
        machine_id=machine_id, computed_at=computed_at,
        health_score=analysis.health_score, risk_level=analysis.risk_level,
        anomaly_score=analysis.anomaly_score, confidence=analysis.confidence,
        readings_used=analysis.readings_used, model_version=analysis.model_version,
        factors=analysis.factors, recommendation=analysis.recommendation,
    )
