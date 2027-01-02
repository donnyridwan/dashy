export type Format = "number" | "currency_idr" | "percent"
export type WidgetType = "kpi" | "line" | "area" | "bar" | "stacked_bar" | "combo" | "diverging" | "donut" | "pie" | "progress" | "spark" | "tracker" | "table"

export interface Widget {
  type: WidgetType
  title: string
  subtitle: string
  connection_id: string
  sql?: string
  /** Drill-down query behind the detail popup; empty when the widget has none. */
  detail_sql?: string
  format: Format
  span: 1 | 2
  target: number | null
  columns: { name: string; format: Format }[]
}

export interface Section {
  title: string
  note: string
  widgets: Widget[]
}

export interface Spec {
  title: string
  description: string
  sections: Section[]
}

export interface App {
  id: string
  name: string
}

export interface DashboardSummary {
  id: string
  app_id: string
  title: string
  description: string
  updated_at: string
}

export interface Dashboard extends DashboardSummary {
  spec: Spec
  version: number
  app_name?: string
}

export interface Connection {
  id: string
  name: string
  kind: string
  summary: { host: string; port?: number; database: string; user: string; ssl?: string }
}

export interface WidgetData {
  columns: string[]
  rows: Record<string, unknown>[]
  truncated?: boolean
}

export interface Suggestion {
  label: string
  prompt: string
}

export interface SuggestResult {
  connections: { id: string; name: string; new: Suggestion[]; add: Suggestion[] }[]
}

export interface Health {
  mode: "live" | "demo"
  ready: boolean
  env: Record<string, boolean>
  storage_error: string | null
}

export type BuildEvent =
  | { type: "chat"; chat_id: string }
  | { type: "tool"; label: string }
  | { type: "text"; text: string }
  | { type: "error"; message: string }
  | { type: "saved"; dashboard_id: string }
  | { type: "done" }
  | { type: "ping" }
