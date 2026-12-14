import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Loader2, Lock, ShieldCheck, UserRound, ChevronRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Badge, Callout } from '../components/ui'
import { Brand } from '../components/Layout'

const DEMO_USERS = [
  { email: 'manager@eeg.et', name: 'Daniel Mekonnen', role: 'Factory manager', scope: 'Kaliti plant', detail: 'Fleet health, cost, approvals' },
  { email: 'engineer@eeg.et', name: 'Hana Tesfaye', role: 'Maintenance engineer', scope: 'Kaliti plant', detail: 'Diagnose, run model, plan work' },
  { email: 'tech@eeg.et', name: 'Yonas Girma', role: 'Technician', scope: 'Kaliti plant', detail: 'Execute assigned work orders' },
  { email: 'analyst@eeg.et', name: 'Selam Alemu', role: 'Data analyst', scope: 'All plants', detail: 'Read-only analytics & reports' },
  { email: 'admin@eeg.et', name: 'Almaz Bekele', role: 'System administrator', scope: 'All plants', detail: 'Users, settings, device keys' },
]

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('demo') ? 'manager@eeg.et' : '')
  const [password, setPassword] = useState(params.get('demo') ? 'Mantis#2026' : '')
  const [error, setError] = useState<string | null>(params.get('expired') ? 'Your session expired. Please sign in again.' : null)
  const [busy, setBusy] = useState(false)
  const [showAccounts, setShowAccounts] = useState(!!params.get('demo'))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(email.trim().toLowerCase(), password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  function pick(userEmail: string) {
    setEmail(userEmail)
    setPassword('Mantis#2026')
    setShowAccounts(false)
  }

  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.1fr_0.9fr]">
      <div className="hero-glow relative hidden flex-col justify-between overflow-hidden border-r border-line p-10 lg:flex">
        <div className="grid-lines absolute inset-0 opacity-20" aria-hidden />
        <div className="relative"><Brand /></div>
        <div className="relative max-w-lg">
          <Badge tone="cyan" dot>Secure workspace</Badge>
          <h1 className="mt-4 text-[38px] font-semibold leading-[1.08] tracking-tight">
            The maintenance queue,<br />ordered by evidence.
          </h1>
          <p className="mt-4 text-[13.5px] leading-relaxed text-muted">
            Role-aware access to machine condition, model explanations, alerts and work orders across three
            simulated plants. Every figure traces back to a stored reading, a work order or a labelled projection.
          </p>
          <div className="mt-8 space-y-3">
            {[
              [ShieldCheck, 'PBKDF2 password hashing, JWT sessions, role guards on every mutation.'],
              [Lock, 'Device ingest is separated from user auth and scoped to a single factory.'],
              [UserRound, 'Five distinct roles: administrator, manager, engineer, technician, analyst.'],
            ].map(([Icon, text]: any) => (
              <div key={text} className="flex items-start gap-2.5 text-[12px] text-muted">
                <Icon size={15} className="mt-0.5 shrink-0 text-cyan" />
                {text}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-[10.5px] text-muted">
          Demo environment · simulated telemetry · no real Ethio Engineering Group data
        </p>
      </div>

      <div className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Brand /></div>
          <p className="label mb-2">Sign in</p>
          <h2 className="text-2xl font-semibold tracking-tight">Access the control room</h2>
          <p className="muted mt-1.5">Use a seeded demo role or your issued credentials.</p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label className="input-label" htmlFor="email">Work email</label>
              <input id="email" type="email" required autoComplete="username" className="input"
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="engineer@eeg.et" />
            </div>
            <div>
              <label className="input-label" htmlFor="password">Password</label>
              <input id="password" type="password" required autoComplete="current-password" className="input"
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••" />
            </div>
            {error && <Callout tone="crit">{error}</Callout>}
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Lock size={14} />}
              {busy ? 'Verifying…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6">
            <button onClick={() => setShowAccounts((v) => !v)} className="flex w-full items-center justify-between rounded-lg border border-line bg-panel px-3.5 py-2.5 text-left">
              <span>
                <span className="block text-[12px] font-medium">Demonstration accounts</span>
                <span className="block text-[10.5px] text-muted">Any role · password Mantis#2026</span>
              </span>
              <ChevronRight size={15} className={`text-muted transition-transform ${showAccounts ? 'rotate-90' : ''}`} />
            </button>
            {showAccounts && (
              <div className="mt-2 space-y-1.5 animate-fade-up">
                {DEMO_USERS.map((user) => (
                  <button key={user.email} onClick={() => pick(user.email)}
                    className="w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-cyan/40 hover:bg-raised">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium">{user.role}</span>
                      <ArrowRight size={13} className="text-muted" />
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-muted">{user.name} · {user.scope}</p>
                    <p className="text-[10.5px] text-muted">{user.detail}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="mt-8 text-center text-[11px] text-muted">
            <Link to="/" className="hover:text-ink">← Back to overview</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
