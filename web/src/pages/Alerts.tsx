import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, ArrowRight, BellRing, CheckCircle2, ClipboardPlus, Filter, Info, Search,
  ShieldAlert, Siren,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Alert } from '../lib/types'
import {
  Badge, Button, Callout, Card, EmptyState, Field, Modal, PageHeader, SeverityBadge,
  Skeleton, StatusBadge, Tabs,
} from '../components/ui'
import { dateTime, relativeTime, titleize } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface AlertSummary {
  by_status: Record<string, number>
  by_severity: Record<string, number>
  active_by_severity: Record<string, number>
  active_total: number
}

type StatusFilter = 'active' | 'open' | 'acknowledged' | 'investigating' | 'resolved' | 'closed' | 'all'

export default function Alerts() {
  const { can } = useAuth()
  const { refreshKey, refresh } = useApp()
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [summary, setSummary] = useState<AlertSummary | null>(null)
  const [status, setStatus] = useState<StatusFilter>('active')
  const [severity, setSeverity] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Alert | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [list, stats] = await Promise.all([
        api.get<{ alerts: Alert[]; count: number }>(`/alerts?status=${status}&severity=${severity}&days=120&limit=300`),
        api.get<AlertSummary>('/alerts/summary'),
      ])
      setAlerts(list.alerts)
      setSummary(stats)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load alerts')
    } finally {
      setLoading(false)
    }
  }, [status, severity])

  useEffect(() => { void load() }, [load, refreshKey])

  const filtered = alerts.filter((alert) => {
    if (!query) return true
    const q = query.toLowerCase()
    return [alert.title, alert.machine_tag, alert.machine_name, alert.rule_id, alert.description]
      .some((value) => value?.toLowerCase().includes(q))
  })

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Early warning"
        title="Alert centre"
        subtitle="Deduplicated conditions raised by the analytical rules. Acknowledge, investigate, resolve and escalate into work orders — every transition is written to the audit log."
        actions={<Button variant="ghost" size="sm" onClick={() => { void load(); refresh() }}>Refresh queue</Button>}
      />

      {error && <Callout tone="crit">{error}</Callout>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3">
          <span className="rounded-lg border border-crit/30 bg-crit/10 p-2 text-crit"><Siren size={17} /></span>
          <div><p className="label">Critical</p><p className="metric text-lg">{summary?.active_by_severity.critical ?? 0}</p></div>
        </Card>
        <Card className="flex items-center gap-3">
          <span className="rounded-lg border border-warn/30 bg-warn/10 p-2 text-warn"><AlertTriangle size={17} /></span>
          <div><p className="label">Warning</p><p className="metric text-lg">{summary?.active_by_severity.warning ?? 0}</p></div>
        </Card>
        <Card className="flex items-center gap-3">
          <span className="rounded-lg border border-line bg-raised p-2 text-muted"><Info size={17} /></span>
          <div><p className="label">Informational</p><p className="metric text-lg">{summary?.active_by_severity.info ?? 0}</p></div>
        </Card>
        <Card className="flex items-center gap-3">
          <span className="rounded-lg border border-ok/30 bg-ok/10 p-2 text-ok"><CheckCircle2 size={17} /></span>
          <div><p className="label">Resolved / closed</p><p className="metric text-lg">{(summary?.by_status.resolved ?? 0) + (summary?.by_status.closed ?? 0)}</p></div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Filter size={14} className="text-muted" />
            <Tabs
              value={status}
              onChange={(value) => setStatus(value as StatusFilter)}
              tabs={[
                { id: 'active', label: 'Active', count: summary?.active_total },
                { id: 'open', label: 'Open' },
                { id: 'acknowledged', label: 'Acknowledged' },
                { id: 'investigating', label: 'Investigating' },
                { id: 'resolved', label: 'Resolved' },
                { id: 'all', label: 'All' },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="input w-auto py-1.5 text-xs" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input w-48 py-1.5 pl-8 text-xs" placeholder="Asset or keyword" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<BellRing size={20} />} title="No alerts in this view"
            description="Either the fleet is within its configured bands, or this filter excludes the current queue." />
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {filtered.map((alert) => (
              <li key={alert.id}>
                <button onClick={() => setSelected(alert)}
                  className="flex w-full flex-col gap-2 px-1 py-3 text-left transition-colors hover:bg-raised/50 sm:flex-row sm:items-center">
                  <span className={`hidden h-8 w-1 shrink-0 rounded-full sm:block ${alert.severity === 'critical' ? 'bg-crit' : alert.severity === 'warning' ? 'bg-warn' : 'bg-line'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium">{alert.title}</span>
                      <SeverityBadge severity={alert.severity} />
                      <StatusBadge status={alert.status} />
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-muted">{alert.description}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[10.5px] text-muted">
                      <span className="font-mono text-ink/70">{alert.machine_tag}</span>
                      <span>· {alert.machine_name}</span>
                      <span>· {alert.factory}</span>
                      <span>· detected {relativeTime(alert.detected_at)}</span>
                      <span>· rule {alert.rule_id}</span>
                    </p>
                  </div>
                  <ArrowRight size={14} className="hidden shrink-0 text-muted sm:block" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <AlertDetail alert={selected} onClose={() => setSelected(null)} onChanged={() => { void load(); refresh() }}
        canAct={can('admin', 'manager', 'engineer', 'technician')} />
    </div>
  )
}

function AlertDetail({ alert, onClose, onChanged, canAct }: {
  alert: Alert | null; onClose: () => void; onChanged: () => void; canAct: boolean
}) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [workOrder, setWorkOrder] = useState<number | null>(null)

  useEffect(() => { setNote(''); setError(null); setWorkOrder(null) }, [alert?.id])

  if (!alert) return null

  async function act(action: 'acknowledge' | 'investigate' | 'resolve' | 'close') {
    if (!alert) return
    setBusy(true)
    setError(null)
    try {
      await api.post(`/alerts/${alert.id}/${action}`, { note })
      onChanged()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  async function createOrder() {
    if (!alert) return
    setBusy(true)
    setError(null)
    try {
      const result = await api.post<{ task_id: number }>(`/alerts/${alert.id}/work-order`)
      setWorkOrder(result.task_id)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create work order')
    } finally {
      setBusy(false)
    }
  }

  const isTerminal = alert.status === 'resolved' || alert.status === 'closed'

  return (
    <Modal open={!!alert} onClose={onClose} title={alert.title}
      subtitle={`${alert.machine_tag} · ${alert.machine_name} · detected ${dateTime(alert.detected_at)}`}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Link to={`/machines/${alert.machine_id}`} className="btn-ghost btn-sm">Open machine profile</Link>
          <div className="flex flex-wrap gap-2">
            {canAct && alert.status === 'open' && (
              <Button size="sm" variant="ghost" onClick={() => act('acknowledge')} disabled={busy}>Acknowledge</Button>
            )}
            {canAct && ['open', 'acknowledged'].includes(alert.status) && (
              <Button size="sm" variant="ghost" onClick={() => act('investigate')} disabled={busy}>Start investigation</Button>
            )}
            {canAct && !isTerminal && (
              <Button size="sm" onClick={() => act('resolve')} disabled={busy}>Resolve</Button>
            )}
            {canAct && alert.status === 'resolved' && (
              <Button size="sm" variant="ghost" onClick={() => act('close')} disabled={busy}>Close</Button>
            )}
            {canAct && <Button size="sm" variant="subtle" onClick={createOrder} disabled={busy}><ClipboardPlus size={13} /> Work order</Button>}
          </div>
        </div>
      }>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={alert.severity} />
          <StatusBadge status={alert.status} />
          <Badge tone="muted">rule {alert.rule_id}</Badge>
          <Badge tone="muted">{alert.factory}</Badge>
        </div>

        <div>
          <p className="label mb-1">Observation</p>
          <p className="text-[12.5px] leading-relaxed">{alert.description}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-raised/30 p-3">
            <p className="label mb-1">Possible cause</p>
            <p className="text-[12px] leading-relaxed text-muted">{alert.possible_cause || '—'}</p>
          </div>
          <div className="rounded-lg border border-cyan/20 bg-cyan/5 p-3">
            <p className="label mb-1 text-cyan">Recommended action</p>
            <p className="text-[12px] leading-relaxed text-muted">{alert.recommended_action || '—'}</p>
          </div>
        </div>

        {(alert.acknowledged_at || alert.resolved_at || alert.resolution_note) && (
          <div className="rounded-lg border border-line p-3 text-[11.5px] text-muted">
            {alert.acknowledged_at && <p>Acknowledged {relativeTime(alert.acknowledged_at)}</p>}
            {alert.resolved_at && <p>Resolved {relativeTime(alert.resolved_at)}</p>}
            {alert.resolution_note && <p className="mt-1"><span className="text-ink/70">Resolution note:</span> {alert.resolution_note}</p>}
          </div>
        )}

        {workOrder && (
          <Callout tone="ok" title={`Work order #${workOrder} created`}>
            The task is pending in the maintenance board with the alert linked for traceability.
          </Callout>
        )}

        {canAct && !isTerminal && (
          <Field label="Investigation / resolution note" hint="Required to resolve. Recorded permanently in the audit trail.">
            <textarea rows={3} className="input" value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Confirmed bearing noise with a stethoscope; scheduled replacement for the next planned stop." />
          </Field>
        )}
        {error && <Callout tone="crit">{error}</Callout>}
        <p className="text-[10.5px] leading-relaxed text-muted">
          <ShieldAlert size={11} className="mr-1 inline" />
          Alerts describe observed deviation, not confirmed failure. Physical inspection remains the engineering authority.
        </p>
      </div>
    </Modal>
  )
}
