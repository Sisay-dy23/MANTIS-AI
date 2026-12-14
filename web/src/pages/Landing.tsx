import { Link } from 'react-router-dom'
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, Bot, CheckCircle2, CircuitBoard, Cpu,
  Gauge, LineChart, Radio, ShieldCheck, Wrench, Zap, Factory, Server, IndianRupee, Languages,
} from 'lucide-react'
import { Brand } from '../components/Layout'
import { Badge, Card } from '../components/ui'
import { useTheme } from '../context/ThemeContext'
import { Moon, Sun } from 'lucide-react'

const PIPELINE = [
  { step: '01', title: 'Sense', icon: Radio, body: 'Vibration, temperature, pressure, motor current and speed from retrofittable sensors or existing PLC tags. Batched JSON over HTTPS, tolerant of intermittent plant connectivity.' },
  { step: '02', title: 'Analyse', icon: Cpu, body: 'Per-asset robust baselines, limit-breach detection, 24-sample trend and an Isolation Forest on rolling window features. Deterministic and reproducible.' },
  { step: '03', title: 'Explain', icon: LineChart, body: 'A 0–100 health score, Low→Critical risk band, ranked contributing factors with physical root-cause hypotheses, and evidence confidence.' },
  { step: '04', title: 'Act', icon: Wrench, body: 'Alerts become acknowledged investigations and traceable work orders with parts, labour, cost and findings — feeding the service history.' },
]

const CAPABILITIES = [
  { icon: Gauge, title: 'Executive command centre', body: 'Fleet health, availability, risk ranking, downtime-avoided projection and cost indicators for plant leadership.' },
  { icon: Activity, title: 'Condition monitoring', body: 'Every asset with identification, installation history, operating hours and live sensor time series.' },
  { icon: BarChart3, title: 'Explainable risk model', body: 'Every score decomposes into named factors. The model card states its method, version and limits in the product.' },
  { icon: AlertTriangle, title: 'Alert lifecycle', body: 'Deduplicated alerts with severity, probable cause, recommended action and acknowledge → investigate → resolve → close.' },
  { icon: Wrench, title: 'Maintenance workflow', body: 'Work orders with assignment, scheduling, overdue detection, parts replaced, actual cost and permanent service history.' },
  { icon: Bot, title: 'Grounded assistant', body: 'A deterministic query layer answers risk, cause, overdue and cost questions from stored records — never invented readings.' },
]

const INDUSTRIES = [
  'CNC machining centres', 'Hydraulic presses', 'Air compressors', 'Cooling & process pumps',
  'Conveyor lines', 'Gearboxes & drives', 'Welding cells', 'Injection moulding', 'Lathes', 'Standby generators',
]

export default function Landing() {
  const { theme, toggle } = useTheme()

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Brand />
          <nav className="hidden items-center gap-6 text-[13px] text-muted md:flex">
            <a href="#problem" className="hover:text-ink">Problem</a>
            <a href="#platform" className="hover:text-ink">Platform</a>
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#value" className="hover:text-ink">Impact</a>
            <Link to="/about" className="hover:text-ink">Technology</Link>
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={toggle} className="btn-ghost btn-sm" aria-label="Toggle theme">
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <Link to="/login" className="btn-ghost btn-sm">Sign in</Link>
            <Link to="/login?demo=1" className="btn-primary btn-sm">Open the platform <ArrowRight size={14} /></Link>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="hero-glow relative overflow-hidden border-b border-line">
        <div className="grid-lines absolute inset-0 opacity-[0.18]" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div className="animate-fade-up">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <Badge tone="cyan" dot>KAMA Cohort 1 · Ethio Engineering Group challenge</Badge>
              <Badge tone="muted">Working prototype v1.0</Badge>
            </div>
            <h1 className="text-[38px] font-semibold leading-[1.06] tracking-tight sm:text-[54px]">
              Predict failures.<br />
              Prevent downtime.<br />
              <span className="text-cyan">Power industry.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted">
              MANTIS AI turns machine condition data into a ranked, explainable maintenance priority — so an
              EEG plant fixes the bearing that is failing next week instead of the press that stopped this morning.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/login?demo=1" className="btn-primary">
                Launch the demo workspace <ArrowRight size={15} />
              </Link>
              <a href="#how" className="btn-ghost">See how the model works</a>
            </div>
            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6">
              {[
                ['5', 'monitored sensor channels'],
                ['4', 'risk bands, factor-level explanation'],
                ['0', 'proprietary lock-in'],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="metric text-2xl font-semibold">{value}</dt>
                  <dd className="mt-1 text-[11.5px] leading-snug text-muted">{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* illustrative product panel */}
          <div className="animate-fade-up">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-muted">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-crit" /> Live condition view
                </div>
                <Badge tone="warn">demo data</Badge>
              </div>
              <div className="space-y-3 p-4">
                {[
                  { tag: 'EEG-KLT-PRS-006', name: 'Hydraulic Press 250T', health: 30, risk: 'Critical', factor: 'Vibration 8.3σ above baseline', tone: 'crit' },
                  { tag: 'EEG-AKK-GBX-125', name: 'Main Drive Gearbox', health: 46, risk: 'High', factor: 'Motor current +6.7σ', tone: 'warn' },
                  { tag: 'EEG-KLT-CNV-032', name: 'Press Line Conveyor', health: 76, risk: 'Low', factor: 'Pressure drift', tone: 'ok' },
                ].map((row) => (
                  <div key={row.tag} className="rounded-lg border border-line bg-raised/40 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] text-muted">{row.tag}</p>
                        <p className="truncate text-[13px] font-medium">{row.name}</p>
                      </div>
                      <Badge tone={row.tone as any}>{row.risk}</Badge>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                        <div className={row.health >= 75 ? 'h-full bg-ok' : row.health >= 55 ? 'h-full bg-warn' : 'h-full bg-crit'}
                          style={{ width: `${row.health}%` }} />
                      </div>
                      <span className="metric text-xs">{row.health}/100</span>
                    </div>
                    <p className="mt-2 text-[11px] text-muted">Primary factor · {row.factor}</p>
                  </div>
                ))}
                <div className="rounded-lg border border-cyan/25 bg-cyan/5 p-3 text-[11.5px] leading-relaxed">
                  <p className="mb-1 flex items-center gap-1.5 font-medium text-cyan"><Zap size={12} /> Recommended intervention</p>
                  Inspect bearings and coupling within 8 h; stage spindle bearing set. Urgency is derived from the
                  risk band, not guessed.
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-[10.5px] text-muted">
              Interface preview populated by the simulator. Not real EEG plant data.
            </p>
          </div>
        </div>
      </section>

      {/* PROBLEM */}
      <section id="problem" className="border-b border-line">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="label mb-3">The real-world problem</p>
              <h2 className="text-[28px] font-semibold leading-tight tracking-tight sm:text-[34px]">
                Machines rarely fail without warning.<br />
                <span className="text-muted">The warning is just never captured.</span>
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted">
                In most factories, condition is checked by ear, by hand and by habit. A bearing that has been
                degrading for six weeks is discovered when the line stops, the spare has to be imported, and the
                production plan is already broken.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Observation is late and subjective', 'Periodic walk-arounds cannot see a trend, only a symptom that already matters.'],
                ['History is fragmented', 'Paper logs and spreadsheets never connect a symptom to the failure that followed.'],
                ['No prioritisation', 'When everything is urgent, teams service what is loudest rather than what is riskiest.'],
                ['Reactive cost compounds', 'Emergency repairs, expedited parts, collateral damage and lost output.'],
              ].map(([title, body]) => (
                <Card key={title} className="bg-raised/30">
                  <p className="mb-1.5 text-[13px] font-medium">{title}</p>
                  <p className="text-[12px] leading-relaxed text-muted">{body}</p>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="border-b border-line bg-panel/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="label mb-3">How the technology works</p>
              <h2 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">From sensor sample to scheduled work</h2>
            </div>
            <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
              Four stages, each one auditable. The model can be replaced without changing the workflow, the
              database or the interface.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {PIPELINE.map((stage) => (
              <Card key={stage.step} className="relative">
                <span className="metric absolute right-4 top-4 text-[11px] text-muted">{stage.step}</span>
                <span className="mb-3 inline-flex rounded-lg border border-cyan/25 bg-cyan/10 p-2 text-cyan">
                  <stage.icon size={18} />
                </span>
                <p className="text-[15px] font-semibold">{stage.title}</p>
                <p className="mt-2 text-[12px] leading-relaxed text-muted">{stage.body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CAPABILITIES */}
      <section id="platform" className="border-b border-line">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <p className="label mb-3">Core capabilities</p>
          <h2 className="mb-8 max-w-2xl text-[28px] font-semibold tracking-tight sm:text-[34px]">
            A complete maintenance intelligence layer, not a dashboard skin
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => (
              <Card key={cap.title} className="group transition-colors hover:border-cyan/30">
                <cap.icon size={18} className="mb-3 text-brand" />
                <p className="text-[13.5px] font-medium">{cap.title}</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{cap.body}</p>
              </Card>
            ))}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
            <Card className="bg-raised/30">
              <p className="label mb-3">Industrial applications</p>
              <div className="flex flex-wrap gap-2">
                {INDUSTRIES.map((industry) => (
                  <span key={industry} className="rounded-full border border-line bg-panel px-3 py-1 text-[11.5px] text-muted">
                    {industry}
                  </span>
                ))}
              </div>
            </Card>
            <Card className="bg-raised/30">
              <p className="label mb-3">Built to be honest</p>
              <ul className="space-y-2 text-[12px] leading-relaxed text-muted">
                {[
                  'Demo telemetry is labelled everywhere it appears.',
                  'No fabricated accuracy, savings or deployment claims.',
                  'Model card and its limitations are in the product.',
                ].map((line) => (
                  <li key={line} className="flex gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-ok" />{line}</li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </section>

      {/* VALUE / DIFFERENTIATION */}
      <section id="value" className="border-b border-line bg-panel/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className="label mb-3">Impact & business value</p>
              <h2 className="text-[28px] font-semibold tracking-tight sm:text-[34px]">
                Value you can model before you commit
              </h2>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                The platform separates three things that dashboards usually blur: recorded cost, measured
                condition, and projection. The ROI calculator takes your plant's downtime cost, failure rate and
                repair hours as inputs and shows payback — clearly labelled as a projection.
              </p>
              <div className="mt-6 space-y-3">
                {[
                  [Factory, 'Affordable rollout', 'Start with vibration + temperature + current on the three most critical assets. Expand by risk, not by catalogue.'],
                  [Server, 'Modular deployment', 'Single-plant appliance with SQLite, or PostgreSQL for multi-factory groups.'],
                  [Languages, 'Low-bandwidth reality', 'Small SPA bundle, batched ingest, no video or streaming dependency.'],
                  [IndianRupee, 'Local ownership', 'Documented schema and model. No per-seat foreign licence, no black box.'],
                ].map(([Icon, title, body]: any) => (
                  <div key={title} className="flex gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-brand">
                      <Icon size={15} />
                    </span>
                    <div>
                      <p className="text-[13px] font-medium">{title}</p>
                      <p className="text-[12px] leading-relaxed text-muted">{body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="label">Illustrative projection</p>
                  <p className="mt-1 text-[13px] font-medium">24 assets · 2.4 failures/asset-year</p>
                </div>
                <Badge tone="warn">projection, not measured</Badge>
              </div>
              <div className="space-y-3">
                {[
                  ['Failures converted to planned work', '20.2 per year'],
                  ['Unplanned hours avoided', '242 h per year'],
                  ['Downtime value avoided', '10.9M ETB per year'],
                  ['Platform cost', '432k ETB per year'],
                  ['Indicative payback', 'under 1 month'],
                ].map(([label, value], index) => (
                  <div key={label} className="flex items-center justify-between border-b border-line/70 pb-2.5 last:border-0">
                    <span className="text-[12px] text-muted">{label}</span>
                    <span className={index === 4 ? 'metric text-sm font-semibold text-ok' : 'metric text-sm'}>{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-muted">
                Assumes 45 000 ETB per downtime hour, 35% of failures detectable early, 18 h unplanned vs 6 h
                planned repair. Every input is editable in the product's ROI calculator.
              </p>
              <Link to="/login" className="btn-primary mt-4 w-full">Run the calculator <ArrowRight size={14} /></Link>
            </Card>
          </div>
        </div>
      </section>

      {/* LIMITS + CTA */}
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:px-6 lg:grid-cols-2">
          <Card className="border-warn/25 bg-warn/5">
            <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-warn">
              <AlertTriangle size={15} /> What this prototype does not claim
            </p>
            <ul className="space-y-2 text-[12px] leading-relaxed text-muted">
              <li>• No validated prediction accuracy — no labelled EEG failure dataset exists yet.</li>
              <li>• No deployed MQTT broker, OPC-UA driver or gateway hardware.</li>
              <li>• No measured savings. Projections are labelled and configurable.</li>
              <li>• No specific EEG machine, threshold or plant topology is asserted.</li>
            </ul>
            <Link to="/about" className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-warn hover:underline">
              Read the full technology note <ArrowRight size={13} />
            </Link>
          </Card>
          <Card className="hero-glow flex flex-col justify-between gap-4 border-cyan/20">
            <div>
              <p className="label mb-2">Evaluation path</p>
              <h2 className="text-[24px] font-semibold leading-tight tracking-tight">
                Open the workspace as a factory manager. Four critical assets are waiting.
              </h2>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
                Seeded roles cover manager, engineer, technician, analyst and administrator so the evaluator can
                test RBAC and every workflow without configuration.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/login?demo=1" className="btn-primary">Enter demo workspace <ArrowRight size={14} /></Link>
              <Link to="/login" className="btn-ghost">Choose a role</Link>
            </div>
          </Card>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-6 border-t border-line pt-8 md:flex-row">
          <div className="max-w-md">
            <Brand />
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
              Predictive maintenance for industrial machinery. Built for the Ethio Engineering Group challenge,
              KAMA Cohort 1. Demo environment uses simulated telemetry.
            </p>
          </div>
          <div className="flex gap-10 text-[12px]">
            <div className="space-y-1.5">
              <p className="label mb-2">Product</p>
              <Link to="/login" className="block text-muted hover:text-ink">Sign in</Link>
              <Link to="/about" className="block text-muted hover:text-ink">Technology</Link>
            </div>
            <div className="space-y-1.5">
              <p className="label mb-2">Trust</p>
              <span className="block text-muted">No fabricated metrics</span>
              <span className="block text-muted">Role-based access</span>
              <span className="block text-muted">Audit log</span>
            </div>
          </div>
        </div>
        <p className="mt-8 text-[10.5px] text-muted">© {new Date().getFullYear()} MANTIS AI · Prototype for evaluation, not a commercial deployment.</p>
      </footer>
    </div>
  )
}
