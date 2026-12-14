import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Filter, Plus, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import type { Factory, Machine } from '../lib/types'
import {
  Badge, Button, Callout, Card, EmptyState, Field, HealthBar, Modal, PageHeader, RiskBadge,
  Skeleton, StatusBadge,
} from '../components/ui'
import { num, relativeTime } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface MachineList { machines: Machine[]; categories: string[]; counts: { total: number; by_risk: Record<string, number> } }

const STATUS_OPTIONS = ['running', 'idle', 'maintenance', 'fault', 'offline']
const RISK_OPTIONS = ['critical', 'high', 'medium', 'low']

export default function Machines() {
  const { can } = useAuth()
  const { refreshKey, refresh } = useApp()
  const [data, setData] = useState<MachineList | null>(null)
  const [factories, setFactories] = useState<Factory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({ factory_id: '', category: '', status: '', risk: '', q: '', sort: 'risk' })
  const [showForm, setShowForm] = useState(false)
  const [showFilters, setShowFilters] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value) })
      const [machines, factoryList] = await Promise.all([
        api.get<MachineList>(`/machines?${params.toString()}`),
        api.get<Factory[]>('/factories'),
      ])
      setData(machines)
      setFactories(factoryList)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load machines')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => { void load() }, [load, refreshKey])

  const activeFilterCount = useMemo(
    () => Object.entries(filters).filter(([key, value]) => value && key !== 'sort').length,
    [filters],
  )

  function update(key: keyof typeof filters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Condition monitoring"
        title="Machine fleet"
        subtitle="Every registered asset with its latest model assessment, operating state and primary risk driver."
        actions={
          <>
            <button onClick={() => setShowFilters((v) => !v)} className="btn-ghost btn-sm">
              <Filter size={13} /> Filters {activeFilterCount > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] text-white">{activeFilterCount}</span>}
            </button>
            {can('admin', 'engineer', 'manager') && (
              <button onClick={() => setShowForm(true)} className="btn-primary btn-sm"><Plus size={13} /> Register machine</button>
            )}
          </>
        }
      />

      {error && <Callout tone="crit">{error}</Callout>}

      <Card>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={filters.q} onChange={(e) => update('q', e.target.value)}
                placeholder="Search by tag, name or category…" className="input pl-9" />
            </div>
            <select value={filters.sort} onChange={(e) => update('sort', e.target.value)} className="input sm:w-48">
              <option value="risk">Sort: risk first</option>
              <option value="health">Sort: lowest health</option>
              <option value="name">Sort: name</option>
            </select>
          </div>

          {showFilters && (
            <div className="grid gap-2 rounded-lg border border-line bg-raised/40 p-3 sm:grid-cols-2 lg:grid-cols-4 animate-fade-up">
              <select value={filters.factory_id} onChange={(e) => update('factory_id', e.target.value)} className="input">
                <option value="">All plants</option>
                {factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={filters.category} onChange={(e) => update('category', e.target.value)} className="input">
                <option value="">All categories</option>
                {(data?.categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={filters.status} onChange={(e) => update('status', e.target.value)} className="input">
                <option value="">Any operating status</option>
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <div className="flex gap-2">
                <select value={filters.risk} onChange={(e) => update('risk', e.target.value)} className="input">
                  <option value="">Any risk</option>
                  {RISK_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                {activeFilterCount > 0 && (
                  <button onClick={() => setFilters({ factory_id: '', category: '', status: '', risk: '', q: '', sort: 'risk' })}
                    className="btn-ghost btn-sm shrink-0" title="Clear filters"><X size={14} /></button>
                )}
              </div>
            </div>
          )}

          {data && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span>{data.counts.total} assets</span>
              {RISK_OPTIONS.map((risk) => (
                <Badge key={risk} tone={risk === 'low' ? 'ok' : risk === 'medium' ? 'warn' : 'crit'}>
                  {data.counts.by_risk[risk] ?? 0} {risk}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card pad={false}>
        {loading ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}</div>
        ) : !data || data.machines.length === 0 ? (
          <EmptyState title="No assets match these filters" description="Clear the filters or register a new machine to start monitoring."
            action={<button onClick={() => setFilters({ factory_id: '', category: '', status: '', risk: '', q: '', sort: 'risk' })} className="btn-ghost btn-sm">Clear filters</button>} />
        ) : (
          <div className="table-wrap">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-raised/50">
                  <th className="th">Asset</th>
                  <th className="th">Plant / line</th>
                  <th className="th">Status</th>
                  <th className="th">Health</th>
                  <th className="th">Risk</th>
                  <th className="th">Primary factor</th>
                  <th className="th text-right">Op. hours</th>
                  <th className="th">Assessed</th>
                  <th className="th" />
                </tr>
              </thead>
              <tbody>
                {data.machines.map((machine) => (
                  <tr key={machine.id} className="row-hover">
                    <td className="td">
                      <Link to={`/machines/${machine.id}`} className="block">
                        <span className="font-mono text-[11px] text-muted">{machine.tag}</span>
                        <span className="block text-[13px] font-medium">{machine.name}</span>
                        <span className="block text-[10.5px] text-muted">{machine.category}</span>
                      </Link>
                    </td>
                    <td className="td text-xs text-muted">
                      {machine.factory}
                      <span className="block text-[10.5px]">{machine.line}</span>
                    </td>
                    <td className="td"><StatusBadge status={machine.status} /></td>
                    <td className="td"><HealthBar score={machine.health_score} /></td>
                    <td className="td"><RiskBadge level={machine.risk_level} /></td>
                    <td className="td max-w-[190px] truncate text-xs text-muted">{machine.primary_factor}</td>
                    <td className="td metric text-right text-xs">{num(machine.operating_hours)}</td>
                    <td className="td text-[10.5px] text-muted">{relativeTime(machine.assessed_at)}</td>
                    <td className="td text-right">
                      <Link to={`/machines/${machine.id}`} className="btn-ghost btn-sm" aria-label={`Open ${machine.tag}`}>
                        <ArrowUpRight size={13} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <RegisterMachine open={showForm} onClose={() => setShowForm(false)} factories={factories}
        onCreated={() => { setShowForm(false); refresh() }} />
    </div>
  )
}

function RegisterMachine({ open, onClose, factories, onCreated }: {
  open: boolean; onClose: () => void; factories: Factory[]; onCreated: () => void
}) {
  const [form, setForm] = useState({
    tag: '', name: '', category: 'CNC Machining Center', factory_id: '', line: 'Main',
    manufacturer: '', model: '', serial_number: '', installed_at: '', criticality: '3',
    vibration_warn: '4.5', vibration_crit: '7.1', temperature_warn: '70', temperature_crit: '85',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function set(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.post('/machines', {
        tag: form.tag, name: form.name, category: form.category, factory_id: Number(form.factory_id),
        line: form.line, manufacturer: form.manufacturer || '—', model: form.model || '—',
        serial_number: form.serial_number || '—', installed_at: new Date(form.installed_at).toISOString(),
        criticality: Number(form.criticality), status: 'running',
        limits: {
          vibration: { warn: Number(form.vibration_warn), crit: Number(form.vibration_crit) },
          temperature: { warn: Number(form.temperature_warn), crit: Number(form.temperature_crit) },
        },
      })
      onCreated()
      setForm({ ...form, tag: '', name: '', serial_number: '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Register industrial asset" width="max-w-2xl"
      subtitle="Thresholds are per-machine; confirm real values from the OEM manual before production use."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} disabled={busy}>{busy ? 'Registering…' : 'Register machine'}</Button></>}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Asset tag"><input required className="input" value={form.tag} onChange={(e) => set('tag', e.target.value)} placeholder="EEG-KLT-CNC-017" /></Field>
        <Field label="Machine name"><input required className="input" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="CNC Vertical Machining Center 5" /></Field>
        <Field label="Category">
          <select className="input" value={form.category} onChange={(e) => set('category', e.target.value)}>
            {['CNC Machining Center', 'Hydraulic Press', 'Air Compressor', 'Injection Molding Machine', 'Industrial Conveyor',
              'Cooling / Process Pump', 'Welding Cell', 'Lathe', 'Gearbox / Drive Unit', 'Diesel Generator'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Factory">
          <select required className="input" value={form.factory_id} onChange={(e) => set('factory_id', e.target.value)}>
            <option value="">Select plant</option>
            {factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        <Field label="Line / area"><input className="input" value={form.line} onChange={(e) => set('line', e.target.value)} /></Field>
        <Field label="Installation date"><input required type="date" className="input" value={form.installed_at} onChange={(e) => set('installed_at', e.target.value)} /></Field>
        <Field label="Manufacturer"><input className="input" value={form.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
        <Field label="Model"><input className="input" value={form.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label="Serial number"><input className="input" value={form.serial_number} onChange={(e) => set('serial_number', e.target.value)} /></Field>
        <Field label="Criticality (1–5)" hint="5 = production-critical asset">
          <input type="number" min={1} max={5} className="input" value={form.criticality} onChange={(e) => set('criticality', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <p className="label mb-2">Sensor limits</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Vibration warn (mm/s)"><input type="number" step="0.1" className="input" value={form.vibration_warn} onChange={(e) => set('vibration_warn', e.target.value)} /></Field>
            <Field label="Vibration critical"><input type="number" step="0.1" className="input" value={form.vibration_crit} onChange={(e) => set('vibration_crit', e.target.value)} /></Field>
            <Field label="Temp. warn (°C)"><input type="number" step="1" className="input" value={form.temperature_warn} onChange={(e) => set('temperature_warn', e.target.value)} /></Field>
            <Field label="Temp. critical"><input type="number" step="1" className="input" value={form.temperature_crit} onChange={(e) => set('temperature_crit', e.target.value)} /></Field>
          </div>
        </div>
        {error && <div className="sm:col-span-2"><Callout tone="crit">{error}</Callout></div>}
      </form>
    </Modal>
  )
}
