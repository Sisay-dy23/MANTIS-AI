import {
  AlertTriangle, ArrowRight, BookOpen, Boxes, CheckCircle2, CircleDashed, Cpu, Database,
  Factory, GitBranch, Globe2, HardDrive, Layers, Lock, Server, ShieldCheck, Target, Wrench,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, Callout, Card, PageHeader } from '../components/ui'
import { useApp } from '../context/AppContext'

const PIPELINE = [
  { title: 'Telemetry source', body: 'Sensor or PLC tag', icon: Factory, tone: 'border-line' },
  { title: 'Gateway', body: 'Batch + retry over HTTPS', icon: Server, tone: 'border-line' },
  { title: 'Ingest API', body: 'Device key · factory scope', icon: Lock, tone: 'border-cyan/30' },
  { title: 'Analytics engine', body: 'Baseline + Isolation Forest', icon: Cpu, tone: 'border-brand/30' },
  { title: 'Health & risk', body: 'Score, factors, confidence', icon: Target, tone: 'border-warn/30' },
  { title: 'Workflow', body: 'Alert → work order → history', icon: Wrench, tone: 'border-ok/30' },
]

const IMPLEMENTED = [
  'Multi-factory data model with 24 simulated assets and 60 days of telemetry',
  'JWT authentication, five roles, server-side authorisation on every mutation',
  'Device-key ingest API with factory scoping and duplicate suppression',
  'Robust baselines, limit breach, trend and Isolation Forest anomaly scoring',
  'Explainable health score with ranked contributing factors and evidence confidence',
  'Alert lifecycle with dedupe and automatic resolution when the condition clears',
  'Work-order workflow with assignment, overdue derivation, parts, cost and findings',
  'Executive dashboard, machine profiles, reports, CSV export, ROI projection',
  'Grounded assistant over stored records with no generative hallucination surface',
  'Audit log, password change, data-mode governance, Docker compose deployment',
]

const NOT_IMPLEMENTED = [
  'Validated predictive accuracy — requires labelled failure history',
  'Remaining-useful-life in days — requires run-to-failure trajectories',
  'MQTT broker, OPC-UA/Modbus drivers, gateway firmware or physical sensors',
  'Email/SMS/push notification delivery and mobile application',
  'SSO, multi-language interface and billing integration',
]

const ASSUMPTIONS = [
  ['Asset register & criticality', 'Fleet composition, machine categories and criticality ranking are illustrative. EEG must confirm the real register.'],
  ['Sensor availability', 'Vibration, temperature, pressure, motor current and speed are assumed measurable or retrofittable.'],
  ['Threshold limits', 'Warning/critical values are engineering placeholders, not OEM or ISO 10816 validated set-points.'],
  ['Sampling frequency', 'Demo uses 3-hour samples; real vibration diagnosis typically needs 1–60 s sampling.'],
  ['Failure history', 'No labelled failure dataset is assumed. If EEG has maintenance logs with failure dates and causes, supervised modelling becomes viable.'],
  ['Cost basis', 'Downtime cost, labour rate, repair hours and currency are user inputs. No EEG budget is assumed.'],
  ['Connectivity & power', 'Intermittent plant network is assumed tolerable via store-and-forward gateways and on-site UPS.'],
  ['Maintenance organisation', 'Work is assumed executed by in-house technicians; outsourced contracts would need a vendor entity.'],
  ['Safety & compliance', 'Electrical safety, hot-work permits and data-retention policy remain EEG-owned.'],
  ['Language', 'The interface is English; Amharic localisation is plausible but unvalidated.'],
]

export default function About() {
  const { status, mode } = useApp()

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="About the technology"
        title="What MANTIS AI is — and what it is not"
        subtitle="A working prototype built for the Ethio Engineering Group predictive-maintenance challenge, with the analytical method and its limits documented inside the product."
        actions={<Badge tone="muted">model {status?.model_version ?? 'mantis-baseline-1.0'}</Badge>}
      />

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <p className="label mb-2">Mission</p>
          <h2 className="text-[22px] font-semibold leading-snug tracking-tight">
            Move maintenance from reacting to failures, to acting on evidence.
          </h2>
          <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
            An asset rarely fails without a trajectory: vibration climbs, temperature drifts, current rises. Those
            signals are usually invisible because no system retains them and no model ranks them. MANTIS AI captures
            condition data per asset, converts it into a health score with an explanation, and connects that
            assessment to an accountable maintenance workflow — alert, investigation, work order, service history.
          </p>
          <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
            The platform is intentionally modular: the sensor layer, the model, the workflow and the interface can
            evolve independently. That lets a plant start with three sensors on three critical assets and grow
            without replacing the software.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Assets', status?.counts.machines], ['Readings', status?.counts.readings],
              ['Work orders', status?.counts.work_orders], ['Alerts stored', status?.counts.alerts],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-line bg-raised/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
                <p className="metric mt-0.5 text-sm">{value ?? '—'}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <p className="label mb-2">Data integrity</p>
          <div className="space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Badge tone={mode === 'demo' ? 'warn' : 'ok'}>{mode.toUpperCase()}</Badge>
              <p className="text-[11.5px] leading-relaxed text-muted">
                {mode === 'demo'
                  ? 'Every reading in this environment is generated by the deterministic simulator. Values, costs and alerts illustrate the pipeline only.'
                  : 'Readings are accepted exclusively through the authenticated gateway endpoint with a factory-scoped key.'}
              </p>
            </div>
            <div className="rounded-lg border border-warn/25 bg-warn/5 p-3 text-[11.5px] leading-relaxed text-muted">
              <p className="mb-1 font-semibold text-warn">No fabricated results</p>
              The platform does not report model accuracy, measured savings or real deployment statistics. Where a
              number is a projection it is labelled, and its assumptions are editable.
            </div>
            <div className="rounded-lg border border-line p-3 text-[11.5px] leading-relaxed text-muted">
              <p className="mb-1 font-semibold text-ink">Interpretation rule</p>
              A health score is prioritisation evidence from an unsupervised baseline. A low score is a reason to
              inspect — not proof that a specific component will fail.
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="label mb-1">System architecture</p>
            <h2 className="h2">One contract from sensor to service history</h2>
          </div>
          <Badge tone="muted">Modular · replaceable model layer</Badge>
        </div>
        <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-6">
          {PIPELINE.map((stage, index) => (
            <div key={stage.title} className={`relative rounded-lg border ${stage.tone} bg-raised/30 p-3`}>
              <stage.icon size={16} className="mb-2 text-brand" />
              <p className="text-[12px] font-medium leading-tight">{stage.title}</p>
              <p className="mt-1 text-[10px] leading-snug text-muted">{stage.body}</p>
              <span className="metric absolute right-2 top-2 text-[9px] text-muted/70">{String(index + 1).padStart(2, '0')}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          <div className="rounded-lg border border-line p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium"><Layers size={13} className="text-cyan" /> Frontend</p>
            <p className="text-[11px] leading-relaxed text-muted">React · TypeScript · Tailwind · Recharts · Lucide. Client-side routing, role-aware rendering, every figure from the API.</p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium"><Server size={13} className="text-cyan" /> Backend</p>
            <p className="text-[11px] leading-relaxed text-muted">Python · FastAPI · SQLAlchemy · Pydantic. Thin routers, service layer for side effects, deterministic engine.</p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium"><Database size={13} className="text-cyan" /> Data & model</p>
            <p className="text-[11px] leading-relaxed text-muted">SQLite (demo / single plant) or PostgreSQL. NumPy + scikit-learn Isolation Forest with robust statistics.</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><BookOpen size={12} /> Health score, precisely</p>
          <div className="space-y-2 text-[12px] leading-relaxed text-muted">
            <p><span className="text-ink">Baseline.</span> Per channel, median and MAD are computed over the earliest 40% of the analysis window, so a developing fault cannot inflate its own reference.</p>
            <p><span className="text-ink">Deviation.</span> Robust z-score of the latest sample, plus normalised breach of the machine's configured warning/critical limits (capped, never unbounded).</p>
            <p><span className="text-ink">Trend.</span> Least-squares slope over the last 24 samples, normalised by the robust scale of the channel.</p>
            <p><span className="text-ink">Anomaly.</span> Isolation Forest (40 trees, fixed seed) on rolling window features — mean, standard deviation, maximum, delta, plus two physical cross-signal ratios.</p>
            <p><span className="text-ink">Composite.</span> A severity index blends weighted deviation, worst channel, trend and anomaly; health decays exponentially, then a bounded overdue-maintenance penalty (max 6 points) is applied.</p>
            <p><span className="text-ink">Confidence.</span> A function of sample volume, recency and agreement between the statistical and unsupervised views. It measures evidence quality, not failure probability.</p>
          </div>
          <div className="mt-3 rounded-lg border border-line bg-bg px-3 py-2 font-mono text-[10.5px] text-muted">
            health = 100 · e^(−1.15 · severity_index) − maintenance_penalty
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
            Upgrade path: persist feature windows and maintenance outcomes, then train a supervised survival model
            once ≥30 labelled failure events per category exist. The API contract, factors and workflow stay unchanged.
          </p>
        </Card>

        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><ShieldCheck size={12} /> Security & reliability</p>
          <ul className="space-y-2 text-[11.5px] leading-relaxed text-muted">
            {[
              'PBKDF2-HMAC-SHA256, 240 000 iterations, per-user salt; constant-time comparison.',
              'HS256 JWT with 12-hour expiry; the user row is re-validated on every request so deactivation is immediate.',
              'Role dependency on each mutating endpoint, not only in the UI.',
              'Device keys stored as SHA-256 hashes, scoped to one factory, revocable at any time.',
              'Pydantic validation, SQLAlchemy parameterisation, database check constraints and foreign keys.',
              'Structured error responses without stack traces; CORS allow-list from environment.',
              'Audit log for authentication, ingest, model runs, alert and work-order transitions, settings changes.',
              'Environment-based secrets; Docker compose for API + web + PostgreSQL.',
            ].map((item) => (
              <li key={item} className="flex gap-2"><CheckCircle2 size={13} className="mt-0.5 shrink-0 text-ok" />{item}</li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><CheckCircle2 size={12} /> Implemented in this prototype</p>
          <ul className="space-y-1.5">
            {IMPLEMENTED.map((item) => (
              <li key={item} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-ok" />{item}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><CircleDashed size={12} /> Deliberately not implemented</p>
          <ul className="space-y-1.5">
            {NOT_IMPLEMENTED.map((item) => (
              <li key={item} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
                <AlertTriangle size={13} className="mt-0.5 shrink-0 text-warn" />{item}
              </li>
            ))}
          </ul>
          <Callout tone="warn" title="No hardware claim">
            No sensor, gateway or broker is connected. The ingest contract is implemented and tested; field
            commissioning is a separate, on-site engineering activity.
          </Callout>
        </Card>
      </div>

      <Card>
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <p className="label mb-1">Validation required</p>
            <h2 className="h2">Assumptions that must be confirmed with EEG</h2>
          </div>
          <Badge tone="warn">open items</Badge>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {ASSUMPTIONS.map(([title, body]) => (
            <div key={title} className="rounded-lg border border-line bg-raised/20 p-3">
              <p className="text-[12px] font-medium">{title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{body}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><Globe2 size={12} /> Why this fits Ethiopian manufacturing</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ['Start small', 'Three sensors on the three most critical assets. Expand by measured risk, not a catalogue.'],
              ['Intermittent network', 'Store-and-forward batched ingest; small SPA bundle; no streaming dependency.'],
              ['Local ownership', 'Documented schema and model, SQLite or PostgreSQL, no proprietary black box or per-seat licence.'],
              ['Maintainable by the plant', 'Technicians run the workflow; engineers can inspect every factor behind a score.'],
              ['Honest calibration', 'Confidence is displayed so teams learn when to trust an alert instead of ignoring all of them.'],
              ['Modular deployment', 'Single-plant appliance or multi-factory group on one API with factory-scoped access.'],
            ].map(([title, body]) => (
              <div key={title} className="rounded-lg border border-line p-3">
                <p className="text-[12px] font-medium">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <p className="label mb-2 flex items-center gap-1.5"><Boxes size={12} /> Commercial model (hypothesis)</p>
          <ul className="space-y-2 text-[11.5px] leading-relaxed text-muted">
            {[
              ['Per-asset subscription', 'Base platform fee plus a per-monitored-machine tier.'],
              ['Single-plant appliance', 'Annual licence for one factory, locally hosted.'],
              ['Integration & commissioning', 'Sensor selection, gateway setup, threshold calibration, training.'],
              ['Analytics advisory', 'Periodic reliability review using the platform data.'],
            ].map(([title, body]) => (
              <li key={title} className="flex gap-2">
                <ArrowRight size={13} className="mt-0.5 shrink-0 text-brand" />
                <span><span className="text-ink">{title}.</span> {body}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[10.5px] leading-relaxed text-muted">
            No EEG budget, procurement rule or price has been assumed. The ROI calculator takes plant-specific
            inputs instead of asserting a financial outcome.
          </p>
        </Card>
      </div>

      <Card>
        <p className="label mb-2 flex items-center gap-1.5"><GitBranch size={12} /> Development structure</p>
        <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-3 text-[10.5px] leading-relaxed text-muted">
{`mantis-ai/
├── docs/                  product spec · architecture · data model · MVP & assumptions
├── server/
│   ├── app/
│   │   ├── main.py        FastAPI app, CORS, error handling, startup seed
│   │   ├── models.py      SQLAlchemy entities (factory → machine → reading → analysis)
│   │   ├── services.py    analysis orchestration, alerts, dashboards, simulation, ROI
│   │   ├── security.py    PBKDF2 hashing, JWT, device keys
│   │   ├── ml/engine.py   feature extraction, Isolation Forest, health, explanations
│   │   ├── routers/       auth · machines · analytics · alerts · maintenance · reports
│   │   │                  · assistant · admin · ingest
│   │   └── seed.py        deterministic 3-plant simulated dataset
│   ├── requirements.txt
│   └── Dockerfile
├── web/
│   └── src/
│       ├── pages/         landing · login · dashboard · machines · machine detail
│       │                  analytics · alerts · maintenance · reports · assistant
│       │                  settings · about
│       ├── components/    layout, UI primitives, charts
│       ├── context/       auth, theme, app state
│       └── lib/           typed API client, formatters, types
└── docker-compose.yml`}
        </pre>
      </Card>

      <Card className="hero-glow border-cyan/20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="label mb-1">Continue the evaluation</p>
            <h2 className="text-[18px] font-semibold">Open the fleet, inspect a critical asset, then follow the alert into a work order.</h2>
          </div>
          <div className="flex gap-2">
            <Link to="/dashboard" className="btn-primary">Command centre <ArrowRight size={14} /></Link>
            <Link to="/analytics" className="btn-ghost">Model card</Link>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted">
        <HardDrive size={12} /> Database: {status?.database ?? '—'}
        <span>·</span><Cpu size={12} /> Model: {status?.model_version ?? '—'}
        <span>·</span><Lock size={12} /> Session: JWT
        <span>·</span><Factory size={12} /> {status?.counts.machines ?? 0} assets across 3 simulated plants
      </div>
    </div>
  )
}
