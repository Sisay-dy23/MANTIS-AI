import { useCallback, useEffect, useState } from 'react'
import {
  ArrowDownToLine, BarChart3, Calculator, Coins, FileSpreadsheet, Info, Printer, TrendingUp, Wrench,
} from 'lucide-react'
import { api } from '../lib/api'
import { Badge, Button, Callout, Card, EmptyState, Field, PageHeader, Skeleton, StatCard } from '../components/ui'
import { CostBarChart, MonthlyCostChart, SeverityBars, PALETTE } from '../components/charts'
import { money, num, titleize } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface ReportSummary {
  date_from: string
  date_to: string
  days: number
  data_mode: string
  machines_covered: number
  readings_in_period: number
  tasks_created: number
  tasks_completed: number
  corrective_tasks: number
  preventive_tasks: number
  planning_efficiency_pct: number | null
  maintenance_cost: number
  maintenance_hours: number
  alerts_total: number
  alerts_by_severity: Record<string, number>
  alerts_by_status: Record<string, number>
  cost_by_task_type: { type: string; cost: number; hours: number }[]
  cost_trend: { month: string; cost: number; count: number; hours: number }[]
  currency: string
  note: string
  roi_assumptions: Record<string, number | string>
}

interface RoiResult {
  currency: string
  annual_failures_addressed: number
  failures_converted_to_planned: number
  downtime_hours_avoided_per_year: number
  downtime_value_avoided_per_year: number
  platform_cost_per_year: number
  net_annual_value: number
  roi_pct: number
  payback_months: number | null
  basis: string
}

const RANGES = [7, 30, 90, 180, 365]

export default function Reports() {
  const { can } = useAuth()
  const { mode } = useApp()
  const [days, setDays] = useState(90)
  const [summary, setSummary] = useState<ReportSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [roi, setRoi] = useState<RoiResult | null>(null)
  const [roiForm, setRoiForm] = useState({
    machines: 24, downtime_cost_per_hour: 45000, failure_events_per_machine_year: 2.4,
    unplanned_repair_hours: 18, planned_repair_hours: 6, avoidable_share: 0.35,
    platform_cost_per_machine_month: 1500, currency: 'ETB',
  })
  const [roiBusy, setRoiBusy] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<ReportSummary>(`/reports/summary?days=${days}`)
      setSummary(data)
      setRoiForm((prev) => ({
        ...prev,
        downtime_cost_per_hour: Number(data.roi_assumptions.downtime_cost_per_hour ?? prev.downtime_cost_per_hour),
        unplanned_repair_hours: Number(data.roi_assumptions.unplanned_repair_hours ?? prev.unplanned_repair_hours),
        planned_repair_hours: Number(data.roi_assumptions.planned_repair_hours ?? prev.planned_repair_hours),
        avoidable_share: Number(data.roi_assumptions.avoidable_share ?? prev.avoidable_share),
        platform_cost_per_machine_month: Number(data.roi_assumptions.platform_cost_per_machine_month ?? prev.platform_cost_per_machine_month),
        machines: data.machines_covered || prev.machines,
      }))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports')
    } finally {
      setLoading(false)
    }
  }, [days])

  useEffect(() => { void load() }, [load])

  async function calculateRoi() {
    setRoiBusy(true)
    try {
      setRoi(await api.post<RoiResult>('/reports/roi', roiForm))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ROI calculation failed')
    } finally {
      setRoiBusy(false)
    }
  }

  async function exportCsv(kind: string) {
    setExporting(kind)
    try {
      await api.download(`/reports/export?kind=${kind}&days=${days}`, `mantis-${kind}-${days}d.csv`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setExporting(null)
    }
  }

  if (loading && !summary) {
    return <div className="space-y-4"><Skeleton className="h-9 w-72" /><div className="grid gap-4 sm:grid-cols-4">{[0,1,2,3].map(i => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-80" /></div>
  }
  if (!summary) return <Callout tone="crit">{error ?? 'Reports unavailable'}</Callout>

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Reports & business intelligence"
        title="Evidence, export and projection"
        subtitle="Filter a period, inspect aggregates, download the underlying records, then model the financial case with your own plant assumptions."
        actions={
          <>
            <select className="input w-auto py-1.5 text-xs" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {RANGES.map((range) => <option key={range} value={range}>Last {range} days</option>)}
            </select>
            <Button variant="ghost" size="sm" onClick={() => window.print()}><Printer size={13} /> Print / PDF</Button>
            <Button variant="ghost" size="sm" onClick={() => exportCsv('machines')} disabled={exporting !== null}>
              <ArrowDownToLine size={13} /> Machine CSV
            </Button>
            <Button variant="ghost" size="sm" onClick={() => exportCsv('maintenance')} disabled={exporting !== null}>
              <FileSpreadsheet size={13} /> Work-order CSV
            </Button>
          </>
        }
      />

      {error && <Callout tone="crit">{error}</Callout>}

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <Badge tone={mode === 'demo' ? 'warn' : 'ok'}>{mode === 'demo' ? 'SIMULATED DEMO DATA' : 'LIVE DATA'}</Badge>
        <span>{summary.machines_covered} assets · {num(summary.readings_in_period)} telemetry samples in period</span>
        <span className="ml-auto">window {new Date(summary.date_from).toLocaleDateString()} → {new Date(summary.date_to).toLocaleDateString()}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Recorded maintenance cost" value={money(summary.maintenance_cost, summary.currency)} icon={<Coins size={15} />}
          hint={`${num(summary.maintenance_hours, 1)} labour hours recorded`} />
        <StatCard label="Work orders created" value={summary.tasks_created} tone="brand" icon={<Wrench size={15} />}
          hint={`${summary.tasks_completed} completed · ${summary.corrective_tasks} corrective`} />
        <StatCard label="Preventive vs corrective" value={`${summary.preventive_tasks} / ${summary.corrective_tasks}`} tone="cyan" icon={<BarChart3 size={15} />}
          hint="Planning shift toward planned work is the core maintenance KPI" />
        <StatCard label="On-schedule completion" value={summary.planning_efficiency_pct == null ? '—' : `${summary.planning_efficiency_pct}%`} tone="ok" icon={<TrendingUp size={15} />}
          hint="Completed on or before the scheduled date" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <h2 className="h2 mb-1">Maintenance cost trend</h2>
          <p className="muted mb-3 text-xs">Recorded work-order value by month (actual cost where present).</p>
          {summary.cost_trend.length === 0 ? <EmptyState title="No cost records in this period" /> : (
            <MonthlyCostChart data={summary.cost_trend} currency={summary.currency} />
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => exportCsv('alerts')}><ArrowDownToLine size={12} /> Alert CSV</Button>
            <Button variant="ghost" size="sm" onClick={() => exportCsv('readings')}><ArrowDownToLine size={12} /> Telemetry CSV</Button>
          </div>
        </Card>
        <Card>
          <h2 className="h2 mb-1">Cost by task type</h2>
          <p className="muted mb-3 text-xs">Where maintenance money is actually spent.</p>
          {summary.cost_by_task_type.length === 0 ? <EmptyState title="No tasks in this period" /> : (
            <CostBarChart data={summary.cost_by_task_type.map((c) => ({ label: titleize(c.type), value: c.cost }))} currency={summary.currency} />
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <h2 className="h2 mb-1">Alert profile</h2>
          <p className="muted mb-3 text-xs">Severity mix for alerts detected in the selected period.</p>
          {summary.alerts_total === 0 ? <EmptyState title="No alerts in this period" /> : (
            <>
              <SeverityBars data={[
                { label: 'Critical', value: summary.alerts_by_severity.critical ?? 0, color: PALETTE.crit },
                { label: 'Warning', value: summary.alerts_by_severity.warning ?? 0, color: PALETTE.warn },
                { label: 'Info', value: summary.alerts_by_severity.info ?? 0, color: PALETTE.slate },
              ]} />
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(summary.alerts_by_status).map(([status, count]) => (
                  <Badge key={status} tone="muted">{titleize(status)}: {count}</Badge>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-start justify-between">
            <div>
              <h2 className="h2">Downtime & ROI projection</h2>
              <p className="muted mt-0.5 text-xs">Every input is editable and belongs to you, not to EEG.</p>
            </div>
            <Calculator size={17} className="text-brand" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Assets under monitoring">
              <input type="number" min={1} className="input" value={roiForm.machines} onChange={(e) => setRoiForm({ ...roiForm, machines: Number(e.target.value) })} />
            </Field>
            <Field label="Downtime cost / hour">
              <input type="number" min={0} className="input" value={roiForm.downtime_cost_per_hour} onChange={(e) => setRoiForm({ ...roiForm, downtime_cost_per_hour: Number(e.target.value) })} />
            </Field>
            <Field label="Failures / asset / year">
              <input type="number" step="0.1" min={0} className="input" value={roiForm.failure_events_per_machine_year} onChange={(e) => setRoiForm({ ...roiForm, failure_events_per_machine_year: Number(e.target.value) })} />
            </Field>
            <Field label="Unplanned repair hours">
              <input type="number" step="1" min={0} className="input" value={roiForm.unplanned_repair_hours} onChange={(e) => setRoiForm({ ...roiForm, unplanned_repair_hours: Number(e.target.value) })} />
            </Field>
            <Field label="Planned repair hours">
              <input type="number" step="1" min={0} className="input" value={roiForm.planned_repair_hours} onChange={(e) => setRoiForm({ ...roiForm, planned_repair_hours: Number(e.target.value) })} />
            </Field>
            <Field label="Share detectable early" hint="0–1, e.g. 0.35 = 35%">
              <input type="number" step="0.05" min={0} max={1} className="input" value={roiForm.avoidable_share} onChange={(e) => setRoiForm({ ...roiForm, avoidable_share: Number(e.target.value) })} />
            </Field>
            <Field label="Platform cost / asset / month">
              <input type="number" min={0} className="input" value={roiForm.platform_cost_per_machine_month} onChange={(e) => setRoiForm({ ...roiForm, platform_cost_per_machine_month: Number(e.target.value) })} />
            </Field>
            <div className="flex items-end">
              <Button className="w-full" onClick={() => void calculateRoi()} disabled={roiBusy}>
                {roiBusy ? 'Calculating…' : 'Calculate projection'}
              </Button>
            </div>
          </div>

          {roi && (
            <div className="mt-4 rounded-lg border border-cyan/25 bg-cyan/5 p-3">
              <div className="flex items-center justify-between">
                <p className="label text-cyan">Annualised projection</p>
                <Badge tone="warn">not measured</Badge>
              </div>
              <div className="mt-2 space-y-1.5 text-[12px]">
                {[
                  ['Failures detectable early', num(roi.failures_converted_to_planned, 1)],
                  ['Unplanned downtime hours avoided', `${num(roi.downtime_hours_avoided_per_year, 0)} h`],
                  ['Downtime value avoided', money(roi.downtime_value_avoided_per_year, roi.currency)],
                  ['Platform cost', money(roi.platform_cost_per_year, roi.currency)],
                  ['Net annual value', money(roi.net_annual_value, roi.currency)],
                  ['Indicative ROI', `${roi.roi_pct.toFixed(0)}%`],
                  ['Payback', roi.payback_months ? `${roi.payback_months.toFixed(1)} months` : '—'],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between border-b border-line/50 pb-1 last:border-0">
                    <span className="text-muted">{label}</span>
                    <span className="metric">{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">{roi.basis}</p>
            </div>
          )}
        </Card>
      </div>

      <Callout tone="brand" icon={<Info size={14} />} title="Report integrity">
        {summary.note} CSV exports contain the raw records supporting every figure above. Alerts and maintenance
        values are platform records; projections are calculated from the inputs shown and labelled as projections.
        {can('admin') && ' ROI defaults are managed in Settings.'}
      </Callout>
    </div>
  )
}
