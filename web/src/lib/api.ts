import type {
  App,
  BuildEvent,
  Connection,
  Dashboard,
  DashboardSummary,
  Health,
  SuggestResult,
  WidgetData,
} from "./types"
import { demoBackend } from "./demo"
import { getLang } from "./i18n"

export interface NewConnection {
  kind: string
  name: string
  host: string
  port: string
  database: string
  user: string
  password: string
  ssl: string
}

/** Everything the page asks of a server. Live talks to /api, demo answers from sample data. */
export interface Backend {
  mode: "live" | "demo"
  list(): Promise<{ apps: App[]; dashboards: DashboardSummary[] }>
  dashboard(id: string): Promise<{ dashboard: Dashboard; chat_id: string | null }>
  widget(dashboardId: string, key: string): Promise<WidgetData>
  /** Records behind one clicked item (its label as `key`), from the widget's detail_sql. */
  detail(dashboardId: string, widgetKey: string, key: string | null): Promise<WidgetData>
  undo(id: string): Promise<void>
  renameDashboard(id: string, title: string): Promise<void>
  deleteDashboard(id: string): Promise<void>
  createApp(name: string): Promise<App>
  renameApp(id: string, name: string): Promise<void>
  deleteApp(id: string): Promise<void>
  connections(): Promise<Connection[]>
  addConnection(c: NewConnection): Promise<{ warnings: string[] }>
  deleteConnection(id: string): Promise<void>
  renameConnection(id: string, name: string): Promise<void>
  suggest(): Promise<SuggestResult>
  build(
    body: { message: string; chat_id: string | null; dashboard_id: string | null; app_id: string | null; connection_ids?: string[]; lang?: "id" | "en" },
    onEvent: (e: BuildEvent) => void,
  ): Promise<void>
}

async function call<T>(path: string, opt: RequestInit = {}): Promise<T> {
  const r = await fetch("api/" + path, { headers: { "Content-Type": "application/json" }, ...opt })
  let j: { error?: string } | null = null
  try {
    j = await r.json()
  } catch {
    /* empty or non-JSON body */
  }
  if (!r.ok) throw new Error(j?.error || "HTTP " + r.status)
  return j as T
}
const body = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) })

export const liveBackend: Backend = {
  mode: "live",
  list: () => call("dashboards"),
  dashboard: (id) => call("dashboards?id=" + encodeURIComponent(id)),
  widget: (d, w) => call(`widget?d=${d}&w=${w}`),
  detail: (d, w, key) => call(`widget?d=${d}&w=${w}&detail=1` + (key == null ? "" : "&key=" + encodeURIComponent(key))),
  undo: async (id) => void (await call("dashboards?id=" + id, body("POST", { action: "undo" }))),
  renameDashboard: async (id, title) => void (await call("dashboards?id=" + id, body("PATCH", { title }))),
  deleteDashboard: async (id) => void (await call("dashboards?id=" + id, body("DELETE"))),
  createApp: async (name) => (await call<{ app: App }>("apps", body("POST", { name }))).app,
  renameApp: async (id, name) => void (await call("apps?id=" + id, body("PUT", { name }))),
  deleteApp: async (id) => void (await call("apps?id=" + id, body("DELETE"))),
  connections: async () => (await call<{ connections: Connection[] }>("connections")).connections,
  addConnection: (c) => call("connections", body("POST", { ...c, lang: getLang() })),
  deleteConnection: async (id) => void (await call("connections?id=" + id, body("DELETE"))),
  renameConnection: async (id, name) => void (await call("connections?id=" + id, body("PATCH", { name }))),
  suggest: () => call("suggest"),
  async build(payload, onEvent) {
    // fetch and stream reads reject with a bare TypeError ("network error", "Failed to fetch")
    // when the connection drops; say what happened and how to continue instead.
    const dropped = () =>
      new Error(
        getLang() === "en"
          ? 'The connection to the server dropped. Finished steps are saved; send "continue" to pick up where it stopped.'
          : 'Koneksi ke server terputus. Langkah yang sudah selesai tersimpan; kirim "lanjutkan" untuk meneruskan.',
      )
    let r: Response
    try {
      r = await fetch("api/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    } catch (e) {
      throw e instanceof TypeError ? dropped() : e
    }
    if (!r.ok || !r.body) {
      let j: { error?: string } | null = null
      try {
        j = await r.json()
      } catch {
        /* ignore */
      }
      throw new Error(j?.error || "HTTP " + r.status)
    }
    const rd = r.body.getReader()
    const dec = new TextDecoder()
    let buf = ""
    let finished = false
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>
      try {
        chunk = await rd.read()
      } catch (e) {
        throw e instanceof TypeError ? dropped() : e
      }
      const { value, done } = chunk
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 1)
        if (!line.trim()) continue
        const ev = JSON.parse(line) as BuildEvent
        if (ev.type === "done") finished = true
        onEvent(ev)
      }
    }
    // A stream that stops without "done" was cut off (for example by the server time limit).
    if (!finished) throw dropped()
  },
}

/** Live when /api/health answers (Vercel), demo otherwise (GitHub Pages, file://). */
export async function detect(): Promise<{ backend: Backend; health: Health }> {
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 4000)
    const r = await fetch("api/health", { signal: ctl.signal })
    clearTimeout(t)
    if (r.ok) {
      const h = (await r.json()) as Health
      if (h.mode === "live") return { backend: liveBackend, health: h }
    }
  } catch {
    /* no API here */
  }
  return { backend: demoBackend, health: { mode: "demo", ready: true, env: {}, storage_error: null } }
}
