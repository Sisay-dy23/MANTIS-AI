import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity, AlertTriangle, BarChart3, Bot, ChevronDown, Gauge, LogOut, Menu, Moon,
  Play, Settings, ShieldCheck, Sun, Wrench, X, Info, Radio,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useApp } from '../context/AppContext'
import { DataModeBadge } from './ui'
import type { Role } from '../lib/types'

const NAV: { section: string; items: { to: string; label: string; icon: any; roles?: Role[] }[] }[] = [
  {
    section: 'Operations',
    items: [
      { to: '/dashboard', label: 'Command Centre', icon: Gauge },
      { to: '/machines', label: 'Machine Monitoring', icon: Activity },
      { to: '/alerts', label: 'Alert Centre', icon: AlertTriangle },
      { to: '/maintenance', label: 'Maintenance', icon: Wrench },
    ],
  },
  {
    section: 'Intelligence',
    items: [
      { to: '/analytics', label: 'Predictive Analytics', icon: BarChart3 },
      { to: '/assistant', label: 'AI Assistant', icon: Bot },
      { to: '/reports', label: 'Reports & ROI', icon: ShieldCheck },
    ],
  },
  {
    section: 'System',
    items: [
      { to: '/settings', label: 'Settings & Access', icon: Settings },
      { to: '/about', label: 'About the Technology', icon: Info },
    ],
  },
]

const TITLES: Record<string, string> = {
  '/dashboard': 'Command Centre',
  '/machines': 'Machine Monitoring',
  '/analytics': 'Predictive Analytics',
  '/alerts': 'Alert Centre',
  '/maintenance': 'Maintenance Operations',
  '/reports': 'Reports & Business Value',
  '/assistant': 'AI Maintenance Assistant',
  '/settings': 'Settings & Access Control',
  '/about': 'About the Technology',
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/dashboard" className="flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-cyan/30 bg-cyan/10">
        <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden>
          <path d="M6 22V10l10 7 10-7v12" fill="none" stroke="#22D3EE" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="16" cy="25" r="2" fill="#2563EB" />
        </svg>
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-[0.12em]">MANTIS AI</span>
          <span className="block text-[9.5px] uppercase tracking-[0.18em] text-muted">Predictive maintenance</span>
        </span>
      )}
    </Link>
  )
}

export default function Layout() {
  const { user, logout, can } = useAuth()
  const { theme, toggle } = useTheme()
  const { mode, simulate, simulating, lastSimulation, status } = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [simError, setSimError] = useState<string | null>(null)

  useEffect(() => {
    setMobileOpen(false)
    setMenuOpen(false)
  }, [location.pathname])

  const title = useMemo(() => {
    if (location.pathname.startsWith('/machines/')) return 'Machine Profile'
    return TITLES[location.pathname] ?? 'MANTIS AI'
  }, [location.pathname])

  const canSimulate = can('admin', 'engineer') && mode === 'demo'

  async function handleSimulate() {
    setSimError(null)
    const error = await simulate()
    if (error) setSimError(error)
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-line px-4">
        <Brand />
        <button className="btn-ghost btn-sm lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
          <X size={16} />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV.map((group) => (
          <div key={group.section}>
            <p className="label mb-1.5 px-3">{group.section}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => clsx('nav-link', isActive && 'nav-link-active')}
                >
                  <item.icon size={16} className="shrink-0 opacity-80" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <div className="rounded-lg border border-line bg-raised/60 px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label">Data mode</span>
            <DataModeBadge mode={mode} />
          </div>
          <p className="text-[10.5px] leading-relaxed text-muted">
            {mode === 'demo'
              ? 'Telemetry and costs are generated by the built-in simulator. No real EEG asset data is present.'
              : 'Readings arrive only through the authenticated gateway ingest API.'}
          </p>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-bg">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] border-r border-line bg-panel lg:block">
        {sidebar}
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[276px] border-r border-line bg-panel">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-[252px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button className="btn-ghost btn-sm lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{title}</p>
              <p className="hidden text-[11px] text-muted sm:block">
                {user?.role_label} · {status ? `${status.counts.machines} assets monitored` : 'loading fleet'}
                {mode === 'demo' ? ' · simulated environment' : ' · live telemetry'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canSimulate && (
              <button
                onClick={handleSimulate}
                disabled={simulating}
                className="btn-ghost btn-sm hidden sm:inline-flex"
                title="Generate the next 3-hour telemetry interval for every asset and re-run the model"
              >
                <Play size={13} className={simulating ? 'animate-pulse' : ''} />
                {simulating ? 'Running model…' : 'Advance simulation'}
              </button>
            )}
            <Link to="/assistant" className="btn-ghost btn-sm hidden md:inline-flex" title="Ask the maintenance assistant">
              <Bot size={14} /> Ask AI
            </Link>
            <button onClick={toggle} className="btn-ghost btn-sm" aria-label="Toggle colour theme">
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <div className="relative">
              <button onClick={() => setMenuOpen((v) => !v)} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 hover:bg-raised">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand/15 text-[11px] font-semibold text-brand">
                  {user?.full_name?.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                </span>
                <span className="hidden text-xs font-medium sm:block">{user?.full_name}</span>
                <ChevronDown size={14} className="text-muted" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-lg border border-line bg-panel p-2 shadow-panel">
                  <div className="border-b border-line px-2 pb-2">
                    <p className="text-xs font-medium">{user?.full_name}</p>
                    <p className="text-[11px] text-muted">{user?.email}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-cyan">{user?.role_label}</p>
                  </div>
                  <Link to="/settings" className="mt-1 flex items-center gap-2 rounded-md px-2 py-2 text-xs text-muted hover:bg-raised hover:text-ink">
                    <Settings size={14} /> Account & security
                  </Link>
                  <button
                    onClick={async () => { await logout(); navigate('/login') }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-muted hover:bg-raised hover:text-ink"
                  >
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {(lastSimulation || simError) && (
          <div className={clsx('border-b px-4 py-2 text-[11.5px] sm:px-6',
            simError ? 'border-crit/30 bg-crit/10 text-crit' : 'border-cyan/25 bg-cyan/10 text-cyan')}>
            <span className="inline-flex items-center gap-2">
              <Radio size={12} /> {simError ?? lastSimulation}
            </span>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:py-7">
          <Outlet />
        </main>

        <footer className="mx-auto w-full max-w-[1500px] px-4 pb-8 text-[11px] text-muted sm:px-6">
          MANTIS AI {status?.version ?? '1.0.0'} · model {status?.model_version ?? 'mantis-baseline-1.0'} ·{' '}
          {mode === 'demo' ? 'simulated demo fleet' : 'live ingest'} · health scores are prioritisation evidence, not guarantees.
        </footer>
      </div>
    </div>
  )
}
