# MANTIS AI — MVP Scope, User Journeys, Assumptions

## 1. MVP scope (built)

**In scope**
- Landing page that states the problem, the mechanism, and the honest limits.
- Authentication with 5 seeded roles; role-aware UI and API.
- Executive dashboard: fleet KPIs, health distribution, risk ranking, alert feed, work-order load, cost/downtime
  indicators derived from data + clearly-labelled projections.
- Machine registry with filters, detail profile, sensor time-series, health/risk history, maintenance history.
- Analytics engine run + per-machine explanation (factors, anomalies, recommendations, confidence).
- Alert centre with full lifecycle and dedupe.
- Maintenance work orders with assignment, scheduling, parts, cost, findings, overdue detection.
- Reports with date range, aggregates, CSV export, and a print-friendly view.
- ROI projection calculator with user-supplied assumptions.
- AI assistant grounded in deterministic platform queries.
- Demo/live mode switch with ingest API and device keys, audit trail.
- Docker compose for API + web + Postgres.

**Out of scope for the MVP (documented, not faked)**
- MQTT broker, OPC-UA/Modbus drivers, gateway firmware, real sensor commissioning.
- Supervised failure prediction (needs labelled history), RUL in days (needs failure trajectories).
- Email/SMS notifications, mobile app, multi-language UI, SSO.
- Billing integration.

## 2. User journeys

**J1 — Manager, Monday morning (3 clicks)**
Login → Executive dashboard shows 4 assets at critical risk and downtime avoided this quarter (labelled
projection) → opens "Critical" filter → machine profile shows rising vibration + temperature, dominant factor
bearing wear → creates preventive work order from the recommendation → work order appears in maintenance board.

**J2 — Engineer, triage an alert**
Alerts centre → severity-sorted queue → open "Abnormal vibration, MH-PRS-006" → check sensor chart around
detection time → acknowledge → investigate → generate work order with parts + cost estimate → resolve alert with
note; audit log records every transition.

**J3 — Technician, execute work**
Maintenance board → "Assigned to me" → start task (assigned → in progress) → record findings, replaced bearing,
actual hours and cost → complete → task joins the machine's service history, next-due date rolls forward.

**J4 — Analyst, report and explain**
Reports → date range last 30 days → failures by category, cost trend, availability → export CSV → AI assistant:
"Which machines have overdue maintenance?" → answer cites the same records, separates observations from
recommendations.

**J5 — Admin, connect a live sensor**
Settings → create device key for factory → copy once → `POST /api/ingest/readings` with the key → switch mode to
LIVE → telemetry lands flagged `live`, analysis runs, alerts appear. Demo data stays visibly separate.

**J6 — Evaluator, 90-second story**
Landing page (problem → mechanism → limits) → demo login as manager → dashboard → machine with critical risk →
run analytics → explain factor → alert → work order → assistant summary.

## 3. Assumptions requiring validation with EEG

Not asserted anywhere in the product; listed so the demo cannot mislead evaluators.

1. **Asset list & criticality.** We assume a mixed fleet (CNC, press, compressor, pump, conveyor, welding, lathe,
   gearbox, generator). EEG must supply the real asset register, criticality ranking, and duty cycles.
2. **Sensor availability.** We assume vibration (mm/s RMS), temperature (°C), pressure (bar), motor current (A),
   and rotational speed (rpm) are measurable or can be retrofitted. Existing PLC data may partially cover this.
3. **Threshold limits.** Warning/critical values per machine category are engineering placeholders. Real values
   must come from OEM manuals, ISO 10816 vibration zones, and observed plant behaviour.
4. **Sampling frequency & bandwidth.** Demo uses 3-hour samples. Real deployments need 1–60 s for vibration
   spectra; that changes storage and gateway requirements.
5. **Failure history.** We assume no reliable labelled failure dataset exists. If EEG has maintenance logs with
   failure dates and causes, a supervised model becomes viable and accuracy can be measured.
6. **Cost basis.** Labour rate, spare-part lead times, downtime cost per hour, and currency (ETB) are user inputs.
   Defaults are illustrative, never EEG's numbers.
7. **Network & power.** We assume intermittent connectivity is tolerable (store-and-forward gateway) and that
   edge devices may need UPS/battery.
8. **Maintenance roles.** We assume technicians are assigned per plant and work orders are executed in-house;
   outsourced service contracts would need a vendor entity.
9. **Regulatory & safety.** Electrical safety, hot-work permits, and data-retention policy are unresolved and
   assumed to be owned by EEG.
10. **Language.** UI is English; Amharic localisation is plausible but unvalidated.

## 4. Technical risks

| Risk | Mitigation in MVP |
|---|---|
| Baseline model too noisy on real data | Per-machine calibration, robust statistics, confidence shown, model versioning |
| False alerts fatigue teams | Dedupe, severity levels, confidence, acknowledgement workflow, threshold config per machine |
| Sensor retrofit cost | 3-sensor minimum path, criticality-ranked rollout, documented in architecture |
| Connectivity gaps | Batched ingest, store-and-forward gateway pattern, small SPA payload |
| Model drift / rotating equipment replacement | Snapshots time-stamped with model version; recalibration window is configurable |
| Data quality (gaps, spikes) | readings_used and confidence drop when history is thin; UI flags low-data assets |
