# MANTIS AI — Database Entity Relationship Design

SQLite for local/demo, PostgreSQL 16 for multi-plant. Schema is portable: no SQLite-only types, JSON stored as
portable JSON columns, all timestamps UTC.

```
 FACTORY 1 ──────< USER
    │ 1                 │
    │                   │ (assigned_to / created_by / resolved_by)
    │ n                 │
 MACHINE 1 ──────< SENSOR_READING
    │ 1 ──────< HEALTH_SNAPSHOT
    │ 1 ──────< ALERT
    │ 1 ──────< MAINTENANCE_TASK
    │
 FACTORY 1 ──────< DEVICE_KEY   (ingest credential scope)
 USER 1 ──────< AUDIT_LOG
 SYSTEM_SETTING (key/value: data mode, thresholds, ROI assumptions)
```

## Entities

### factory
`id PK · name · code UNIQUE · city · country · size_class · created_at`
Tenant boundary for multi-plant deployment.

### user
`id PK · email UNIQUE · password_hash · full_name · role ENUM(admin,manager,engineer,technician,analyst) ·
factory_id FK NULL (NULL = all plants) · is_active · last_login_at · created_at`

### machine
`id PK · tag UNIQUE (e.g. EEG-KLT-CNC-014) · name · category · factory_id FK · line · manufacturer · model ·
serial_number · installed_at · operating_hours · status ENUM(running,idle,maintenance,fault,offline) ·
criticality 1–5 · limits JSON {vibration:{warn,crit}, temperature:{...}, pressure, current, rpm} · created_at`

`limits` per machine is the key design choice that makes thresholds configurable rather than global — validation
with EEG determines real values. `criticality` weights response urgency, never the sensor maths.

### sensor_reading
`id PK · machine_id FK · recorded_at · vibration_mm_s · temperature_c · pressure_bar · current_a · rpm ·
operating_hours · source ENUM(demo,live) · ingested_at`
Index `(machine_id, recorded_at)`. Append-only. One row per sampling interval (default 3 h in demo, 1–5 min in
a real deployment), no destructive updates.

### health_snapshot
`id PK · machine_id FK · computed_at · health_score 0–100 · risk_level ENUM(low,medium,high,critical) ·
anomaly_score 0–1 · confidence 0–1 · readings_used · model_version · factors JSON · recommendation JSON`
Time series of assessments: this is what makes "health declining" observable rather than inferred from the
latest reading alone.

### alert
`id PK · machine_id FK · severity ENUM(info,warning,critical) · rule_id · title · description · possible_cause ·
recommended_action · status ENUM(open,acknowledged,investigating,resolved,closed) · detected_at ·
acknowledged_by FK NULL · acknowledged_at · resolved_by FK NULL · resolved_at · resolution_note · snapshot_id FK`
Dedupe rule: at most one non-terminal alert per `(machine_id, rule_id)`.

### maintenance_task
`id PK · machine_id FK · alert_id FK NULL · title · task_type ENUM(preventive,corrective,inspection,predictive) ·
priority ENUM(low,medium,high,critical) · status ENUM(pending,assigned,in_progress,completed,overdue) ·
assigned_to FK NULL · scheduled_for · started_at · completed_at · estimated_hours · actual_hours ·
estimated_cost · actual_cost · currency · parts_replaced JSON · findings · notes · created_by FK · created_at`
`overdue` is derived from `scheduled_for < now AND status ≠ completed` on read, so the status can never drift
from reality.

### device_key
`id PK · name · key_hash · factory_id FK · is_active · last_seen_at · created_at`
Only the SHA-256 hash is stored; the raw key is shown once at creation.

### audit_log
`id PK · user_id FK NULL · action · entity_type · entity_id · detail JSON · created_at`

### system_setting
`id PK · key UNIQUE · value JSON · updated_at` — `data_mode` (demo/live), `roi_assumptions`, `model_config`,
`alert_thresholds`.

## Integrity choices

- Foreign keys enforced (`PRAGMA foreign_keys=ON`), `ON DELETE RESTRICT` for machines with history.
- Unique machine `tag`, unique user `email`, unique `(machine_id, rule_id)` partial index for open alerts.
- Check constraints: health 0–100, confidence 0–1, severity/status enums at DB level.
- Readings are never overwritten; corrections are new rows with a later `recorded_at`.
