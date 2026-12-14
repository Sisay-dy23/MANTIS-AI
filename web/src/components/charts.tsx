import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'

export const PALETTE = {
  brand: '#2563EB',
  cyan: '#22D3EE',
  ok: '#16A34A',
  warn: '#F59E0B',
  crit: '#DC2626',
  violet: '#8B5CF6',
  slate: '#64748B',
}

export const RISK_COLORS: Record<string, string> = {
  low: PALETTE.ok,
  medium: PALETTE.warn,
  high: '#EA580C',
  critical: PALETTE.crit,
}

const axisProps = {
  tick: { fontSize: 11, fill: 'rgb(var(--c-muted))' },
  stroke: 'rgb(var(--c-line))',
  tickLine: false,
  axisLine: false,
} as const

function ChartTooltip({ active, payload, label, unitMap }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-panel">
      {label !== undefined && <p className="mb-1.5 font-medium text-muted">{label}</p>}
      {payload.map((entry: any) => (
        <div key={entry.dataKey ?? entry.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: entry.color ?? entry.payload?.fill }} />
            {entry.name}
          </span>
          <span className="metric text-ink">
            {typeof entry.value === 'number' ? entry.value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : entry.value}
            {unitMap?.[entry.dataKey] ? ` ${unitMap[entry.dataKey]}` : ''}
          </span>
        </div>
      ))}
    </div>
  )
}

export function SensorChart({ data, metric, unit, warning, critical, height = 280 }: {
  data: { t: string; value: number }[]
  metric: string
  unit: string
  warning?: number | null
  critical?: number | null
  height?: number
}) {
  const chartData = data.map((d) => ({
    label: new Date(d.t.includes('Z') ? d.t : `${d.t}Z`).toLocaleString(undefined, {
      month: 'short', day: '2-digit', hour: '2-digit',
    }),
    value: d.value,
  }))
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <defs>
            <linearGradient id="sensorFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.cyan} stopOpacity={0.28} />
              <stop offset="100%" stopColor={PALETTE.cyan} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
          <XAxis dataKey="label" {...axisProps} minTickGap={40} />
          <YAxis {...axisProps} width={54} domain={['auto', 'auto']} />
          <Tooltip content={<ChartTooltip unitMap={{ value: unit }} />} />
          {warning != null && (
            <ReferenceLine y={warning} stroke={PALETTE.warn} strokeDasharray="5 4"
              label={{ value: `warn ${warning}`, position: 'insideTopRight', fontSize: 10, fill: PALETTE.warn }} />
          )}
          {critical != null && (
            <ReferenceLine y={critical} stroke={PALETTE.crit} strokeDasharray="5 4"
              label={{ value: `critical ${critical}`, position: 'insideTopRight', fontSize: 10, fill: PALETTE.crit }} />
          )}
          <Area type="monotone" dataKey="value" name={metric} stroke={PALETTE.cyan} strokeWidth={1.8}
            fill="url(#sensorFill)" dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function MultiSensorChart({ data, metrics, height = 300 }: {
  data: Record<string, any>[]
  metrics: { key: string; label: string; color: string }[]
  height?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 14, bottom: 0, left: -14 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
          <XAxis dataKey="label" {...axisProps} minTickGap={44} />
          <YAxis {...axisProps} width={52} />
          <Tooltip content={<ChartTooltip />} />
          <Legend wrapperStyle={{ fontSize: 11, color: 'rgb(var(--c-muted))', paddingTop: 8 }} />
          {metrics.map((m) => (
            <Line key={m.key} type="monotone" dataKey={m.key} name={m.label} stroke={m.color}
              strokeWidth={1.7} dot={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function HealthTrendChart({ data, height = 220 }: {
  data: { date: string; avg_health: number }[]
  height?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="healthFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.brand} stopOpacity={0.35} />
              <stop offset="100%" stopColor={PALETTE.brand} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
          <XAxis dataKey="date" {...axisProps} minTickGap={30}
            tickFormatter={(v: string) => new Date(v).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} />
          <YAxis {...axisProps} domain={[0, 100]} width={40} />
          <Tooltip content={<ChartTooltip unitMap={{ avg_health: '/100' }} />} />
          <ReferenceLine y={75} stroke={PALETTE.ok} strokeDasharray="4 4" strokeOpacity={0.5} />
          <ReferenceLine y={55} stroke={PALETTE.warn} strokeDasharray="4 4" strokeOpacity={0.5} />
          <Area type="monotone" dataKey="avg_health" name="Fleet health" stroke={PALETTE.brand}
            strokeWidth={2} fill="url(#healthFill)" dot={{ r: 2 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function RiskDonut({ data, height = 210 }: {
  data: { band: string; count: number; risk: string }[]
  height?: number
}) {
  const total = data.reduce((sum, d) => sum + d.count, 0)
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="count" nameKey="band" innerRadius="62%" outerRadius="88%"
            paddingAngle={2} stroke="none" isAnimationActive={false}>
            {data.map((entry) => <Cell key={entry.risk} fill={RISK_COLORS[entry.risk]} />)}
          </Pie>
          <Tooltip content={<ChartTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="metric text-2xl font-semibold">{total}</span>
        <span className="text-[10px] uppercase tracking-widest text-muted">assets</span>
      </div>
    </div>
  )
}

export function CostBarChart({ data, height = 240, currency = 'ETB' }: {
  data: { label: string; value: number }[]
  height?: number
  currency?: string
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" horizontal={false} />
          <XAxis type="number" {...axisProps} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
          <YAxis type="category" dataKey="label" {...axisProps} width={132}
            tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)} />
          <Tooltip content={<ChartTooltip unitMap={{ value: currency }} />} />
          <Bar dataKey="value" name={`Cost (${currency})`} fill={PALETTE.brand} radius={[0, 4, 4, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function MonthlyCostChart({ data, height = 240, currency = 'ETB' }: {
  data: { month: string; cost: number; count: number }[]
  height?: number
  currency?: string
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...axisProps} width={52} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
          <Tooltip content={<ChartTooltip unitMap={{ cost: currency }} />} />
          <Bar dataKey="cost" name={`Recorded cost (${currency})`} fill={PALETTE.brand} radius={[4, 4, 0, 0]} barSize={34} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function SeverityBars({ data, height = 180 }: {
  data: { label: string; value: number; color: string }[]
  height?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--c-line))" vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} width={40} allowDecimals={false} />
          <Tooltip content={<ChartTooltip />} />
          <Bar dataKey="value" name="Alerts" radius={[4, 4, 0, 0]} barSize={36}>
            {data.map((entry) => <Cell key={entry.label} fill={entry.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
