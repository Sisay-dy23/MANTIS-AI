import { useCallback, useEffect, useState } from 'react'
import {
  Check, Copy, Database, KeyRound, Play, Plus, RefreshCw, ShieldCheck, UserCog, Users,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Factory, User } from '../lib/types'
import {
  Badge, Button, Callout, Card, DataModeBadge, EmptyState, Field, Modal, PageHeader, Skeleton,
  StatusBadge, Tabs,
} from '../components/ui'
import { dateTime, relativeTime, titleize } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface SettingsPayload {
  data_mode: 'demo' | 'live'
  roi_assumptions: Record<string, number | string>
  alert_thresholds: Record<string, number>
  demo_autoplay: boolean
  model_version: string
  analytics_window: number
  demo_interval_hours: number
  demo_days: number
  can_edit: boolean
}

interface DeviceKey {
  id: number
  name: string
  prefix: string
  factory: string
  is_active: boolean
  last_seen_at: string | null
  created_at: string
}

interface AuditRow {
  id: number
  action: string
  entity_type: string
  entity_id: string
  detail: Record<string, unknown>
  created_at: string
  user: string
}

type Tab = 'profile' | 'users' | 'keys' | 'environment' | 'audit'

export default function SettingsPage() {
  const { user, isAdmin, refresh } = useAuth()
  const { status, simulate, simulating, lastSimulation, reloadStatus } = useApp()
  const [tab, setTab] = useState<Tab>('profile')
  const [settings, setSettings] = useState<SettingsPayload | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [factories, setFactories] = useState<Factory[]>([])
  const [keys, setKeys] = useState<DeviceKey[]>([])
  const [audit, setAudit] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showUser, setShowUser] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [newKey, setNewKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [settingsData, factoryList] = await Promise.all([
        api.get<SettingsPayload>('/settings'),
        api.get<Factory[]>('/factories'),
      ])
      setSettings(settingsData)
      setFactories(factoryList)
      if (isAdmin) {
        const [userList, keyList, auditList] = await Promise.all([
          api.get<User[]>('/users'),
          api.get<DeviceKey[]>('/device-keys'),
          api.get<AuditRow[]>('/audit?limit=80'),
        ])
        setUsers(userList)
        setKeys(keyList)
        setAudit(auditList)
      }
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings')
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => { void load() }, [load])

  function flash(message: string) {
    setNotice(message)
    window.setTimeout(() => setNotice(null), 5000)
  }

  async function changeMode(mode: 'demo' | 'live') {
    try {
      await api.patch('/settings', { data_mode: mode })
      await Promise.all([load(), reloadStatus()])
      flash(`Data mode set to ${mode.toUpperCase()}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change data mode')
    }
  }

  async function saveRoi(assumptions: Record<string, number>) {
    try {
      await api.patch('/settings', { roi_assumptions: assumptions })
      await load()
      flash('Projection assumptions saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save assumptions')
    }
  }

  async function toggleUser(target: User) {
    try {
      await api.patch(`/users/${target.id}`, { is_active: !target.is_active })
      await load()
      flash(`${target.full_name} ${target.is_active ? 'deactivated' : 'reactivated'}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the user')
    }
  }

  async function revokeKey(id: number) {
    try {
      await api.post(`/device-keys/${id}/revoke`)
      await load()
      flash('Device key revoked. The gateway will be rejected on its next request.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke the key')
    }
  }

  if (loading) return <div className="space-y-4"><Skeleton className="h-9 w-64" /><Skeleton className="h-96" /></div>
  if (!settings) return <Callout tone="crit">{error ?? 'Settings unavailable'}</Callout>

  const tabs: { id: Tab; label: string }[] = [
    { id: 'profile', label: 'My account' },
    ...(isAdmin ? [{ id: 'users' as Tab, label: 'Users & roles' }, { id: 'keys' as Tab, label: 'Ingest keys' }, { id: 'environment' as Tab, label: 'Data mode & model' }, { id: 'audit' as Tab, label: 'Audit log' }] : []),
  ]

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="System configuration"
        title="Settings & access control"
        subtitle="Account security, role administration, telemetry credentials, data-mode governance and the audit trail."
        actions={<><DataModeBadge mode={settings.data_mode} /><Badge tone="muted">model {settings.model_version}</Badge></>}
      />

      {error && <Callout tone="crit">{error}</Callout>}
      {notice && <Callout tone="ok">{notice}</Callout>}

      <Tabs value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'profile' && <ProfileTab />}

      {tab === 'users' && isAdmin && (
        <Card pad={false}>
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <h2 className="h2">Users & roles</h2>
              <p className="muted mt-0.5 text-xs">Role determines API authorisation, not only what the interface shows.</p>
            </div>
            <Button size="sm" onClick={() => setShowUser(true)}><Plus size={13} /> Add user</Button>
          </div>
          <div className="table-wrap">
            <table className="w-full border-collapse">
              <thead><tr className="bg-raised/50">
                <th className="th">User</th><th className="th">Role</th><th className="th">Scope</th>
                <th className="th">Last sign-in</th><th className="th">State</th><th className="th" />
              </tr></thead>
              <tbody>
                {users.map((row) => (
                  <tr key={row.id} className="row-hover">
                    <td className="td">
                      <span className="text-[13px] font-medium">{row.full_name}</span>
                      <span className="block text-[10.5px] text-muted">{row.email}</span>
                    </td>
                    <td className="td"><Badge tone="brand">{row.role_label}</Badge></td>
                    <td className="td text-xs text-muted">{row.factory ?? 'All plants'}</td>
                    <td className="td text-xs text-muted">{row.last_login_at ? relativeTime(row.last_login_at) : 'never'}</td>
                    <td className="td"><StatusBadge status={row.is_active ? 'running' : 'offline'} /></td>
                    <td className="td text-right">
                      <Button size="sm" variant="ghost" onClick={() => void toggleUser(row)} disabled={row.id === user?.id}>
                        {row.is_active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'keys' && isAdmin && (
        <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <Card pad={false}>
            <div className="flex items-center justify-between px-5 py-4">
              <div>
                <h2 className="h2">Gateway ingest keys</h2>
                <p className="muted mt-0.5 text-xs">Each key is scoped to one factory and can only write readings for that plant's assets.</p>
              </div>
              <Button size="sm" onClick={() => setShowKey(true)}><KeyRound size={13} /> Create key</Button>
            </div>
            {keys.length === 0 ? <EmptyState title="No device keys" description="Create a key before commissioning a gateway." /> : (
              <div className="table-wrap">
                <table className="w-full border-collapse">
                  <thead><tr className="bg-raised/50">
                    <th className="th">Name</th><th className="th">Prefix</th><th className="th">Factory</th>
                    <th className="th">Last seen</th><th className="th">State</th><th className="th" />
                  </tr></thead>
                  <tbody>
                    {keys.map((key) => (
                      <tr key={key.id} className="row-hover">
                        <td className="td text-[12.5px]">{key.name}</td>
                        <td className="td font-mono text-[11px] text-muted">{key.prefix}…</td>
                        <td className="td text-xs text-muted">{key.factory}</td>
                        <td className="td text-xs text-muted">{key.last_seen_at ? relativeTime(key.last_seen_at) : 'never'}</td>
                        <td className="td"><StatusBadge status={key.is_active ? 'running' : 'offline'} /></td>
                        <td className="td text-right">
                          {key.is_active && <Button size="sm" variant="ghost" onClick={() => void revokeKey(key.id)}>Revoke</Button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="h2 mb-2">Ingest contract</h2>
            <p className="muted text-xs">A gateway only needs HTTPS, a device key and batched JSON.</p>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-bg p-3 text-[10.5px] leading-relaxed text-muted">
{`POST ${status?.ingest.path ?? '/api/ingest/readings'}
X-Device-Key: mts_live_…

{
  "readings": [{
    "machine_tag": "EEG-KLT-CNC-014",
    "recorded_at": "2026-12-14T08:00:00",
    "vibration_mm_s": 3.4,
    "temperature_c": 47.2,
    "pressure_bar": 5.6,
    "current_a": 18.4,
    "rpm": 5980
  }]
}`}
            </pre>
            <ul className="mt-3 space-y-1.5 text-[11px] leading-relaxed text-muted">
              <li>• Duplicate timestamps are skipped, so retries are safe.</li>
              <li>• Up to {status?.ingest.max_batch ?? 1000} readings per request.</li>
              <li>• Unknown or foreign-factory tags are rejected per row, never silently merged.</li>
              <li>• MQTT/OPC-UA would bridge into this same endpoint.</li>
            </ul>
            <Callout tone="warn" title="No hardware bundled">
              This software does not ship a gateway, broker or sensor. Commissioning requires on-site devices and
              electrical safety approval.
            </Callout>
          </Card>
        </div>
      )}

      {tab === 'environment' && isAdmin && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <Card>
            <h2 className="h2 mb-1">Data mode</h2>
            <p className="muted mb-3 text-xs">The mode is server state, shown on every screen. It is not a cosmetic toggle.</p>
            <div className="space-y-2">
              {(['demo', 'live'] as const).map((option) => (
                <button key={option} onClick={() => void changeMode(option)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${settings.data_mode === option ? 'border-cyan/40 bg-cyan/5' : 'border-line hover:bg-raised'}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium">{option === 'demo' ? 'DEMO — simulated fleet' : 'LIVE — authenticated ingest'}</span>
                    {settings.data_mode === option && <Check size={15} className="text-cyan" />}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">
                    {option === 'demo'
                      ? 'Telemetry generated by the deterministic simulator. Useful for evaluation and training; never presented as plant data.'
                      : 'Only readings posted through /ingest with a valid device key. Demo data already stored remains labelled as demo.'}
                  </p>
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-lg border border-line p-3">
              <p className="label mb-2">Simulation control</p>
              <Button variant="ghost" size="sm" onClick={() => void simulate()} disabled={simulating || settings.data_mode !== 'demo'}>
                <Play size={12} /> {simulating ? 'Advancing…' : 'Advance one interval'}
              </Button>
              <p className="mt-2 text-[10.5px] text-muted">{lastSimulation ?? `Generates the next ${settings.demo_interval_hours} h of telemetry and re-runs the model for every asset.`}</p>
            </div>

            <div className="mt-4 space-y-1.5 text-[11px] text-muted">
              <p className="flex justify-between"><span>Analysis window</span><span className="metric">{settings.analytics_window} readings</span></p>
              <p className="flex justify-between"><span>Demo cadence</span><span className="metric">{settings.demo_interval_hours} h</span></p>
              <p className="flex justify-between"><span>History depth</span><span className="metric">{settings.demo_days} days</span></p>
              <p className="flex justify-between"><span>Database</span><span className="metric">{status?.database ?? '—'}</span></p>
              <p className="flex justify-between"><span>Stored readings</span><span className="metric">{status?.counts.readings ?? '—'}</span></p>
            </div>
          </Card>

          <RoiAssumptions initial={settings.roi_assumptions} onSave={saveRoi} />
        </div>
      )}

      {tab === 'audit' && isAdmin && (
        <Card pad={false}>
          <div className="px-5 py-4">
            <h2 className="h2">Audit trail</h2>
            <p className="muted mt-0.5 text-xs">Authentication, ingest, model runs, alert transitions, work-order changes and settings edits.</p>
          </div>
          <div className="table-wrap">
            <table className="w-full border-collapse">
              <thead><tr className="bg-raised/50">
                <th className="th">When</th><th className="th">Actor</th><th className="th">Action</th>
                <th className="th">Entity</th><th className="th">Detail</th>
              </tr></thead>
              <tbody>
                {audit.map((row) => (
                  <tr key={row.id}>
                    <td className="td text-[11px] text-muted">{dateTime(row.created_at)}</td>
                    <td className="td text-[11.5px]">{row.user}</td>
                    <td className="td"><Badge tone="muted">{row.action}</Badge></td>
                    <td className="td text-[11px] text-muted">{row.entity_type} {row.entity_id}</td>
                    <td className="td max-w-[320px] truncate font-mono text-[10px] text-muted">{JSON.stringify(row.detail)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {showUser && <CreateUser factories={factories} onClose={() => setShowUser(false)} onCreated={() => { setShowUser(false); void load(); flash('User created.') }} />}
      {showKey && (
        <CreateKey factories={factories} onClose={() => { setShowKey(false); setNewKey(null) }} newKey={newKey}
          onCreated={(raw) => { setNewKey(raw); void load() }} />
      )}
    </div>
  )
}

function ProfileTab() {
  const { user, refresh } = useAuth()
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (form.new_password !== form.confirm) {
      setError('The new passwords do not match')
      return
    }
    setBusy(true)
    try {
      await api.post('/auth/password', { current_password: form.current_password, new_password: form.new_password })
      setForm({ current_password: '', new_password: '', confirm: '' })
      setNotice('Password updated. Existing sessions remain valid until token expiry.')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
      <Card>
        <h2 className="h2 mb-3">Account</h2>
        <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
          <div><dt className="label mb-0.5">Name</dt><dd>{user?.full_name}</dd></div>
          <div><dt className="label mb-0.5">Role</dt><dd>{user?.role_label}</dd></div>
          <div><dt className="label mb-0.5">Email</dt><dd>{user?.email}</dd></div>
          <div><dt className="label mb-0.5">Plant scope</dt><dd>{user?.factory_id ? `Factory #${user.factory_id}` : 'All plants'}</dd></div>
          <div><dt className="label mb-0.5">Last sign-in</dt><dd>{user?.last_login_at ? dateTime(user.last_login_at) : '—'}</dd></div>
          <div><dt className="label mb-0.5">Session</dt><dd>JWT · 12 h expiry</dd></div>
        </dl>
        <div className="mt-4 space-y-2 border-t border-line pt-3 text-[11.5px] leading-relaxed text-muted">
          <p className="flex gap-2"><ShieldCheck size={13} className="mt-0.5 shrink-0 text-ok" />Passwords are stored as PBKDF2-HMAC-SHA256 with a per-user salt (240 000 iterations).</p>
          <p className="flex gap-2"><ShieldCheck size={13} className="mt-0.5 shrink-0 text-ok" />Every mutating API route re-checks role authorisation server-side.</p>
          <p className="flex gap-2"><Users size={13} className="mt-0.5 shrink-0 text-brand" />Administrators can deactivate an account immediately; the token stops working on the next request.</p>
        </div>
      </Card>

      <Card>
        <h2 className="h2 mb-3">Change password</h2>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Current password"><input type="password" required className="input" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} /></Field>
          <Field label="New password" hint="Minimum 10 characters"><input type="password" required minLength={10} className="input" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} /></Field>
          <Field label="Confirm new password"><input type="password" required minLength={10} className="input" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></Field>
          {error && <Callout tone="crit">{error}</Callout>}
          {notice && <Callout tone="ok">{notice}</Callout>}
          <Button type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</Button>
        </form>
      </Card>
    </div>
  )
}

function RoiAssumptions({ initial, onSave }: { initial: Record<string, number | string>; onSave: (v: Record<string, number>) => void }) {
  const [form, setForm] = useState({
    downtime_cost_per_hour: Number(initial.downtime_cost_per_hour ?? 45000),
    unplanned_repair_hours: Number(initial.unplanned_repair_hours ?? 18),
    planned_repair_hours: Number(initial.planned_repair_hours ?? 6),
    avoidable_share: Number(initial.avoidable_share ?? 0.35),
    platform_cost_per_machine_month: Number(initial.platform_cost_per_machine_month ?? 1500),
    labour_rate: Number(initial.labour_rate ?? 450),
  })

  return (
    <Card>
      <h2 className="h2 mb-1">Projection assumptions</h2>
      <p className="muted mb-3 text-xs">Used by the dashboard's downtime-avoided projection and the ROI calculator. These are estimates until the plant measures them.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {([
          ['downtime_cost_per_hour', 'Downtime cost / hour'],
          ['unplanned_repair_hours', 'Unplanned repair hours'],
          ['planned_repair_hours', 'Planned repair hours'],
          ['avoidable_share', 'Share detectable early'],
          ['platform_cost_per_machine_month', 'Platform cost / asset / month'],
          ['labour_rate', 'Technician labour rate / hour'],
        ] as const).map(([key, label]) => (
          <Field key={key} label={label}>
            <input type="number" step="any" min={0} className="input" value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
          </Field>
        ))}
      </div>
      <Button className="mt-3" onClick={() => onSave(form)}><Database size={13} /> Save assumptions</Button>
      <Callout tone="warn" title="Integrity note">
        Changing these values changes projections only. No historical record is rewritten.
      </Callout>
    </Card>
  )
}

function CreateUser({ factories, onClose, onCreated }: {
  factories: Factory[]; onClose: () => void; onCreated: () => void
}) {
  const [form, setForm] = useState({ email: '', full_name: '', password: '', role: 'technician', factory_id: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await api.post('/users', {
        email: form.email, full_name: form.full_name, password: form.password, role: form.role,
        factory_id: form.factory_id ? Number(form.factory_id) : null,
      })
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the user')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Add user" subtitle="Role authorisation applies immediately at the API."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} disabled={busy}>{busy ? 'Creating…' : 'Create user'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name"><input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
        <Field label="Work email"><input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Initial password" hint="Minimum 10 characters"><input type="text" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Role">
          <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {['admin', 'manager', 'engineer', 'technician', 'analyst'].map((r) => <option key={r} value={r}>{titleize(r)}</option>)}
          </select>
        </Field>
        <Field label="Plant scope">
          <select className="input" value={form.factory_id} onChange={(e) => setForm({ ...form, factory_id: e.target.value })}>
            <option value="">All plants</option>
            {factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        {error && <div className="sm:col-span-2"><Callout tone="crit">{error}</Callout></div>}
      </div>
    </Modal>
  )
}

function CreateKey({ factories, onClose, onCreated, newKey }: {
  factories: Factory[]; onClose: () => void; onCreated: (raw: string) => void; newKey: string | null
}) {
  const [form, setForm] = useState({ name: '', factory_id: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const result = await api.post<{ key: string }>('/device-keys', { name: form.name, factory_id: Number(form.factory_id) })
      onCreated(result.key)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the key')
    } finally {
      setBusy(false)
    }
  }

  if (newKey) {
    return (
      <Modal open onClose={onClose} title="Device key created" subtitle="Shown once — only a hash is retained server-side."
        footer={<Button onClick={onClose}>Done</Button>}>
        <div className="space-y-3">
          <pre className="overflow-x-auto rounded-lg border border-cyan/30 bg-cyan/5 p-3 font-mono text-[11px] text-cyan">{newKey}</pre>
          <Button variant="ghost" onClick={async () => { await navigator.clipboard.writeText(newKey); setCopied(true) }}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy key'}
          </Button>
          <Callout tone="warn" title="Store it in the gateway secret store">
            Do not commit this value or send it in chat. Revoke and rotate immediately if it is exposed.
          </Callout>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open onClose={onClose} title="Create ingest key" subtitle="Scoped to one factory."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} disabled={busy}>{busy ? 'Creating…' : 'Create key'}</Button></>}>
      <div className="space-y-3">
        <Field label="Key name"><input className="input" placeholder="Kaliti gateway 2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Factory">
          <select className="input" value={form.factory_id} onChange={(e) => setForm({ ...form, factory_id: e.target.value })}>
            <option value="">Select plant</option>
            {factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        {error && <Callout tone="crit">{error}</Callout>}
        <p className="text-[11px] text-muted">The raw key is returned once. A gateway using this key can only submit readings for assets in the selected plant.</p>
      </div>
    </Modal>
  )
}
