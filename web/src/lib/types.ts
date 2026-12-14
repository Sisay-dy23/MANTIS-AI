export type Role = 'admin' | 'manager' | 'engineer' | 'technician' | 'analyst'
export type Risk = 'low' | 'medium' | 'high' | 'critical'

export interface User {
  id: number
  email: string
  full_name: string
  role: Role
  role_label: string
  factory_id: number | null
  is_active: boolean
  last_login_at?: string | null
  factory?: string
}

export interface Factory {
  id: number
  name: string
  code: string
  city: string
  country: string
  size_class: string
  machine_count?: number
}

export interface Factor {
  sensor: string
  label: string
  unit: string
  deviation: number
  z_score: number
  latest: number | string
  baseline: number | string
  warning_limit: number | null
  critical_limit: number | null
  trend: number
  direction: string
  contribution: number
  narrative: string
}

export interface Metric {
  key: string
  label: string
  unit: string
  latest: number
  baseline: number
  min: number
  max: number
  z_score: number
  deviation: number
  trend_per_reading: number
  warning_limit: number | null
  critical_limit: number | null
  breach_pct: number
  status: 'normal' | 'warning' | 'critical'
}

export interface Recommendation {
  urgency: string
  actions: string[]
  estimated_window_hours: number
  suggested_parts: string[]
  rationale: string
  kind: string
}

export interface Analysis {
  machine_id: number
  computed_at: string
  health_score: number
  risk_level: Risk
  anomaly_score: number
  confidence: number
  confidence_label: string
  readings_used: number
  factors: Factor[]
  recommendation: Recommendation
  metrics: Metric[]
  model_version: string
  anomaly_method: string
  summary: string
}

export interface Machine {
  id: number
  tag: string
  name: string
  category: string
  factory_id: number
  factory: string
  factory_code: string
  line: string
  manufacturer: string
  model: string
  serial_number: string
  installed_at: string
  operating_hours: number
  status: string
  criticality: number
  limits: Record<string, { warn: number; crit: number }>
  health_score: number | null
  risk_level: Risk | null
  confidence: number | null
  assessed_at: string | null
  anomaly_score: number | null
  primary_factor: string
}

export interface Reading {
  t: string
  vibration_mm_s: number
  temperature_c: number
  pressure_bar: number
  current_a: number
  rpm: number
  operating_hours: number
  source: string
}

export interface Alert {
  id: number
  rule_id: string
  severity: 'critical' | 'warning' | 'info'
  title: string
  description: string
  possible_cause: string
  recommended_action: string
  status: string
  detected_at: string
  acknowledged_at: string | null
  resolved_at: string | null
  resolution_note: string
  machine_id: number
  machine_tag: string
  machine_name: string
  machine_category: string
  factory: string
}

export interface WorkOrder {
  id: number
  machine_id: number
  machine_tag: string
  machine_name: string
  factory: string
  title: string
  task_type: string
  priority: string
  status: string
  stored_status: string
  assigned_to: number | null
  assignee: string | null
  scheduled_for: string | null
  started_at: string | null
  completed_at: string | null
  estimated_hours: number
  actual_hours: number | null
  estimated_cost: number
  actual_cost: number | null
  currency: string
  parts_replaced: { name: string; qty: number; cost?: number }[]
  findings: string
  notes: string
  alert_id: number | null
  created_at: string
}

export interface Dashboard {
  generated_at: string
  data_mode: 'demo' | 'live'
  model_version: string
  kpis: {
    total_machines: number
    healthy_machines: number
    attention_machines: number
    critical_machines: number
    availability_pct: number
    avg_health: number
    predicted_failures: number
    open_alerts: number
    critical_alerts: number
    open_tasks: number
    overdue_tasks: number
    completed_30d: number
    downtime_avoided_hours: number
    downtime_avoided_value: number
    maintenance_cost_30d: number
    maintenance_cost_90d: number
    currency: string
  }
  health_distribution: { band: string; count: number; risk: Risk }[]
  risk_ranking: {
    machine_id: number
    tag: string
    name: string
    category: string
    factory: string
    health_score: number
    risk_level: Risk
    confidence: number
    primary_factor: string
    status: string
  }[]
  factory_performance: {
    factory_id: number
    name: string
    code: string
    machines: number
    critical: number
    available: number
    avg_health: number
    availability_pct: number
    machines_at_risk: number
    cost_30d: number
  }[]
  health_trend: { date: string; avg_health: number; machines: number }[]
  recent_alerts: {
    id: number
    severity: string
    title: string
    status: string
    detected_at: string
    machine_tag: string
    machine_name: string
  }[]
  maintenance_timeline: {
    id: number
    title: string
    status: string
    task_type: string
    machine_tag: string
    date: string
    cost: number | null
  }[]
  cost_by_category: { category: string; cost: number }[]
  projection_basis: string
  roi_assumptions: Record<string, number | string>
}
