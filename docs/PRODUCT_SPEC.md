# MANTIS AI — Product Specification

**Predict Failures. Prevent Downtime. Power Industry.**

KAMA Cohort 1 · Ethio Engineering Group (EEG) Challenge: *Predictive Maintenance for Industrial Machinery*
Version 1.0 · Status: MVP implemented (demo-mode data, baseline analytics model)

---

## 1. Problem

EEG-class manufacturing operations run continuous machinery — CNC centers, presses, compressors, pumps,
gearboxes, conveyors, welding cells. Failures are usually discovered when a machine stops, not when it starts
degrading. The cost is not only the repair: it is unplanned downtime, expedited spare-part imports, collateral
damage to adjacent components, missed delivery commitments, and safety exposure for operators.

Three structural gaps cause this:

1. **Observation is periodic and human.** Operators notice noise, heat or vibration late, subjectively, and
   without a recorded trend.
2. **Maintenance history is fragmented.** Paper logbooks and spreadsheets do not connect a symptom to a failure.
3. **No early-warning layer.** There is no system that converts raw signals into a ranked, actionable worklist.

## 2. Product

MANTIS AI is a multi-factory industrial condition-monitoring and predictive-maintenance platform. It ingests
machine telemetry, computes a transparent health score per asset, classifies risk, explains *why*, and drives a
maintenance workflow from alert to work order to service history. A deterministic, data-grounded assistant lets
non-specialists interrogate the fleet in natural language.

### What is genuinely implemented

| Capability | Status |
|---|---|
| Multi-tenant data model (factories → machines → readings) | Implemented |
| JWT auth, 5 roles, RBAC on every mutating route, audit log | Implemented |
| Telemetry ingest API with per-device keys (LIVE mode) | Implemented, tested with HTTP |
| Demo telemetry generator + "advance simulation" control | Implemented |
| Feature extraction, robust z-scores, Isolation Forest anomaly score, rules | Implemented (baseline model v1.0) |
| Health score, risk class, contributing factors, confidence | Implemented, deterministic & reproducible |
| Alert lifecycle: open → acknowledged → investigating → resolved → closed | Implemented |
| Maintenance workflow: pending → assigned → in progress → completed/overdue | Implemented |
| Executive dashboard, machine profiles, reports, CSV export | Implemented |
| ROI projection calculator with explicit assumptions | Implemented (projection, not measurement) |
| AI maintenance assistant grounded in platform queries | Implemented (rule-routed, no generative hallucination surface) |

### What is deliberately NOT claimed

- No validated model accuracy, no F1/precision numbers on real EEG machinery: there is **no labelled failure
  dataset** yet. The anomaly layer is an unsupervised baseline; its output is *evidence of deviation*, not a
  probability of failure.
- No MQTT broker, OPC-UA client, or gateway hardware is deployed. The ingest contract is designed for them.
- No financial savings are measured. Every monetary figure is either a recorded cost or a labelled projection.
- No specific EEG machine, sensor set, or plant topology is asserted. The seed fleet is **simulated**.

## 3. Users and permissions

| Role | Primary job | Permissions |
|---|---|---|
| System administrator | Platform governance | Full access, users, factories, machines, settings, mode switch |
| Factory manager | Fleet health, cost | Read all + reports + approve/assign maintenance + acknowledge alerts. No user administration |
| Maintenance engineer | Diagnose, plan | Read all, run analytics, create/assign/close work orders, resolve alerts, run simulation |
| Technician | Execute work | Read fleet, acknowledge alerts, update work orders assigned to them |
| Data analyst | Study trends | Read-only + reports + assistant; no workflow mutations |

## 4. The baseline analytical model (v1.0)

Deliberately simple, auditable, and swappable. Per machine, over a trailing window (default 180 readings ≈ 22 days):

1. **Robust baselines** — median and MAD per sensor (vibration mm/s, temperature °C, pressure bar, current A,
   rotational speed rpm), computed over the earliest 40% of the analysis window. A developing fault therefore
   cannot inflate its own reference period, which is the classic failure mode of a plain rolling median.
2. **Deviation** — robust z-score of the latest value, plus a normalised (capped) breach against the machine's
   configured warning/critical limits.
3. **Trend** — least-squares slope over the last 24 readings, normalised against the sensor's robust spread.
4. **Anomaly score** — Isolation Forest (40 estimators, max 64 samples per tree, seed 42) trained on per-machine
   rolling feature vectors (mean, std, max, delta, plus heat-per-speed and load-per-pressure ratios). The score is
   the centred empirical percentile of the latest decision value, so only the tail of normal operation scores > 0.
5. **Composite health** — a severity index blends weighted deviation (0.55), worst single channel (0.30), trend
   (0.10) and anomaly (0.05); `health = 100·e^(−1.15·index)`, then a bounded overdue-maintenance penalty (≤ 6 pts).
   Every factor's contribution is returned, so every number on screen is traceable.
6. **Risk class** — health thresholds 75/55/35 map to Low/Medium/High/Critical; any critical sensor breach
   promotes the asset to Critical.
7. **Evidence confidence** — a function of data volume, freshness, and agreement between the statistical and
   Isolation Forest views. It expresses *how much to trust this assessment*, not *failure probability*.
8. **Recommendations** — rule-mapped actions by dominant factor and machine category, each with urgency,
   rationale, and an estimated intervention window.

Upgrade path: the same feature store feeds a supervised gradient-boosted survival model once ≥ 30 labelled
failure events per category exist; the API contract (`model_version`, `factors`, `confidence`) does not change.

## 5. Competitive positioning for Ethiopian manufacturing

- **Offline-tolerant, low-bandwidth by design.** The ingest API accepts batched compact JSON over a single POST;
  the UI is a static SPA bundle (< 500 KB gz) and degrades gracefully; there is no video/streaming dependency.
- **Start with 3 sensors, not 300.** Onboard one critical asset with vibration + temperature + current on a
  $150–400 clamp/accelerometer kit and a Raspberry-Pi-class gateway; expand by criticality ranking.
- **Modular deployment.** Single-tenant Docker compose for one factory, PostgreSQL for multi-plant.
- **Local ownership.** SQLite/PostgreSQL schema, documented model, no proprietary black box, no per-seat foreign
  licence. Maintenance techs can run it.
- **Honest analytics.** Baseline-then-calibrate: the platform tells you its confidence and its model version.

## 6. Revenue model (hypotheses, not commitments)

Per-machine SaaS subscription (base tier + per-asset monitoring), single-plant appliance licence, integration &
commissioning services, analytics advisory retainer. No EEG budget, procurement rule, or price has been assumed —
the ROI calculator takes those as user inputs.
