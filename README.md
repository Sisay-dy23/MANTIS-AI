# MANTIS AI — Industrial Predictive Maintenance Platform

**Predict failures. Prevent downtime. Power industry.**

Built for the KAMA Cohort 1 · Ethio Engineering Group challenge: *Predictive Maintenance for Industrial
Machinery*. This is a working full-stack prototype, not a static mock-up: every screen reads live API data, every
score is computed by a documented analytical model, and every workflow mutates persisted state.

> **Integrity statement.** The demo fleet (3 plants, 24 assets, 60 days of telemetry, cost and work-order history)
> is **simulated**. No validated model accuracy, measured saving, real EEG asset or physical sensor is claimed
> anywhere in the product. Live mode is genuinely implemented and accepts authenticated gateway telemetry; no
> gateway hardware or MQTT broker ships with this repository.

---

## 1. What is implemented

| Area | Capability |
|---|---|
| Authentication | Email + password, PBKDF2-SHA256 (240k iterations), HS256 JWT (12 h), 5 roles, immediate deactivation |
| Authorisation | Server-side role guard on every mutating endpoint, factory-scoped data |
| Fleet | 3 plants · 24 assets · 10 machine categories, registration form with per-machine sensor limits |
| Telemetry | 60 days per asset at 3-hour cadence (11 520 readings), 5 channels, append-only storage |
| Analytics | Robust baselines, limit breach, trend, Isolation Forest anomaly, health score, risk class, factor explanation, evidence confidence, recommendations |
| Alerts | Rule engine + dedupe, severity, probable cause, recommended action, acknowledge → investigate → resolve → close, auto-resolution, work-order escalation |
| Maintenance | Create/assign/schedule work orders, derived overdue status, parts replaced, findings, actual hours/cost, permanent service history |
| Dashboard | KPI tiles, fleet health trend, risk distribution, prioritised ranking, plant performance, alert feed, activity timeline, cost by category, labelled projections |
| Reports | Period aggregates, cost trend, alert profile, CSV exports (machines, work orders, alerts, telemetry), print/PDF view |
| ROI | Editable calculator with explicit inputs, payback and net value, always labelled as projection |
| Assistant | Deterministic, data-grounded Q&A; observations and recommendations separated; no free-form generation |
| Admin | Users & roles, device keys (hash-only), data-mode switch, ROI assumptions, audit log, simulation control |
| Ingest | `POST /api/ingest/readings`, per-factory device key, duplicate suppression, per-row rejection |

## 2. Stack

- **Frontend** React 19 · TypeScript · Vite · Tailwind CSS · Recharts · Lucide · React Router
- **Backend** Python 3.13 · FastAPI · SQLAlchemy 2 · Pydantic v2
- **Analytics** NumPy · scikit-learn (Isolation Forest)
- **Database** SQLite by default (single plant / demo) · PostgreSQL-ready via `DATABASE_URL`
- **Deployment** Docker Compose (API + nginx-served SPA + PostgreSQL 16)

---

## 3. Run it locally

Requirements: Python 3.11+, Node 20+.

### Fastest path — one command, one port

Build the SPA once, then the API serves both the interface and the endpoints from a single origin. No second
process, no proxy, no dev server to go stale:

```bash
cd web && npm install && npm run build && cd ..
python serve.py            # http://127.0.0.1:8000
```

`python serve.py --build` rebuilds before serving, `--port 9000` changes the port, and `--host 0.0.0.0` exposes it
to other machines on the plant LAN. If `web/dist` is missing the script builds it automatically. This is the
recommended mode for a demo or a competition run.

### Development path — two terminals with hot reload

### Terminal 1 — API

```bash
cd server
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

First start creates `server/mantis.db` and seeds the demo fleet. **Expect ~20–40 s on first boot** (it runs the
model 120+ times to build genuine health history). Later starts take about a second. API docs:
<http://127.0.0.1:8000/docs>.

### Terminal 2 — Web app

```bash
cd web
npm install
npm run dev
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` to port 8000, so no CORS setup is needed in development.

> If you ever get a blank white page on the dev server, use the single-command mode above: it serves the prebuilt
> bundle and removes the dev server, its websocket and its module cache from the equation.

### Demo accounts (password for all: `Mantis#2026`)

| Email | Role | Scope |
|---|---|---|
| `admin@eeg.et` | System administrator | all plants, users, settings, keys |
| `manager@eeg.et` | Factory manager | Kaliti plant |
| `engineer@eeg.et` | Maintenance engineer | Kaliti plant |
| `tech@eeg.et` | Technician | Kaliti plant |
| `tech2@eeg.et` | Technician | Akaki plant |
| `analyst@eeg.et` | Data analyst | all plants, read-only |

`/login?demo=1` pre-fills the manager account. Try the analyst account to confirm that write routes return `403`,
not merely hidden buttons.

### Configuration

Copy [`server/.env.example`](server/.env.example) to `server/.env` and set `SECRET_KEY` before sharing the app.
All settings are environment variables (`DATABASE_URL`, `CORS_ORIGINS`, `TOKEN_TTL_HOURS`, `ANALYTICS_WINDOW`,
`DEMO_INTERVAL_HOURS`, `SEED_ON_START`).

```dotenv
DATABASE_URL=postgresql+psycopg://mantis:mantis@localhost:5432/mantis
SECRET_KEY=<long random string>
CORS_ORIGINS=http://localhost:5173
```

---

## 4. Docker

```bash
cd mantis-ai
cp server/.env.example server/.env    # set SECRET_KEY
docker compose up --build
```

Web on <http://localhost:8080>, API on <http://localhost:8000>. The compose file uses PostgreSQL 16 and a named
volume for data; the API container seeds the demo fleet on first start.

---

## 5. Data modes and live ingest

The active mode is server state (`system_setting.data_mode`), displayed in the sidebar, page headers and footer.
Only an administrator can change it in **Settings → Data mode & model**.

- **DEMO** — the simulator generates the next interval for every asset and re-runs the model, or you can advance
  data manually from the top bar (engineer/admin). All values are labelled simulated.
- **LIVE** — readings arrive only through the authenticated ingest API. Demo rows already stored keep
  `source="demo"`.

Create a key in **Settings → Ingest keys** (shown once, stored as SHA-256). Then:

```bash
curl -X POST http://127.0.0.1:8000/api/ingest/readings \
  -H "Content-Type: application/json" \
  -H "X-Device-Key: mts_live_…" \
  -d '{"readings":[{
        "machine_tag":"EEG-KLT-CNC-014",
        "recorded_at":"2026-12-14T08:00:00",
        "vibration_mm_s":3.4,"temperature_c":47.2,"pressure_bar":5.6,
        "current_a":18.4,"rpm":5980
      }]}'
```

A key is scoped to one factory: submitting another plant's tag is rejected per row. Duplicate
`(machine, recorded_at)` rows are skipped, so gateway retries are safe.

---

## 6. How the model works (short version)

Per asset, over the last 180 samples:

1. Reference baseline = median/MAD of the **earliest 40%** of the window (a fault cannot inflate its own baseline).
2. Robust z-score of the latest value per channel + normalised warning/critical limit breach.
3. Least-squares trend over the last 24 samples, normalised by robust spread.
4. Isolation Forest (40 estimators, max 64 samples/tree, seed 42) over rolling window features including
   heat-per-speed and load-per-pressure ratios; centred empirical percentile ⇒ 0 for normal operation.
5. Severity index = 0.55·weighted deviation + 0.30·worst channel + 0.10·trend + 0.05·anomaly;
   `health = 100·e^(−1.15·index) − maintenance penalty (≤6)`.
6. Risk bands: Low ≥ 75, Medium 55–75, High 35–55, Critical < 35; a critical limit breach forces Critical.
7. Evidence confidence from sample volume, recency and statistical/model agreement — **not** P(failure).
8. Ranked factors with physical narratives and rule-based interventions.

The full model card is in the product at **Predictive Analytics → Model card**, and the method plus limitations
are on the **About the Technology** page. Upgrade path: once ≥30 labelled failure events per category exist, train a
supervised survival model behind the same API contract and report measured precision/recall on a time split.

---

## 7. Project structure

```
mantis-ai/
├── docs/
│   ├── PRODUCT_SPEC.md          product definition, model, positioning
│   ├── ARCHITECTURE.md          topology, request flow, security, limits
│   ├── DATA_MODEL.md            entity/relationship design and integrity rules
│   └── MVP_AND_ASSUMPTIONS.md   scope, user journeys, validation assumptions, risks
├── server/
│   ├── app/
│   │   ├── main.py              FastAPI app, CORS, handlers, startup seed
│   │   ├── config.py            environment settings
│   │   ├── db.py  models.py     engine/session, ORM entities
│   │   ├── schemas.py           validated request contracts
│   │   ├── security.py  deps.py password hashing, JWT, role guards
│   │   ├── services.py          analysis orchestration, alerts, dashboard, simulation, ROI, CSV
│   │   ├── ml/engine.py         features, Isolation Forest, health, explainability, alert rules
│   │   ├── seed.py              deterministic simulated fleet
│   │   └── routers/             auth, machines, analytics, alerts, maintenance, dashboard,
│   │                            reports, assistant, admin, ingest
│   ├── requirements.txt  .env.example  Dockerfile
├── web/
│   ├── src/pages/               landing, login, command centre, machines, machine profile,
│   │                            predictive analytics, alerts, maintenance, reports,
│   │                            assistant, settings, about
│   ├── src/components/          layout, UI primitives, charts
│   ├── src/context/             auth, theme, app state
│   ├── src/lib/                 typed API client, formatters, types
│   └── Dockerfile  nginx.conf
└── docker-compose.yml
```

## 8. Verification performed

- `npm run build` (TypeScript project build + Vite production bundle) passes.
- API exercised end to end: login/`me`, dashboard, fleet list, machine profile, sensor series, fleet analytics,
  model card, alert acknowledge → resolve → work-order, work-order create → start → complete, report summary,
  CSV export, ROI calculation, all seven assistant intents, system status, device-key creation, ingest accept,
  invalid key rejection, cross-factory ingestion rejection, analyst write rejection, unauthenticated rejection.
- Browser walkthrough of landing, login, command centre, machine list, machine profile (sensor charts),
  predictive analytics, alert centre, maintenance board, reports + ROI, assistant, settings (admin tabs), about.
  Light/dark themes and the simulation control were exercised.
- Worker-style determinism: model output is reproducible for a fixed reading window (`random_state=42`).

What was **not** verified: real sensor data, accuracy against labelled failures, load testing at thousands of
assets, and production hardening (TLS termination, secrets manager, backup/restore drill).

## 9. Known limits

- Unsupervised baseline only — no accuracy claim is possible without labelled failure history.
- Single-process analytics: fine at 10²–10³ assets; beyond that, precompute features in a job queue.
- No push transport (MQTT/SSE/WebSocket); the UI polls and the simulator is pull-based.
- SQLite is the default; multi-user production should use PostgreSQL (compose file provided).
- English-only interface; Amharic localisation is not implemented.

## 10. Assumptions to confirm with EEG

Ten validation items are listed in
[`docs/MVP_AND_ASSUMPTIONS.md`](docs/MVP_AND_ASSUMPTIONS.md#3-assumptions-requiring-validation-with-eeg) and in the
in-product **About** page: asset register, sensor availability, OEM/ISO thresholds, sampling frequency, failure
history, cost basis, connectivity, maintenance organisation, safety/compliance ownership, language. None of these
is asserted as fact anywhere in the product.

---

*Prototype for evaluation. Not a commercial deployment.*
