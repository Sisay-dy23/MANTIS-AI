import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../lib/api'
import { useAuth } from './AuthContext'

interface SystemStatus {
  app: string
  version: string
  model_version: string
  data_mode: 'demo' | 'live'
  database: string
  counts: { machines: number; readings: number; users: number; alerts: number; work_orders: number }
  sensors_live: boolean
  notice: string
  ingest: { method: string; path: string; auth: string; max_batch: number }
  role: string
}

interface AppState {
  status: SystemStatus | null
  mode: 'demo' | 'live'
  refreshKey: number
  refresh: () => void
  reloadStatus: () => Promise<void>
  simulating: boolean
  simulate: () => Promise<string | null>
  lastSimulation: string | null
}

const AppContext = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [simulating, setSimulating] = useState(false)
  const [lastSimulation, setLastSimulation] = useState<string | null>(null)

  const reloadStatus = useCallback(async () => {
    try {
      setStatus(await api.get<SystemStatus>('/system/status'))
    } catch {
      setStatus(null)
    }
  }, [])

  useEffect(() => {
    if (user) void reloadStatus()
  }, [user, reloadStatus])

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  const simulate = useCallback(async () => {
    setSimulating(true)
    setLastSimulation(null)
    try {
      const result = await api.post<{
        readings_added: number; machines_analyzed: number; alerts_created: number; computed_at: string
      }>('/demo/advance')
      setLastSimulation(
        `Simulation advanced: ${result.readings_added} readings across ${result.machines_analyzed} assets, ` +
        `${result.alerts_created} new alert(s).`,
      )
      await reloadStatus()
      refresh()
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Simulation failed'
    } finally {
      setSimulating(false)
    }
  }, [refresh, reloadStatus])

  const value = useMemo<AppState>(() => ({
    status,
    mode: status?.data_mode ?? 'demo',
    refreshKey,
    refresh,
    reloadStatus,
    simulating,
    simulate,
    lastSimulation,
  }), [status, refreshKey, refresh, reloadStatus, simulating, simulate, lastSimulation])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
