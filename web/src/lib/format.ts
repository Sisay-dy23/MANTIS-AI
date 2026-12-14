export const RISK_LABEL: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export const RISK_TONE: Record<string, 'ok' | 'warn' | 'crit' | 'muted'> = {
  low: 'ok',
  medium: 'warn',
  high: 'crit',
  critical: 'crit',
}

export const STATUS_LABEL: Record<string, string> = {
  running: 'Running',
  idle: 'Idle',
  maintenance: 'Maintenance',
  fault: 'Fault',
  offline: 'Offline',
  pending: 'Pending',
  assigned: 'Assigned',
  in_progress: 'In progress',
  completed: 'Completed',
  overdue: 'Overdue',
  open: 'Open',
  acknowledged: 'Acknowledged',
  investigating: 'Investigating',
  resolved: 'Resolved',
  closed: 'Closed',
}

export function titleize(value?: string | null) {
  if (!value) return '—'
  return STATUS_LABEL[value] ?? value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function num(value: number | null | undefined, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function money(value: number | null | undefined, currency = 'ETB') {
  if (value === null || value === undefined) return '—'
  const abs = Math.abs(value)
  const formatted =
    abs >= 1_000_000
      ? `${(value / 1_000_000).toFixed(2)}M`
      : abs >= 10_000
        ? `${(value / 1_000).toFixed(1)}k`
        : value.toFixed(0)
  return `${formatted} ${currency}`
}

export function pct(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined) return '—'
  return `${value.toFixed(digits)}%`
}

export function dateTime(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value.includes('Z') ? value : `${value}Z`)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
  })
}

export function dateOnly(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value.includes('Z') ? value : `${value}Z`)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' })
}

export function relativeTime(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value.includes('Z') ? value : `${value}Z`)
  const diff = (Date.now() - d.getTime()) / 1000
  if (Number.isNaN(diff)) return '—'
  if (diff < -60) {
    const ahead = Math.abs(diff)
    if (ahead < 3600) return `in ${Math.round(ahead / 60)} min`
    if (ahead < 86400) return `in ${Math.round(ahead / 3600)} h`
    return `in ${Math.round(ahead / 86400)} d`
  }
  if (diff < 90) return 'just now'
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`
  if (diff < 86400 * 30) return `${Math.round(diff / 86400)} d ago`
  return dateOnly(value)
}

export function hoursAgoIso(hours: number) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString()
}

export const RISK_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const
