import { Fragment, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Brain, ChevronDown, ChevronRight, Cpu, Info, Play, ShieldAlert, Sigma, Waves } from 'lucide-react'
import { api } from '../lib/api'
import type { Analysis, Risk } from '../lib/types'
import {
  Badge, Callout, Card, DataModeBadge, EmptyState, HealthBar, PageHeader, RiskBadge, Skeleton, StatCard,
} from '../components/ui'
import { PALETTE, RiskDonut, SeverityBars } from '../components/charts'
import { num, relativeTime } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface FleetAnalytics {
  generated_at: string
  data_mode: 'demo' | 'live'
  model_version: string
  machines: (Analysis & {
    tag: string; name: string; category: string; factory: string; criticality: number; status: string
  })[]
  distribution: Record<string, number>
  average_health: number
  average_confidence: number
  anomaly_methods: string[]
  sensor_anomaly_counts: { label: string; count: number }[]
  highest_anomaly: { machine_id: number; tag: string; name: string; anomaly_score: number; health_score: number; risk_level: string }[]
}

interface ModelCard {
  model_version: string
  type: string
  window_readings: number
  trend_window_readings: number
  anomaly_contamination: number
  sklearn_available: boolean
  risk_bands: { level: string; min_health: number }[]
  sensors: { key: string; label: string; unit: string; weight: number; adverse_direction: string }[]
  pipeline: string[]
  limitations: string[]
  upgrade_path: string
}

export default function Analytics() {
  const { can } = useAuth()
  const { refreshKey, refresh, mode } = useApp()
  const [data, setData] = useState<FleetAnalytics | null>(null)
  const [model, setModel] = useState<ModelCard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [fleet, card] = await Promise.all([
        api.get<FleetAnalytics>('/analytics/fleet'),
        api.get<ModelCard>('/analytics/model'),
      ])
      setData(fleet)
      setModel(card)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load, refreshKey])

  async function run() {
    setRunning(true)
    try {
      await api.post('/analytics/run')
      await load()
      refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model run failed')
    } finally {
      setRunning(false)
    }
  }

  if (loading) {
    return <div className="space-y-4"><Skeleton className="h-9 w-72" /><div className="grid gap-4 sm:grid-cols-4">{[0,1,2,3].map(i => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-80" /></div>
  }
  if (!data || !model) return <Callout tone="crit">{error ?? 'Analytics unavailable'}</Callout>

  const distribution = Object.entries(data.distribution).map(([risk, count]) => ({
    risk, count, band: risk[0].toUpperCase() + risk.slice(1),
  }))
  const top = data.machines.slice(0, 6)

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Predictive analytics engine"
        title="Model transparency & fleet inference"
        subtitle="Every score on this page is produced by the baseline analytical model and decomposes into named factors. No output is random or hand-tuned per asset."
        actions={
          <>
            <DataModeBadge mode={data.data_mode} />
            <Badge tone="muted"><Cpu size={12} /> {data.model_version}</Badge>
            {can('admin', 'engineer') && (
              <button onClick={run} disabled={running} className="btn-primary btn-sm">
                <Play size={12} /> {running ? 'Running…' : 'Run fleet analysis'}
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assets assessed" value={num(data.machines.length)} icon={<Sigma size={15} />}
          hint={`Mean health ${data.average_health.toFixed(1)} / 100`} />
        <StatCard label="High + critical risk" value={num(data.distribution.high + data.distribution.critical)} tone="crit" icon={<ShieldAlert size={15} />}
          hint={`${data.distribution.critical} critical · ${data.distribution.high} high`} />
        <StatCard label="Mean evidence confidence" value={`${Math.round(data.average_confidence * 100)}%`} tone="cyan" icon={<Brain size={15} />}
          hint="Data sufficiency + statistical/model agreement (not P(failure))" />
        <StatCard label="Anomaly detector" value={data.anomaly_methods.includes('isolation_forest') ? 'Isolation Forest' : 'Statistical'} tone="brand" icon={<Waves size={15} />}
          hint={`${model.window_readings}-sample window · contamination ${model.anomaly_contamination}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card pad={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <div>
              <h2 className="h2">Ranked assessments</h2>
              <p className="muted mt-0.5 text-xs">Expand a row to inspect the factor-level explanation and recommendation.</p>
            </div>
            <span className="text-[10.5px] text-muted">assessed {relativeTime(data.generated_at)}</span>
          </div>
          <div className="table-wrap">
            <table className="w-full border-collapse">
              <thead><tr className="bg-raised/50">
                <th className="th">Asset</th><th className="th">Health</th><th className="th">Risk</th>
                <th className="th">Anomaly</th><th className="th text-right">Conf.</th><th className="th" />
              </tr></thead>
              <tbody>
                {data.machines.map((row) => (
                  <Fragment key={row.machine_id}>
                    <tr className="row-hover cursor-pointer" onClick={() => setExpanded(expanded === row.machine_id ? null : row.machine_id)}>
                      <td className="td">
                        <span className="font-mono text-[11px] text-muted">{row.tag}</span>
                        <span className="block text-[13px] font-medium">{row.name}</span>
                      </td>
                      <td className="td"><HealthBar score={row.health_score} /></td>
                      <td className="td"><RiskBadge level={row.risk_level as Risk} /></td>
                      <td className="td metric text-xs">{row.anomaly_score.toFixed(2)}</td>
                      <td className="td metric text-right text-xs">{Math.round(row.confidence * 100)}%</td>
                      <td className="td text-right text-muted">
                        {expanded === row.machine_id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </td>
                    </tr>
                    {expanded === row.machine_id && (
                      <tr className="bg-raised/40">
                        <td colSpan={6} className="px-5 py-4">
                          <div className="grid gap-4 lg:grid-cols-2">
                            <div>
                              <p className="label mb-1.5">Why this score</p>
                              {row.factors.length === 0 ? (
                                <p className="text-[12px] text-muted">No channel is materially outside the learned baseline.</p>
                              ) : (
                                <ul className="space-y-1.5">
                                  {row.factors.map((factor) => (
                                    <li key={`${factor.sensor}-${factor.label}`} className="rounded border border-line bg-panel px-2.5 py-2">
                                      <div className="flex items-center justify-between text-[11.5px]">
                                        <span className="font-medium">{factor.label}</span>
                                        <span className="metric text-muted">{factor.z_score > 0 ? '+' : ''}{factor.z_score}σ · {factor.deviation}%</span>
                                      </div>
                                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">{factor.narrative}</p>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <p className="mt-2 text-[10.5px] text-muted">
                                Evidence confidence {Math.round(row.confidence * 100)}% ({row.confidence_label}) · {row.readings_used} readings ·
                                model {row.model_version}
                              </p>
                            </div>
                            <div className="space-y-2">
                              <p className="label">Recommended action</p>
                              <p className="text-[12px] leading-relaxed">{row.recommendation.urgency}: {row.recommendation.actions[0]}</p>
                              <p className="text-[11px] leading-relaxed text-muted">{row.recommendation.rationale}</p>
                              <Link to={`/machines/${row.machine_id}`} className="btn-ghost btn-sm mt-1">Open machine profile</Link>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="h2 mb-1">Risk distribution</h2>
            <p className="muted mb-2 text-xs">Derived from the current assessment of every asset.</p>
            <RiskDonut data={distribution} />
          </Card>
          <Card>
            <h2 className="h2 mb-3">Abnormal channels</h2>
            {data.sensor_anomaly_counts.length === 0 ? (
              <p className="text-xs text-muted">No channel is currently flagged.</p>
            ) : (
              <>
                <SeverityBars data={data.sensor_anomaly_counts.slice(0, 5).map((s, index) => ({
                  label: s.label, value: s.count,
                  color: [PALETTE.crit, PALETTE.warn, PALETTE.brand, PALETTE.cyan, PALETTE.violet][index % 5],
                }))} />
                <p className="mt-2 text-[10.5px] text-muted">Count of assets where the channel contributes a deviation ≥ 12%.</p>
              </>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Card>
          <h2 className="h2 mb-1">Highest multivariate anomaly</h2>
          <p className="muted mb-3 text-xs">
            Isolation Forest scores the recent operating window across all channels. It can flag a machine whose
            individual readings all look acceptable — inspect before acting.
          </p>
          {data.highest_anomaly.length === 0 ? <EmptyState title="No anomaly data" /> : (
            <div className="space-y-2">
              {data.highest_anomaly.map((row) => (
                <Link key={row.machine_id} to={`/machines/${row.machine_id}`}
                  className="flex items-center gap-3 rounded-lg border border-line bg-raised/30 px-3 py-2 transition-colors hover:border-cyan/30">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium">{row.name}</p>
                    <p className="font-mono text-[10px] text-muted">{row.tag}</p>
                  </div>
                  <div className="w-24">
                    <div className="h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full bg-cyan" style={{ width: `${Math.max(3, row.anomaly_score * 100)}%` }} />
                    </div>
                  </div>
                  <span className="metric w-10 text-right text-xs">{row.anomaly_score.toFixed(2)}</span>
                  <RiskBadge level={row.risk_level as Risk} />
                </Link>
              ))}
            </div>
          )}

          {top[0] && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="label mb-1.5">Lowest-health asset · {top[0].tag}</p>
              <p className="text-[11.5px] leading-relaxed text-muted">{top[0].summary}</p>
              <Link to={`/machines/${top[0].machine_id}`} className="btn-ghost btn-sm mt-2">Inspect the evidence</Link>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-start justify-between">
            <div>
              <h2 className="h2">Model card</h2>
              <p className="muted mt-0.5 text-xs">{model.type}</p>
            </div>
            <Badge tone="brand">{model.model_version}</Badge>
          </div>
          <p className="label mb-1.5">Pipeline</p>
          <ol className="space-y-1.5">
            {model.pipeline.map((step, index) => (
              <li key={step} className="flex gap-2 text-[11.5px] leading-relaxed text-muted">
                <span className="metric shrink-0 text-[10px] text-cyan">{String(index + 1).padStart(2, '0')}</span>{step}
              </li>
            ))}
          </ol>
          <p className="label mb-1.5 mt-4">Sensor weights</p>
          <div className="space-y-1.5">
            {model.sensors.map((sensor) => (
              <div key={sensor.key} className="flex items-center gap-2">
                <span className="w-28 shrink-0 text-[11px] text-muted">{sensor.label}</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full bg-brand" style={{ width: `${sensor.weight * 300}%` }} />
                </div>
                <span className="metric w-9 text-right text-[10px] text-muted">{(sensor.weight * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>
          <Callout tone="warn" icon={<Info size={14} />} title="Documented limitations" >
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {model.limitations.map((limit) => <li key={limit}>{limit}</li>)}
            </ul>
          </Callout>
          <p className="mt-3 text-[10.5px] leading-relaxed text-muted"><span className="text-ink/70">Upgrade path:</span> {model.upgrade_path}</p>
        </Card>
      </div>

      {mode === 'demo' && (
        <Callout tone="warn" title="Interpretation warning">
          These predictions are computed on simulated telemetry. They demonstrate the analytical pipeline and the
          alerting logic; they are not evidence about any real EEG machine.
        </Callout>
      )}
    </div>
  )
}
