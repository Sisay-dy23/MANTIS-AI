import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, Brain, CheckCircle2, ClipboardList, Gauge, Info, RefreshCw,
  Settings2, Waves, Wrench,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Alert, Analysis, Machine, Metric, Reading, WorkOrder } from '../lib/types'
import {
  Badge, Button, Callout, Card, EmptyState, Field, HealthBar, Modal, RiskBadge, Skeleton,
  StatCard, StatusBadge, Tabs,
} from '../components/ui'
import { MultiSensorChart, PALETTE, SensorChart } from '../components/charts'
import { dateOnly, dateTime, num, relativeTime, titleize } from '../lib/format'
import { useAuth } from '../context/AuthContext'

interface Detail {
  machine: Machine
  factory: { name: string; city: string; code: string } | null
  analysis: Analysis
  health_history: { computed_at: string; health_score: number; risk_level: string; confidence: number; anomaly_score: number }[]
  maintenance: {
    id: number; title: string; task_type: string; priority: string; status: string; assigned_to: number | null
    scheduled_for: string | null; completed_at: string | null; actual_hours: number | null
    actual_cost: number | null; estimated_cost: number; findings: string; parts_replaced: { name: string }[]
  }[]
  alerts: { id: number; severity: string; status: string; title: string; detected_at: string; possible_cause: string; recommended_action: string }[]
  last_reading_at: string | null
  last_maintenance_at: string | null
  overdue_days: number
  overdue_tasks: number
}

const METRICS: { key: keyof Reading; label: string; unit: string; limitKey: string }[] = [
  { key: 'vibration_mm_s', label: 'Vibration', unit: 'mm/s', limitKey: 'vibration' },
  { key: 'temperature_c', label: 'Temperature', unit: '°C', limitKey: 'temperature' },
  { key: 'pressure_bar', label: 'Pressure', unit: 'bar', limitKey: 'pressure' },
  { key: 'current_a', label: 'Motor current', unit: 'A', limitKey: 'current' },
  { key: 'rpm', label: 'Rotational speed', unit: 'rpm', limitKey: 'rpm' },
]

type Tab = 'overview' | 'sensors' | 'health' | 'maintenance' | 'alerts'

export default function MachineDetail() {
  const { id } = useParams()
  const { can } = useAuth()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [readings, setReadings] = useState<Reading[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('overview')
  const [metric, setMetric] = useState<keyof Reading>('vibration_mm_s')
  const [hours, setHours] = useState(168)
  const [showOrder, setShowOrder] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadDetail = useCallback(async () => {
    if (!id) return
    try {
      setDetail(await api.get<Detail>(`/machines/${id}`))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load machine')
    } finally {
      setLoading(false)
    }
  }, [id])

  const loadReadings = useCallback(async () => {
    if (!id) return
    try {
      const data = await api.get<{ series: Reading[] }>(`/machines/${id}/readings?hours=${hours}`)
      setReadings(data.series)
    } catch {
      setReadings([])
    }
  }, [id, hours])

  useEffect(() => { void loadDetail() }, [loadDetail])
  useEffect(() => { void loadReadings() }, [loadReadings])

  const metricSpec = METRICS.find((m) => m.key === metric) ?? METRICS[0]
  const limits = detail?.machine.limits?.[metricSpec.limitKey]
  const metricStats = detail?.analysis.metrics.find((m) => m.key === metric)
  const series = useMemo(
    () => readings.map((r) => ({ t: r.t, value: Number(r[metric]) })),
    [readings, metric],
  )

  async function rerunAnalysis() {
    setBusy(true)
    try {
      await api.get(`/analytics/machine/${id}`)
      await loadDetail()
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(status: string) {
    setBusy(true)
    try {
      await api.patch(`/machines/${id}`, { status })
      await loadDetail()
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="space-y-4"><Skeleton className="h-9 w-80" /><div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-56" /><Skeleton className="h-56 lg:col-span-2" /></div><Skeleton className="h-72" /></div>
  if (error || !detail) return <Callout tone="crit" title="Machine not found">{error ?? 'This asset is not registered.'}</Callout>

  const m = detail.machine
  const a = detail.analysis

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link to="/machines" className="mb-2 inline-flex items-center gap-1.5 text-[11.5px] text-muted hover:text-ink">
            <ArrowLeft size={13} /> Fleet
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-muted">{m.tag}</span>
            <StatusBadge status={m.status} />
            <RiskBadge level={a.risk_level} />
            <Badge tone="muted">criticality {m.criticality}/5</Badge>
          </div>
          <h1 className="h1 mt-1.5">{m.name}</h1>
          <p className="muted mt-1">{m.category} · {m.factory} · {m.line}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('admin', 'engineer', 'manager', 'technician') && (
            <Button onClick={() => setShowOrder(true)}><Wrench size={14} /> Create work order</Button>
          )}
          <button onClick={rerunAnalysis} disabled={busy} className="btn-ghost btn-sm">
            <RefreshCw size={13} className={busy ? 'animate-spin' : ''} /> Re-assess
          </button>
          {can('admin', 'engineer', 'manager') && (
            <select className="input w-auto py-1.5 text-xs" value={m.status} onChange={(e) => setStatus(e.target.value)} aria-label="Operating status">
              {['running', 'idle', 'maintenance', 'fault', 'offline'].map((s) => <option key={s} value={s}>{titleize(s)}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card className="flex flex-col items-center">
          <p className="label self-start">Current health</p>
          <HealthGauge score={a.health_score} risk={a.risk_level} />
          <div className="mt-3 grid w-full grid-cols-2 gap-2 text-center">
            <div className="rounded-lg border border-line bg-raised/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted">Confidence</p>
              <p className="metric mt-0.5 text-sm">{Math.round(a.confidence * 100)}%</p>
              <p className="text-[9.5px] text-muted">{a.confidence_label} evidence</p>
            </div>
            <div className="rounded-lg border border-line bg-raised/40 p-2">
              <p className="text-[10px] uppercase tracking-wider text-muted">Anomaly</p>
              <p className="metric mt-0.5 text-sm">{a.anomaly_score.toFixed(2)}</p>
              <p className="text-[9.5px] text-muted">{a.anomaly_method.replace('_', ' ')}</p>
            </div>
          </div>
          <p className="mt-3 text-center text-[10px] leading-relaxed text-muted">
            {a.readings_used} readings used · assessed {relativeTime(a.computed_at)}<br />model {a.model_version}
          </p>
        </Card>

        <div className="space-y-4">
          <Card>
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <p className="label mb-1.5">Contributing factors</p>
                <p className="text-[13px] leading-relaxed">{a.summary}</p>
              </div>
              <Badge tone="muted">explainable</Badge>
            </div>
            {a.factors.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-ok/25 bg-ok/5 px-3 py-2.5 text-[12px] text-ok">
                <CheckCircle2 size={15} /> No monitored channel is materially outside its learned baseline.
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {a.factors.map((factor) => (
                  <li key={`${factor.sensor}-${factor.label}`} className="rounded-lg border border-line bg-raised/30 p-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[12px] font-medium">{factor.label}</span>
                      <span className="metric text-[11px] text-muted">{factor.z_score > 0 ? '+' : ''}{factor.z_score}σ</span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                      <div className={`h-full ${factor.deviation > 80 ? 'bg-crit' : factor.deviation > 45 ? 'bg-warn' : 'bg-brand'}`}
                        style={{ width: `${Math.min(100, factor.deviation)}%` }} />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{factor.narrative}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="border-cyan/20">
            <div className="mb-2 flex items-center justify-between">
              <p className="label">Recommended intervention</p>
              <Badge tone={a.risk_level === 'critical' ? 'crit' : a.risk_level === 'high' ? 'warn' : 'brand'}>
                {a.recommendation.urgency}
              </Badge>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">{a.recommendation.rationale}</p>
            <ul className="mt-2.5 space-y-1.5">
              {a.recommendation.actions.map((action) => (
                <li key={action} className="flex gap-2 text-[12px] leading-relaxed">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan" />{action}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
              <span className="text-[10.5px] text-muted">Stage parts:</span>
              {a.recommendation.suggested_parts.map((part) => <Badge key={part} tone="muted">{part}</Badge>)}
              <span className="ml-auto text-[10.5px] text-muted">Target window ≤ {a.recommendation.estimated_window_hours} h</span>
            </div>
          </Card>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'sensors', label: 'Sensor analysis' },
            { id: 'health', label: 'Health history', count: detail.health_history.length },
            { id: 'maintenance', label: 'Maintenance', count: detail.maintenance.length },
            { id: 'alerts', label: 'Alerts', count: detail.alerts.length },
          ]}
        />
        {detail.overdue_days > 0 && (
          <Badge tone="crit" dot>Maintenance {Math.round(detail.overdue_days)} day(s) overdue</Badge>
        )}
      </div>

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="h2 mb-3">Equipment record</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[12.5px]">
              {[
                ['Asset tag', m.tag], ['Category', m.category], ['Manufacturer', m.manufacturer],
                ['Model', m.model], ['Serial number', m.serial_number], ['Installed', dateOnly(m.installed_at)],
                ['Operating hours', num(m.operating_hours)], ['Last maintenance', detail.last_maintenance_at ? dateOnly(detail.last_maintenance_at) : 'No completed work'],
                ['Plant', `${m.factory} (${m.factory_code})`], ['Line / area', m.line],
                ['Last telemetry', detail.last_reading_at ? dateTime(detail.last_reading_at) : '—'],
                ['Criticality', `${m.criticality} of 5`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] uppercase tracking-wider text-muted">{label}</dt>
                  <dd className="mt-0.5 break-words">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 border-t border-line pt-3">
              <p className="label mb-2">Configured sensor limits</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(m.limits).map(([key, value]) => (
                  <Badge key={key} tone="muted">{key}: warn {value.warn} / crit {value.crit}</Badge>
                ))}
                {Object.keys(m.limits).length === 0 && <span className="text-[11.5px] text-muted">No explicit limits configured; deviation analysis only.</span>}
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="h2 mb-1">Sensor state</h2>
            <p className="muted mb-3 text-xs">Latest sample against the machine's reference baseline, its limit and the model's z-score.</p>
            <div className="table-wrap">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-raised/50">
                    <th className="th">Channel</th>
                    <th className="th text-right">Latest</th>
                    <th className="th text-right">Baseline</th>
                    <th className="th text-right">z</th>
                    <th className="th">State</th>
                  </tr>
                </thead>
                <tbody>
                  {a.metrics.map((metric: Metric) => (
                    <tr key={metric.key}>
                      <td className="td">{metric.label} <span className="text-[10px] text-muted">{metric.unit}</span></td>
                      <td className="td metric text-right">{metric.latest}</td>
                      <td className="td metric text-right text-muted">{metric.baseline}</td>
                      <td className="td metric text-right">{metric.z_score > 0 ? '+' : ''}{metric.z_score}</td>
                      <td className="td">
                        <Badge tone={metric.status === 'critical' ? 'crit' : metric.status === 'warning' ? 'warn' : 'ok'} dot>
                          {titleize(metric.status)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Callout tone="brand" icon={<Info size={14} />} title="How to read this">
              The reference baseline is the earliest 40% of the analysis window, so degradation cannot inflate its own
              benchmark. z is the robust (MAD-based) deviation of the latest value. Limits are configuration, not model output.
            </Callout>
          </Card>
        </div>
      )}

      {tab === 'sensors' && (
        <Card>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="h2">Sensor time series</h2>
              <p className="muted mt-0.5 text-xs">{readings.length} samples · {series.length ? relativeTime(series[series.length - 1].t) : 'no data'}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto py-1.5 text-xs" value={metric} onChange={(e) => setMetric(e.target.value as keyof Reading)}>
                {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
              <div className="flex gap-1 rounded-lg border border-line p-1">
                {[{ h: 24, label: '24 h' }, { h: 72, label: '3 d' }, { h: 168, label: '7 d' }, { h: 720, label: '30 d' }].map((option) => (
                  <button key={option.h} onClick={() => setHours(option.h)}
                    className={`rounded-md px-2.5 py-1 text-[11px] ${hours === option.h ? 'bg-brand text-white' : 'text-muted hover:text-ink'}`}>
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mb-4 grid gap-2 sm:grid-cols-4">
            {[
              ['Latest', `${metricStats?.latest ?? '—'} ${metricSpec.unit}`],
              ['Baseline', `${metricStats?.baseline ?? '—'} ${metricSpec.unit}`],
              ['Warning / critical', `${limits?.warn ?? '—'} / ${limits?.crit ?? '—'}`],
              ['Trend per sample', metricStats ? `${metricStats.trend_per_reading > 0 ? '+' : ''}${metricStats.trend_per_reading}` : '—'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-line bg-raised/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
                <p className="metric mt-0.5 text-[13px]">{value}</p>
              </div>
            ))}
          </div>

          {series.length > 1 ? (
            <SensorChart data={series} metric={metricSpec.label} unit={metricSpec.unit}
              warning={limits?.warn ?? null} critical={limits?.crit ?? null} height={320} />
          ) : (
            <EmptyState title="No readings in this window" description="Widen the time window or connect a telemetry source." icon={<Waves size={18} />} />
          )}

          <div className="mt-5 border-t border-line pt-4">
            <p className="label mb-2">All channels · last {hours >= 168 ? '7 days' : `${hours} hours`}</p>
            {readings.length > 1 ? (
              <MultiSensorChart
                data={readings.map((r) => ({
                  label: new Date(`${r.t}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit' }),
                  vibration: r.vibration_mm_s,
                  temperature: r.temperature_c,
                  current: r.current_a,
                }))}
                metrics={[
                  { key: 'vibration', label: 'Vibration mm/s', color: PALETTE.cyan },
                  { key: 'temperature', label: 'Temp °C', color: PALETTE.warn },
                  { key: 'current', label: 'Current A', color: PALETTE.brand },
                ]}
              />
            ) : <p className="text-xs text-muted">Insufficient data for a multi-channel view.</p>}
          </div>
        </Card>
      )}

      {tab === 'health' && (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <h2 className="h2 mb-3">Health history</h2>
            {detail.health_history.length === 0 ? (
              <EmptyState title="No snapshots yet" description="Health snapshots are written when the analysis engine runs." />
            ) : (
              <div className="space-y-1.5">
                {[...detail.health_history].reverse().map((snap) => (
                  <div key={snap.computed_at} className="flex items-center gap-3 rounded-lg border border-line/70 px-3 py-2">
                    <span className="w-32 shrink-0 text-[11px] text-muted">{dateTime(snap.computed_at)}</span>
                    <HealthBar score={snap.health_score} />
                    <RiskBadge level={snap.risk_level} />
                    <span className="ml-auto text-[10.5px] text-muted">conf {Math.round(snap.confidence * 100)}%</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <h2 className="h2 mb-1">Risk trajectory</h2>
            <p className="muted mb-3 text-xs">Each point is a stored model assessment.</p>
            <div className="space-y-2">
              <div className="flex h-40 items-end gap-1.5">
                {[...detail.health_history].reverse().map((snap) => (
                  <div key={snap.computed_at} className="group relative flex-1" title={`${dateTime(snap.computed_at)} · ${snap.health_score}`}>
                    <div className={`w-full rounded-t ${snap.health_score >= 75 ? 'bg-ok' : snap.health_score >= 55 ? 'bg-warn' : 'bg-crit'}`}
                      style={{ height: `${Math.max(6, snap.health_score * 1.5)}px` }} />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-muted"><span>oldest</span><span>latest</span></div>
            </div>
            <div className="mt-4 space-y-2 border-t border-line pt-3 text-[11.5px] text-muted">
              <p className="flex justify-between"><span>Lowest recorded</span><span className="metric">{Math.min(...detail.health_history.map((h) => h.health_score)).toFixed(1)}</span></p>
              <p className="flex justify-between"><span>Highest recorded</span><span className="metric">{Math.max(...detail.health_history.map((h) => h.health_score)).toFixed(1)}</span></p>
              <p className="flex justify-between"><span>Snapshots</span><span className="metric">{detail.health_history.length}</span></p>
            </div>
          </Card>
        </div>
      )}

      {tab === 'maintenance' && (
        <Card pad={false}>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="h2">Service history</h2>
              <p className="muted mt-0.5 text-xs">Completed work orders plus open tasks. Overdue is derived from the scheduled date.</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setShowOrder(true)}><Wrench size={13} /> New</Button>
          </div>
          {detail.maintenance.length === 0 ? (
            <EmptyState title="No maintenance recorded" description="Create a work order to start the service history." icon={<ClipboardList size={18} />} />
          ) : (
            <div className="table-wrap">
              <table className="w-full border-collapse">
                <thead><tr className="bg-raised/50">
                  <th className="th">Work order</th><th className="th">Type</th><th className="th">Priority</th>
                  <th className="th">Status</th><th className="th">Scheduled</th><th className="th">Completed</th>
                  <th className="th text-right">Hours</th><th className="th text-right">Cost</th>
                </tr></thead>
                <tbody>
                  {detail.maintenance.map((task) => (
                    <tr key={task.id} className="row-hover">
                      <td className="td">
                        <span className="text-[13px]">{task.title}</span>
                        {task.parts_replaced?.length > 0 && (
                          <span className="block text-[10px] text-muted">parts: {task.parts_replaced.map((p) => p.name).join(', ')}</span>
                        )}
                      </td>
                      <td className="td text-xs text-muted">{titleize(task.task_type)}</td>
                      <td className="td"><Badge tone={task.priority === 'critical' ? 'crit' : task.priority === 'high' ? 'warn' : 'muted'}>{titleize(task.priority)}</Badge></td>
                      <td className="td"><StatusBadge status={task.status} /></td>
                      <td className="td text-xs text-muted">{dateOnly(task.scheduled_for)}</td>
                      <td className="td text-xs text-muted">{dateOnly(task.completed_at)}</td>
                      <td className="td metric text-right text-xs">{task.actual_hours ?? '—'}</td>
                      <td className="td metric text-right text-xs">{task.actual_cost ?? task.estimated_cost}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'alerts' && (
        <Card pad={false}>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="h2">Alert history</h2>
              <p className="muted mt-0.5 text-xs">Generated by rule evaluation over this asset's telemetry.</p>
            </div>
            <Link to="/alerts" className="btn-ghost btn-sm">Alert centre</Link>
          </div>
          {detail.alerts.length === 0 ? (
            <EmptyState title="No alerts for this asset" description="No rule has fired within the retained alert history." icon={<CheckCircle2 size={18} />} />
          ) : (
            <ul className="divide-y divide-line">
              {detail.alerts.map((alert) => (
                <li key={alert.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={alert.severity === 'critical' ? 'crit' : alert.severity === 'warning' ? 'warn' : 'muted'}>{alert.severity}</Badge>
                    <StatusBadge status={alert.status} />
                    <span className="text-[12.5px] font-medium">{alert.title}</span>
                    <span className="ml-auto text-[10.5px] text-muted">{relativeTime(alert.detected_at)}</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-muted"><span className="text-ink/70">Likely cause:</span> {alert.possible_cause}</p>
                  <p className="text-[11.5px] text-muted"><span className="text-ink/70">Action:</span> {alert.recommended_action}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <WorkOrderModal open={showOrder} onClose={() => setShowOrder(false)} machine={m} analysis={a}
        onCreated={() => { setShowOrder(false); void loadDetail() }} />
    </div>
  )
}

function HealthGauge({ score, risk }: { score: number; risk: string }) {
  const radius = 62
  const circumference = Math.PI * radius
  const pctValue = Math.max(0, Math.min(100, score)) / 100
  const color = score >= 75 ? '#16A34A' : score >= 55 ? '#F59E0B' : '#DC2626'
  return (
    <div className="relative mt-3 h-[92px] w-[164px]">
      <svg viewBox="0 0 160 92" className="h-full w-full">
        <path d="M12 80 A68 68 0 0 1 148 80" fill="none" stroke="rgb(var(--c-line))" strokeWidth="11" strokeLinecap="round" />
        <path d="M12 80 A68 68 0 0 1 148 80" fill="none" stroke={color} strokeWidth="11" strokeLinecap="round"
          strokeDasharray={`${circumference * pctValue} ${circumference}`} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
        <span className="metric text-[34px] font-semibold leading-none" style={{ color }}>{score.toFixed(0)}</span>
        <span className="mt-1 text-[10px] uppercase tracking-widest text-muted">{risk} risk</span>
      </div>
    </div>
  )
}

function WorkOrderModal({ open, onClose, machine, analysis, onCreated }: {
  open: boolean; onClose: () => void; machine: Machine; analysis: Analysis; onCreated: () => void
}) {
  const [technicians, setTechnicians] = useState<{ id: number; name: string; role: string }[]>([])
  const [form, setForm] = useState({
    title: `Predictive intervention — ${analysis.recommendation.suggested_parts[0] ?? 'inspection'}`,
    task_type: 'predictive', priority: analysis.risk_level === 'critical' ? 'critical' : analysis.risk_level === 'high' ? 'high' : 'medium',
    assigned_to: '', scheduled_for: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    estimated_hours: '4', estimated_cost: '12000', notes: analysis.recommendation.rationale,
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    api.get<{ id: number; name: string; role: string }[]>('/maintenance/technicians')
      .then(setTechnicians).catch(() => setTechnicians([]))
  }, [open])

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await api.post('/maintenance', {
        machine_id: machine.id,
        title: form.title,
        task_type: form.task_type,
        priority: form.priority,
        assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
        scheduled_for: form.scheduled_for ? new Date(form.scheduled_for).toISOString() : null,
        estimated_hours: Number(form.estimated_hours),
        estimated_cost: Number(form.estimated_cost),
        notes: form.notes,
      })
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the work order')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create work order" subtitle={`${machine.tag} · health ${analysis.health_score}/100`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} disabled={busy}>{busy ? 'Creating…' : 'Create work order'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Title"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field></div>
        <Field label="Type">
          <select className="input" value={form.task_type} onChange={(e) => setForm({ ...form, task_type: e.target.value })}>
            {['predictive', 'preventive', 'corrective', 'inspection'].map((t) => <option key={t} value={t}>{titleize(t)}</option>)}
          </select>
        </Field>
        <Field label="Priority">
          <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {['low', 'medium', 'high', 'critical'].map((p) => <option key={p} value={p}>{titleize(p)}</option>)}
          </select>
        </Field>
        <Field label="Assign to" hint="Leave empty to keep the task pending">
          <select className="input" value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}>
            <option value="">Unassigned</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.role}</option>)}
          </select>
        </Field>
        <Field label="Scheduled for"><input type="datetime-local" className="input" value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} /></Field>
        <Field label="Estimated hours"><input type="number" step="0.5" min="0.5" className="input" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} /></Field>
        <Field label="Estimated cost (ETB)"><input type="number" min="0" className="input" value={form.estimated_cost} onChange={(e) => setForm({ ...form, estimated_cost: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Notes / rationale"><textarea rows={3} className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></div>
        {error && <div className="sm:col-span-2"><Callout tone="crit">{error}</Callout></div>}
      </div>
    </Modal>
  )
}
