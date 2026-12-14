import { useEffect, useId } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react'
import clsx from 'clsx'
import { RISK_LABEL, titleize } from '../lib/format'

export type Tone = 'ok' | 'warn' | 'crit' | 'brand' | 'cyan' | 'muted'

const toneClasses: Record<Tone, string> = {
  ok: 'border-ok/30 bg-ok/10 text-ok',
  warn: 'border-warn/30 bg-warn/10 text-warn',
  crit: 'border-crit/35 bg-crit/10 text-crit',
  brand: 'border-brand/30 bg-brand/10 text-brand',
  cyan: 'border-cyan/30 bg-cyan/10 text-cyan',
  muted: 'border-line bg-raised text-muted',
}

export function Badge({ tone = 'muted', children, dot = false, className }: {
  tone?: Tone; children: ReactNode; dot?: boolean; className?: string
}) {
  return (
    <span className={clsx('chip', toneClasses[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function RiskBadge({ level }: { level?: string | null }) {
  if (!level) return <Badge tone="muted">Not assessed</Badge>
  const tone: Tone = level === 'low' ? 'ok' : level === 'medium' ? 'warn' : 'crit'
  return <Badge tone={tone} dot>{RISK_LABEL[level] ?? titleize(level)}</Badge>
}

export function SeverityBadge({ severity }: { severity: string }) {
  const tone: Tone = severity === 'critical' ? 'crit' : severity === 'warning' ? 'warn' : 'muted'
  return <Badge tone={tone}>{titleize(severity)}</Badge>
}

const statusTones: Record<string, Tone> = {
  running: 'ok', idle: 'muted', maintenance: 'warn', fault: 'crit', offline: 'muted',
  pending: 'muted', assigned: 'brand', in_progress: 'cyan', completed: 'ok', overdue: 'crit',
  open: 'crit', acknowledged: 'warn', investigating: 'brand', resolved: 'ok', closed: 'muted',
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTones[status] ?? 'muted'} dot>{titleize(status)}</Badge>
}

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={clsx('card', pad && 'card-pad', className)}>{children}</section>
}

export function PageHeader({ eyebrow, title, subtitle, actions }: {
  eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="label mb-2">{eyebrow}</p>}
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="muted mt-1.5 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  )
}

export function StatCard({ label, value, hint, icon, tone = 'brand', valueClass }: {
  label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: Tone; valueClass?: string
}) {
  return (
    <div className="card card-pad flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <p className="label leading-snug">{label}</p>
        {icon && <span className={clsx('rounded-lg border p-1.5', toneClasses[tone])}>{icon}</span>}
      </div>
      <div>
        <p className={clsx('metric text-[26px] font-semibold leading-none', valueClass)}>{value}</p>
        {hint && <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{hint}</p>}
      </div>
    </div>
  )
}

export function HealthBar({ score, showValue = true, height = 'h-1.5' }: {
  score: number | null | undefined; showValue?: boolean; height?: string
}) {
  if (score === null || score === undefined) {
    return <span className="text-xs text-muted">Not assessed</span>
  }
  const color = score >= 75 ? 'bg-ok' : score >= 55 ? 'bg-warn' : 'bg-crit'
  return (
    <div className="flex items-center gap-2.5">
      <div className={clsx('w-full max-w-[110px] overflow-hidden rounded-full bg-line', height)}>
        <div className={clsx('h-full rounded-full transition-all', color)} style={{ width: `${Math.max(2, score)}%` }} />
      </div>
      {showValue && <span className="metric w-10 text-xs text-muted">{score.toFixed(0)}</span>}
    </div>
  )
}

export function Modal({ open, onClose, title, subtitle, children, footer, width = 'max-w-2xl' }: {
  open: boolean; onClose: () => void; title: string; subtitle?: string
  children: ReactNode; footer?: ReactNode; width?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className={clsx('card flex max-h-[90vh] w-full flex-col overflow-hidden rounded-b-none sm:rounded-xl', width)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="h2">{title}</h2>
            {subtitle && <p className="muted mt-1 text-xs">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="btn-ghost btn-sm" aria-label="Close dialog"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-panel p-1">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={clsx(
            'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
            value === tab.id ? 'bg-brand text-white' : 'text-muted hover:bg-raised hover:text-ink',
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="ml-1.5 opacity-70">{tab.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label className="input-label" htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  )
}

export function Callout({ tone = 'brand', title, children, icon }: {
  tone?: Tone; title?: string; children: ReactNode; icon?: ReactNode
}) {
  const Icon = tone === 'crit' || tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info
  return (
    <div className={clsx('rounded-lg border px-3.5 py-3 text-[12.5px] leading-relaxed', toneClasses[tone])}>
      <div className="flex gap-2.5">
        <span className="mt-0.5 shrink-0">{icon ?? <Icon size={15} />}</span>
        <div className="min-w-0">
          {title && <p className="mb-1 font-semibold">{title}</p>}
          <div className="text-ink/85 dark:text-ink/85">{children}</div>
        </div>
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, description, action }: {
  icon?: ReactNode; title: string; description?: string; action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 rounded-xl border border-line bg-raised p-3 text-muted">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-md text-xs leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-muted">
      <Loader2 size={16} className="animate-spin" />
      {label ?? 'Loading'}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-md bg-raised', className)} />
}

export function Button({ variant = 'primary', size, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'subtle' | 'danger'; size?: 'sm'
}) {
  const map = { primary: 'btn-primary', ghost: 'btn-ghost', subtle: 'btn-subtle', danger: 'btn-danger' }
  return (
    <button className={clsx(map[variant], size === 'sm' && 'btn-sm', className)} {...props}>
      {children}
    </button>
  )
}

export function DataModeBadge({ mode }: { mode?: 'demo' | 'live' }) {
  if (!mode) return null
  return mode === 'demo' ? (
    <Badge tone="warn" dot className="whitespace-nowrap">DEMO · SIMULATED DATA</Badge>
  ) : (
    <Badge tone="ok" dot className="whitespace-nowrap">LIVE · AUTHENTICATED INGEST</Badge>
  )
}
