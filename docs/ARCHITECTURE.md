# MANTIS AI — System Architecture

## 1. Topology

```
 Industrial assets                Edge / Gateway                MANTIS AI core                         Clients
 ────────────────                 ─────────────                 ──────────────                         ───────
 accelerometer ─┐                                            ┌─────────────────────────────┐
 thermocouple  ─┼─► PLC / DAQ ─► gateway (RPi class) ─HTTPS─► │ FastAPI (REST, JWT, RBAC)   │ ◄── React SPA
 current clamp ─┘   (Modbus,      local store-and-forward      │  ├ ingest  (device keys)    │     (dashboard,
 pressure tx      OPC-UA future)  batch JSON every 1–5 min     │  ├ workflows (alerts, WO)   │      machines,
                                                              │  ├ analytics facade         │      alerts, WO,
                                                              │  └ assistant / reports      │      reports, AI)
                                                              │        │                    │
                                                              │  Analytics engine (Python)  │
                                                              │   features → z-score + IF   │
                                                              │   → health → risk → advice  │
                                                              │        │                    │
                                                              │  SQLAlchemy ORM             │
                                                              └────────┼────────────────────┘
                                                                       ▼
                                                        SQLite (dev / single plant)
                                                        PostgreSQL (multi-plant, via DATABASE_URL)
```

MQTT is a future transport, not a claim: a broker would publish to the same `POST /api/ingest/readings`
contract through a small bridge, so no application code changes.

## 2. Backend layout

```
server/app/
  main.py        FastAPI app, CORS, error handlers, router registration, startup seed
  config.py      Pydantic settings from environment (.env)
  db.py          Engine/session, Base, SQLite pragmas (WAL, FK on)
  models.py      ORM: factories, users, machines, readings, health snapshots, alerts, work orders, audit, keys, settings
  schemas.py     Pydantic request/response contracts
  security.py    PBKDF2-SHA256 password hashing, JWT issue/verify, device-key hashing
  deps.py        Session, current_user, role guards
  ml/engine.py   Feature extraction, Isolation Forest, health/risk/factors/recommendations, alert rules
  services.py    Analytics orchestration, snapshot persistence, alert dedupe, audit helper, demo generator
  routers/       auth, machines, ingest, analytics, alerts, maintenance, dashboard, reports, assistant, admin, demo
  seed.py        Deterministic 3-factory / 24-machine / 60-day simulated dataset
```

Rationale: routers stay thin; all prediction logic lives in one auditable module; workflow side-effects
(alert creation, audit entries, snapshot writes) live in `services.py` so API and simulation share them.

## 3. Request flow — analysis

1. `POST /api/analytics/run` (engineer/admin) or automatic after ingest/simulation.
2. `services.analyze_machine(machine)`: pull last 180 readings → `engine.analyze()` → `MachineAnalysis`.
3. Persist `HealthSnapshot` (score, risk, anomaly, confidence, factors JSON).
4. Evaluate alert rules; dedupe against open alerts with the same `rule_id`; create new ones.
5. Return fleet summary. UI re-reads dashboard/machines/alerts.

Analysis is stateless and deterministic for a given reading set and `random_state=42`, which makes every demo
reproducible and every number auditable.

## 4. Frontend layout

```
web/src/
  pages/         Landing, Login, Dashboard, Machines, MachineDetail, Analytics, Alerts,
                 Maintenance, Reports, Assistant, Settings, About
  components/    Layout (sidebar/topbar), ui primitives, charts
  lib/           api client (typed fetch), formatters, types
  context/       Auth (token + user), Theme (dark/light persisted)
```

Routing is client-side (React Router). Protected routes check token + cache `/auth/me`; role gates hide
unauthorised mutations rather than failing at the API alone. Every screen renders from API data — no
hard-coded numbers.

## 5. Security and reliability

- PBKDF2-HMAC-SHA256, 240 000 iterations, per-user salt; constant-time comparison. No plaintext or reversible form.
- HS256 JWT, 12-hour expiry, `sub` + `role` claims; server re-validates the user row (deactivation is immediate).
- Role guard dependency on every mutating endpoint; device ingest uses a separate hashed API-key scope.
- Pydantic validation on all bodies; SQLAlchemy parameterised queries; DB constraints (FK, unique tags, enums).
- CORS allow-list from environment. Error handlers return structured JSON without stack traces.
- Audit log on login, ingest-key use, analytics runs, alert transitions, work-order transitions, settings changes.
- Demo/simulation endpoints are admin/engineer-gated and labelled; mode is server-state, not a UI toggle.

## 6. Environment

`DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, `TOKEN_TTL_HOURS`, `DEMO_MODE`, `ANALYTICS_WINDOW`, `SEED_ON_START`.
Defaults are safe for local demo; production requires an explicit `SECRET_KEY` and PostgreSQL URL.

## 7. Deployment

- `docker-compose.yml` — API (uvicorn) + web (nginx static) + Postgres 16. Healthcheck on `/api/health`.
- Single-factory appliance: API + web + SQLite volume.
- Multi-plant: one API, Postgres, factory-scoped rows; RBAC already filters by `factory_id` for scoped users.

## 8. Known limits

- In-process Isolation Forest training per request window (40 estimators on capped subsamples), with a 90-second
  in-memory cache keyed on the asset's latest reading; adequate at 10²–10³ assets, needs a job queue and a
  precomputed feature store beyond that.
- No websocket push; UI polls the API on an interval. MQTT/SSE is the documented next step.
- No labelled failure data ⇒ no supervised accuracy metric exists; confidence is evidence confidence.
