import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarClock, CheckCircle2, ClipboardList, Clock, Plus, Timer, UserCheck, Wrench,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Machine, WorkOrder } from '../lib/types'
import {
  Badge, Button, Callout, Card, EmptyState, Field, Modal as ModalImpl, PageHeader, Skeleton,
  StatCard, StatusBadge, Tabs,
} from '../components/ui'
import { dateTime, money, relativeTime, titleize } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { useApp } from '../context/AppContext'

interface TaskSummary {
  counts: Record<string, number>
  mine_active: number
  completed_30d: number
  on_time_rate_pct: number | null
  cost_30d: number
}

type StatusTab = 'all' | 'overdue' | 'pending' | 'assigned' | 'in_progress' | 'completed' | 'mine'

const PRIORITY_TONE = { critical: 'crit', high: 'warn', medium: 'brand', low: 'muted' } as const

export default function Maintenance() {
  const { user, can } = useAuth()
  const { refreshKey, refresh } = useApp()
  const [tasks, setTasks] = useState<WorkOrder[]>([])
  const [summary, setSummary] = useState<TaskSummary | null>(null)
  const [machines, setMachines] = useState<Machine[]>([])
  const [tab, setTab] = useState<StatusTab>('all')
  const [selected, setSelected] = useState<WorkOrder | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [list, stats, machineList] = await Promise.all([
        api.get<{ tasks: WorkOrder[] }>('/maintenance?limit=400'),
        api.get<TaskSummary>('/maintenance/summary'),
        api.get<{ machines: Machine[] }>('/machines'),
      ])
      setTasks(list.tasks)
      setSummary(stats)
      setMachines(machineList.machines)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load maintenance data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load, refreshKey])

  const filtered = tasks.filter((task) => {
    if (tab === 'all') return true
    if (tab === 'mine') return task.assigned_to === user?.id
    return task.status === tab
  })

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Maintenance operations"
        title="Work planning & execution"
        subtitle="From model recommendation to recorded service history. Overdue status is derived from the scheduled date, never hand-set."
        actions={can('admin', 'manager', 'engineer', 'technician') && (
          <Button onClick={() => setShowCreate(true)}><Plus size={14} /> New work order</Button>
        )}
      />

      {error && <Callout tone="crit">{error}</Callout>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open work" value={(summary?.counts.pending ?? 0) + (summary?.counts.assigned ?? 0) + (summary?.counts.in_progress ?? 0) + (summary?.counts.overdue ?? 0)}
          icon={<ClipboardList size={15} />} hint="Pending, assigned and in-progress tasks" />
        <StatCard label="Overdue" value={summary?.counts.overdue ?? 0} tone="crit" icon={<Timer size={15} />}
          hint="Past the scheduled date and not completed" />
        <StatCard label="Completed · 30 days" value={summary?.completed_30d ?? 0} tone="ok" icon={<CheckCircle2 size={15} />}
          hint={summary?.on_time_rate_pct != null ? `${summary.on_time_rate_pct}% completed on or before schedule` : 'No completions in period'} />
        <StatCard label="Recorded cost · 30 days" value={money(summary?.cost_30d ?? 0)} tone="muted" icon={<Wrench size={15} />}
          hint="Actual cost where recorded, otherwise estimate" />
      </div>

      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'all', label: 'All', count: tasks.length },
              { id: 'overdue', label: 'Overdue', count: summary?.counts.overdue },
              { id: 'pending', label: 'Pending', count: summary?.counts.pending },
              { id: 'assigned', label: 'Assigned', count: summary?.counts.assigned },
              { id: 'in_progress', label: 'In progress', count: summary?.counts.in_progress },
              { id: 'completed', label: 'Completed', count: summary?.counts.completed },
              { id: 'mine', label: 'Assigned to me', count: summary?.mine_active },
            ]}
          />
          <p className="text-[10.5px] text-muted">Technicians can only update their own assigned work orders.</p>
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No work orders in this view" description="Create a work order from a machine profile or from an alert."
            icon={<CalendarClock size={20} />} />
        ) : (
          <div className="table-wrap mt-4">
            <table className="w-full border-collapse">
              <thead><tr className="bg-raised/50">
                <th className="th">Work order</th><th className="th">Asset</th><th className="th">Type</th>
                <th className="th">Priority</th><th className="th">Status</th><th className="th">Assignee</th>
                <th className="th">Scheduled</th><th className="th text-right">Cost</th><th className="th" />
              </tr></thead>
              <tbody>
                {filtered.map((task) => (
                  <tr key={task.id} className="row-hover cursor-pointer" onClick={() => setSelected(task)}>
                    <td className="td">
                      <span className="text-[13px] font-medium">{task.title}</span>
                      <span className="block text-[10px] text-muted">#{task.id} · {relativeTime(task.created_at)}</span>
                    </td>
                    <td className="td text-xs">
                      <Link to={`/machines/${task.machine_id}`} className="font-mono text-[11px] hover:text-cyan" onClick={(e) => e.stopPropagation()}>
                        {task.machine_tag}
                      </Link>
                      <span className="block text-[10px] text-muted">{task.factory}</span>
                    </td>
                    <td className="td text-xs text-muted">{titleize(task.task_type)}</td>
                    <td className="td"><Badge tone={PRIORITY_TONE[task.priority as keyof typeof PRIORITY_TONE] ?? 'muted'}>{titleize(task.priority)}</Badge></td>
                    <td className="td"><StatusBadge status={task.status} /></td>
                    <td className="td text-xs text-muted">{task.assignee ?? '—'}</td>
                    <td className="td text-xs text-muted">{task.scheduled_for ? dateTime(task.scheduled_for) : '—'}</td>
                    <td className="td metric text-right text-xs">{money(task.actual_cost ?? task.estimated_cost, task.currency)}</td>
                    <td className="td text-right text-[10.5px] text-cyan">details</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CreateTask open={showCreate} onClose={() => setShowCreate(false)} machines={machines}
        onCreated={() => { setShowCreate(false); void load(); refresh() }} />

      <TaskDetail task={selected} onClose={() => setSelected(null)}
        onChanged={() => { void load(); refresh(); setSelected(null) }} />
    </div>
  )
}

function CreateTask({ open, onClose, machines, onCreated }: {
  open: boolean; onClose: () => void; machines: Machine[]; onCreated: () => void
}) {
  const [technicians, setTechnicians] = useState<{ id: number; name: string; role: string }[]>([])
  const [form, setForm] = useState({
    machine_id: '', title: '', task_type: 'preventive', priority: 'medium', assigned_to: '',
    scheduled_for: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    estimated_hours: '2', estimated_cost: '5000', notes: '',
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
        machine_id: Number(form.machine_id), title: form.title, task_type: form.task_type,
        priority: form.priority, assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
        scheduled_for: new Date(form.scheduled_for).toISOString(),
        estimated_hours: Number(form.estimated_hours), estimated_cost: Number(form.estimated_cost),
        notes: form.notes,
      })
      onCreated()
      setForm({ ...form, machine_id: '', title: '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the work order')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell open={open} onClose={onClose} title="New work order" onSubmit={submit} busy={busy} submitLabel="Create work order">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Asset">
            <select required className="input" value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })}>
              <option value="">Select machine</option>
              {machines.map((m) => <option key={m.id} value={m.id}>{m.tag} — {m.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Task title"><input required className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Inspect drive coupling and replace worn bearing" /></Field>
        </div>
        <Field label="Type">
          <select className="input" value={form.task_type} onChange={(e) => setForm({ ...form, task_type: e.target.value })}>
            {['preventive', 'predictive', 'corrective', 'inspection'].map((t) => <option key={t} value={t}>{titleize(t)}</option>)}
          </select>
        </Field>
        <Field label="Priority">
          <select className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {['low', 'medium', 'high', 'critical'].map((p) => <option key={p} value={p}>{titleize(p)}</option>)}
          </select>
        </Field>
        <Field label="Assignee">
          <select className="input" value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}>
            <option value="">Unassigned (pending)</option>
            {technicians.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.role}</option>)}
          </select>
        </Field>
        <Field label="Scheduled for"><input type="datetime-local" className="input" value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} /></Field>
        <Field label="Estimated hours"><input type="number" step="0.5" min="0.5" className="input" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} /></Field>
        <Field label="Estimated cost (ETB)"><input type="number" min="0" className="input" value={form.estimated_cost} onChange={(e) => setForm({ ...form, estimated_cost: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Notes"><textarea rows={2} className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></div>
        {error && <div className="sm:col-span-2"><Callout tone="crit">{error}</Callout></div>}
      </div>
    </ModalShell>
  )
}

function ModalShell({ open, onClose, title, onSubmit, busy, submitLabel, children }: {
  open: boolean; onClose: () => void; title: string; onSubmit: () => void; busy: boolean
  submitLabel: string; children: React.ReactNode
}) {
  return (
    <ModalImpl open={open} onClose={onClose} title={title}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={onSubmit} disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button></>}>
      {children}
    </ModalImpl>
  )
}

function TaskDetail({ task, onClose, onChanged }: { task: WorkOrder | null; onClose: () => void; onChanged: () => void }) {
  const [note, setNote] = useState('')
  const [findings, setFindings] = useState('')
  const [actualHours, setActualHours] = useState('')
  const [actualCost, setActualCost] = useState('')
  const [partName, setPartName] = useState('')
  const [parts, setParts] = useState<{ name: string; qty: number; cost?: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!task) return
    setNote('')
    setError(null)
    setFindings(task.findings ?? '')
    setActualHours(task.actual_hours ? String(task.actual_hours) : '')
    setActualCost(task.actual_cost ? String(task.actual_cost) : '')
    setParts(task.parts_replaced ?? [])
  }, [task?.id])

  if (!task) return null

  async function update(patch: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    try {
      await api.patch(`/maintenance/${task!.id}`, patch)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setBusy(false)
    }
  }

  const isDone = task.status === 'completed'

  return (
    <ModalImpl open={!!task} onClose={onClose}
      title={task.title}
      subtitle={`#${task.id} · ${task.machine_tag} · ${titleize(task.task_type)} · ${task.assignee ?? 'unassigned'}`}
      footer={<>
        <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        {task.status === 'pending' && <Button size="sm" variant="ghost" onClick={() => update({ status: 'assigned', assigned_to: task.assigned_to ?? undefined })} disabled={busy}>Assign</Button>}
        {['pending', 'assigned', 'overdue'].includes(task.status) && (
          <Button size="sm" variant="ghost" onClick={() => update({ status: 'in_progress' })} disabled={busy}>Start work</Button>
        )}
        {['in_progress', 'assigned', 'overdue'].includes(task.status) && (
          <Button size="sm" onClick={() => update({
            status: 'completed',
            findings: findings || 'Completed; no findings recorded.',
            actual_hours: actualHours ? Number(actualHours) : task.estimated_hours,
            actual_cost: actualCost ? Number(actualCost) : task.estimated_cost,
            parts_replaced: parts,
          })} disabled={busy}>Complete</Button>
        )}
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={task.status} />
          <Badge tone={PRIORITY_TONE[task.priority as keyof typeof PRIORITY_TONE] ?? 'muted'}>{titleize(task.priority)}</Badge>
          <Badge tone="muted">{task.factory}</Badge>
          {task.alert_id && <Badge tone="cyan">linked alert #{task.alert_id}</Badge>}
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ['Scheduled', task.scheduled_for ? dateTime(task.scheduled_for) : '—', Clock],
            ['Started', task.started_at ? dateTime(task.started_at) : '—', Timer],
            ['Completed', task.completed_at ? dateTime(task.completed_at) : '—', CheckCircle2],
          ].map(([label, value, Icon]: any) => (
            <div key={label} className="rounded-lg border border-line bg-raised/30 p-2.5">
              <p className="label mb-1 flex items-center gap-1"><Icon size={11} /> {label}</p>
              <p className="text-[11.5px]">{value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-line p-3">
            <p className="label mb-1">Estimated</p>
            <p className="text-[12px]">{task.estimated_hours} h · {money(task.estimated_cost, task.currency)}</p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="label mb-1">Recorded</p>
            <p className="text-[12px]">{task.actual_hours ?? '—'} h · {task.actual_cost != null ? money(task.actual_cost, task.currency) : '—'}</p>
          </div>
        </div>

        {task.notes && <div><p className="label mb-1">Notes</p><p className="text-[12px] leading-relaxed text-muted">{task.notes}</p></div>}

        {!isDone && (
          <div className="space-y-3 rounded-lg border border-line bg-raised/20 p-3">
            <p className="label">Completion record</p>
            <Field label="Inspection findings"><textarea rows={2} className="input" value={findings} onChange={(e) => setFindings(e.target.value)} placeholder="What was found, what was done" /></Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Actual hours"><input type="number" step="0.5" min="0" className="input" value={actualHours} onChange={(e) => setActualHours(e.target.value)} /></Field>
              <Field label="Actual cost (ETB)"><input type="number" min="0" className="input" value={actualCost} onChange={(e) => setActualCost(e.target.value)} /></Field>
            </div>
            <div>
              <p className="input-label">Parts replaced</p>
              <div className="flex gap-2">
                <input className="input" value={partName} onChange={(e) => setPartName(e.target.value)} placeholder="Part name" />
                <Button size="sm" variant="ghost" onClick={() => { if (partName.trim()) { setParts([...parts, { name: partName.trim(), qty: 1, cost: 0 }]); setPartName('') } }}>Add</Button>
              </div>
              {parts.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {parts.map((part, index) => (
                    <li key={`${part.name}-${index}`} className="flex items-center justify-between rounded border border-line px-2 py-1 text-[11.5px]">
                      <span>{part.name}</span>
                      <button className="text-muted hover:text-crit" onClick={() => setParts(parts.filter((_, i) => i !== index))}>remove</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Field label="Work note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
        )}

        {isDone && (
          <div className="rounded-lg border border-ok/25 bg-ok/5 p-3 text-[11.5px] leading-relaxed">
            <p className="mb-1 font-medium text-ok">Service recorded</p>
            <p className="text-muted">{task.findings || 'No findings recorded.'}</p>
            {task.parts_replaced.length > 0 && (
              <p className="mt-1 text-muted">Parts: {task.parts_replaced.map((p) => p.name).join(', ')}</p>
            )}
          </div>
        )}

        {error && <Callout tone="crit">{error}</Callout>}
        <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-muted">
          <UserCheck size={12} /> Assignee: {task.assignee ?? 'unassigned'} · created {relativeTime(task.created_at)}
          <Link to={`/machines/${task.machine_id}`} className="ml-auto text-cyan hover:underline">Machine profile</Link>
        </div>
      </div>
    </ModalImpl>
  )
}
