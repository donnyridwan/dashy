import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast, Toaster } from "sonner"
import {
  DatabaseIcon,
  CheckIcon,
  ChevronDownIcon,
  HistoryIcon,
  LanguagesIcon,
  InfoIcon,
  LayoutDashboardIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { AppSidebar, type Theme, type TreeAction } from "@/components/dashy/app-sidebar"
import { BuildPanel, type Msg } from "@/components/dashy/build-panel"
import { ConnectionsView } from "@/components/dashy/connections"
import { Home } from "@/components/dashy/home"
import { DashboardBody } from "@/components/dashy/widgets"
import { Badge } from "@/components/reui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { TooltipProvider } from "@/components/ui/tooltip"
import type React from "react"
import { detect, type Backend } from "@/lib/api"
import { relTime } from "@/lib/format"
import { getLang, tr, useLang } from "@/lib/i18n"
import type { App as AppT, Connection, Dashboard, DashboardSummary, Health } from "@/lib/types"

/* ------------------------------------------------------------------ small hooks */

function useHash() {
  const [h, setH] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const on = () => setH(location.hash.slice(1))
    addEventListener("hashchange", on)
    return () => removeEventListener("hashchange", on)
  }, [])
  return h
}

function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const mq = matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [q])
  return m
}

function useTheme(): [Theme, (t: Theme) => void, "light" | "dark"] {
  const [theme, setTheme] = useState<Theme>(() => {
    const p = new URLSearchParams(location.search).get("theme")
    if (p === "dark" || p === "light") return p
    try {
      return (localStorage.getItem("dashy-theme") as Theme) || "light"
    } catch {
      return "light"
    }
  })
  const sysDark = useMedia("(prefers-color-scheme: dark)")
  const resolved = theme === "system" ? (sysDark ? "dark" : "light") : theme
  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark")
    document.documentElement.style.colorScheme = resolved
  }, [resolved])
  const set = (t: Theme) => {
    setTheme(t)
    try {
      localStorage.setItem("dashy-theme", t)
    } catch {
      /* private mode */
    }
  }
  return [theme, set, resolved]
}

const say = (msg: string, tone?: "error") => (tone === "error" ? toast.error(msg) : toast(msg))

/* ------------------------------------------------------------------ app */

type View =
  | { kind: "boot" }
  | { kind: "setup" }
  | { kind: "home"; appId?: string | null }
  | { kind: "conn" }
  | { kind: "new"; appId: string | null }
  | { kind: "dash"; id: string }

export function App() {
  useLang() // re-render everything when the language changes
  const [backend, setBackend] = useState<Backend | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [apps, setApps] = useState<AppT[]>([])
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([])
  const [conns, setConns] = useState<Connection[]>([])
  const [loaded, setLoaded] = useState(false)
  const [dash, setDash] = useState<Dashboard | null>(null)
  const [dashErr, setDashErr] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const [panel, setPanel] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([])
  const [prompt, setPrompt] = useState("")
  const [busy, setBusy] = useState(false)
  // databases this chat may read (sent with every Build request; empty = all)
  const [sessionConns, setSessionConnsState] = useState<string[]>([])
  const scope = useRef<string[]>([])
  const setSessionConns = useCallback((ids: string[]) => {
    scope.current = ids
    setSessionConnsState(ids)
  }, [])
  const [undoAsk, setUndoAsk] = useState(false)
  const chatId = useRef<string | null>(null)
  const pending = useRef<{ text: string; connIds: string[] } | null>(null)
  // the "baru/..." route a request was sent for; other visits to that route show Home
  const [started, setStarted] = useState<string | null>(null)
  const resetToken = useRef(0)
  const hash = useHash()
  useEffect(() => {
    if (!hash.startsWith("baru")) setStarted(null)
  }, [hash])
  const wide = useMedia("(min-width: 1280px)")
  const wideEnough = useMedia("(min-width: 640px)")
  const [theme, setTheme, resolved] = useTheme()

  /* boot */
  useEffect(() => {
    detect().then(({ backend, health }) => {
      setBackend(backend)
      setHealth(health)
    })
  }, [])

  const refresh = useCallback(async () => {
    if (!backend) return
    const [l, c] = await Promise.all([backend.list(), backend.connections()])
    setApps(l.apps)
    setDashboards(l.dashboards)
    setConns(c)
    setLoaded(true)
  }, [backend])

  useEffect(() => {
    if (backend && health?.ready) refresh().catch((e) => say((e as Error).message, "error"))
  }, [backend, health, refresh])

  /* route */
  const view: View = useMemo(() => {
    if (!backend || !health) return { kind: "boot" }
    if (!health.ready) return { kind: "setup" }
    if (!loaded) return { kind: "boot" }
    if (hash === "koneksi") return { kind: "conn" }
    if (hash === "baru" || hash.startsWith("baru/")) {
      const appId = hash.slice(5) || null
      // the new-dashboard page opens once a request was sent from Home; a bare link lands on Home
      return started === hash ? { kind: "new", appId } : { kind: "home", appId }
    }
    if (hash.startsWith("d/")) return { kind: "dash", id: hash.slice(2) }
    return { kind: "home" }
  }, [backend, health, loaded, hash, apps, dashboards, started])

  const dashId = view.kind === "dash" ? view.id : null

  useEffect(() => {
    if (view.kind === "conn") setPanel(false)
  }, [view.kind])

  /* chat */
  const resetChat = useCallback(
    async (d: Dashboard | null) => {
      if (!backend) return
      const token = ++resetToken.current
      if (!conns.length) {
        setMessages([{ kind: "intro", text: tr("Belum ada sumber data. Tambahkan koneksi di halaman Koneksi data dulu.", "No data source yet. Add a connection under Data connections first.") }])
        return
      }
      setMessages([
        {
          kind: "intro",
          text: d ? (
            <>
              {tr("Tanya apa saja soal data di", "Ask anything about the data in")} <b className="text-foreground font-medium">{d.title}</b>
              {tr(", atau minta widget ditambah, diganti, atau dihapus.", ", or ask to add, change or remove widgets.")}
            </>
          ) : (
            tr(
              "Tanya apa saja soal datamu, atau ceritakan dashboard yang kamu mau. Claude melihat tabel kamu dulu dan hanya menjalankan query baca.",
              "Ask anything about your data, or describe the dashboard you want. Claude looks at your tables first and only runs read queries.",
            )
          ),
        },
        { kind: "loading-suggestions" },
      ])
      const used = d ? new Set(d.spec.sections.flatMap((s) => s.widgets.map((w) => w.connection_id))) : null
      let next: Msg
      try {
        const r = await backend.suggest()
        const only = scope.current
        const cs = r.connections.filter((c) => (only.length ? only.includes(c.id) : !used || used.has(c.id) || backend.mode === "demo"))
        const key = d ? "add" : "new"
        const picks: { label: string; prompt: string; from: string }[] = []
        for (let k = 0; k < 4; k++) for (const c of cs) if (c[key][k] && picks.length < 4) picks.push({ ...c[key][k], from: c.name })
        next = picks.length
          ? { kind: "suggestions", from: [...new Set(picks.map((p) => p.from))].join(", "), items: picks }
          : { kind: "intro", text: tr("Belum ada saran untuk database ini. Tulis saja permintaanmu.", "No suggestions for this database yet. Just write your request.") }
      } catch {
        const items = (d ? [tr("Tambahkan perbandingan dengan bulan lalu", "Add a comparison with last month"), tr("Tambahkan tabel 10 data teratas", "Add a table of the top 10")] : [tr("Lihat tabel apa saja yang ada dan sarankan dashboard", "Look at the tables and suggest a dashboard")]).map((t) => ({ label: t, prompt: t }))
        next = { kind: "suggestions", from: "Dashy", items }
      }
      if (token !== resetToken.current) return
      setMessages((m) => m.map((x) => (x.kind === "loading-suggestions" ? next : x)))
    },
    [backend, conns.length],
  )

  /* load the dashboard for the route */
  useEffect(() => {
    if (!backend || !dashId) {
      setDash(null)
      return
    }
    let live = true
    setDashErr(null)
    backend
      .dashboard(dashId)
      .then((r) => {
        if (!live) return
        setDash((prev) => {
          if (prev?.id !== r.dashboard.id) {
            chatId.current = r.chat_id
            // a dashboard's chat starts with the databases its widgets read
            setSessionConns([...new Set(r.dashboard.spec.sections.flatMap((s) => s.widgets.map((w) => w.connection_id)))])
            void resetChat(r.dashboard)
          }
          return r.dashboard
        })
      })
      .catch((e: Error) => live && setDashErr(e.message))
    return () => {
      live = false
    }
    // resetChat is stable enough; re-running on it would reset the chat on every connection refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, dashId, nonce])

  /* a new dashboard opens a fresh chat; a request typed on Home is sent right away */
  useEffect(() => {
    if (view.kind === "new" && backend) {
      chatId.current = null
      setPanel(true)
      const p = pending.current
      setSessionConns(p?.connIds ?? [])
      void resetChat(null)
      if (p) {
        pending.current = null
        void send(p.text, p.connIds)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.kind, view.kind === "new" ? view.appId : null, backend])

  const appOfDash = dash ? (apps.find((a) => a.id === (dash.app_id || dashboards.find((d) => d.id === dash.id)?.app_id)) ?? null) : null
  const usedConns = useMemo(() => {
    if (!dash) return [] as Connection[]
    const used = new Set(dash.spec.sections.flatMap((s) => s.widgets.map((w) => w.connection_id)))
    return conns.filter((c) => used.has(c.id))
  }, [dash, conns])

  function openBuild(prefill?: string) {
    if (!messages.length) void resetChat(view.kind === "dash" ? dash : null)
    setPanel(true)
    if (prefill) setPrompt(prefill)
  }

  async function send(textArg?: string, connectionIds?: string[]) {
    const text = (textArg ?? prompt).trim()
    if (!text || busy || !backend) return
    setBusy(true)
    if (textArg === undefined) setPrompt("")
    setMessages((m) => [...m.filter((x) => x.kind !== "suggestions" && x.kind !== "loading-suggestions"), { kind: "user", text }, { kind: "status", text: tr("Membaca permintaan…", "Reading the request…"), done: false }])
    let steps = 0
    let saved: string | null = null
    const setStatus = (t: string, done = false) =>
      setMessages((m) => {
        const i = m.map((x) => x.kind).lastIndexOf("status")
        if (i < 0) return m
        const c = m.slice()
        c[i] = { kind: "status", text: t, done }
        return c
      })
    // keep the live status line last, after any text the agent writes
    const push = (x: Msg) =>
      setMessages((m) => {
        const i = m.map((y) => y.kind).lastIndexOf("status")
        if (i >= 0 && i === m.length - 1 && !(m[i] as { done: boolean }).done) return [...m.slice(0, i), x, m[i]]
        return [...m, x]
      })
    try {
      await backend.build(
        {
          message: text,
          chat_id: chatId.current,
          dashboard_id: view.kind === "dash" ? (dash?.id ?? null) : null,
          app_id: view.kind === "dash" ? (appOfDash?.id ?? null) : view.kind === "new" ? view.appId : null,
          connection_ids: connectionIds ?? sessionConns,
          lang: getLang(),
        },
        (ev) => {
          if (ev.type === "chat") chatId.current = ev.chat_id
          if (ev.type === "tool") setStatus(`${ev.label} · ${++steps} ${tr("langkah", "steps")}`)
          if (ev.type === "text") push({ kind: "assistant", text: ev.text })
          if (ev.type === "error") push({ kind: "error", text: ev.message })
          if (ev.type === "saved") saved = ev.dashboard_id
        },
      )
      if (steps) setStatus(tr(`Di balik layar · ${steps} langkah selesai`, `Behind the scenes · ${steps} steps done`), true)
      else setMessages((m) => m.filter((x) => !(x.kind === "status" && !x.done)))
      if (saved) {
        await refresh()
        if (location.hash === "#d/" + saved) setNonce((n) => n + 1)
        else location.hash = "#d/" + saved
        say(tr("Dashboard tersimpan", "Dashboard saved"))
      }
    } catch (e) {
      setMessages((m) => [...m.filter((x) => !(x.kind === "status" && !x.done)), { kind: "error", text: tr("Gagal: ", "Failed: ") + (e as Error).message }])
    } finally {
      setBusy(false)
    }
  }

  async function onTree(a: TreeAction) {
    if (!backend) return
    try {
      if (a.kind === "new-app") {
        const app = await backend.createApp(a.name)
        await refresh()
        // back to Home with the new app picked, so the first dashboard starts from the composer
        location.hash = ""
        say(tr(`App “${app.name}” dibuat. Ganti namanya kapan saja lewat menu … di sidebar.`, `App “${app.name}” created. Rename it any time from its … menu in the sidebar.`))
        return
      }
      if (a.kind === "rename-app") await backend.renameApp(a.id, a.name)
      if (a.kind === "rename-dash") await backend.renameDashboard(a.id, a.name)
      if (a.kind === "delete-app" || a.kind === "delete-dash") {
        const gone = a.kind === "delete-app" ? dashboards.filter((d) => d.app_id === a.id).map((d) => d.id) : [a.id]
        if (a.kind === "delete-app") await backend.deleteApp(a.id)
        else await backend.deleteDashboard(a.id)
        await refresh()
        say(a.kind === "delete-app" ? tr("App dihapus", "App deleted") : tr("Dashboard dihapus", "Dashboard deleted"))
        if (dash && gone.includes(dash.id)) {
          setDash(null)
          location.hash = ""
        }
        return
      }
      await refresh()
      if (a.kind === "rename-dash" && dash?.id === a.id) setNonce((n) => n + 1)
    } catch (e) {
      say((e as Error).message, "error")
      throw e
    }
  }

  async function undo() {
    if (!backend || !dash) return
    try {
      await backend.undo(dash.id)
      await refresh()
      setNonce((n) => n + 1)
      say(tr("Versi sebelumnya dikembalikan", "Previous version restored"))
    } catch (e) {
      say((e as Error).message, "error")
    }
  }

  /* ------------------------------------------------------------------ render */

  if (view.kind === "boot")
    return (
      <div className="text-muted-foreground flex min-h-svh items-center justify-center gap-2 text-sm">
        <Spinner /> {tr("Memuat Dashy…", "Loading Dashy…")}
      </div>
    )

  if (view.kind === "setup" && health) return <SetupView health={health} />

  const crumbs =
    view.kind === "conn"
      ? [tr("Koneksi data", "Data connections")]
      : view.kind === "new"
        ? view.appId
          ? [apps.find((a) => a.id === view.appId)?.name ?? "Dashy", tr("Dashboard baru", "New dashboard")]
          : [tr("App baru", "New app")]
        : view.kind === "dash" && dash
          ? [appOfDash?.name ?? dash.app_name ?? "Dashy", dash.title]
          : [tr("Beranda", "Home")]

  const panelTitle = view.kind === "dash" && dash ? dash.title : view.kind === "new" ? tr("Dashboard baru", "New dashboard") : "Dashy"
  const panelEl = (
    <BuildPanel
      title={panelTitle}
      conns={conns}
      picked={sessionConns}
      onPicked={setSessionConns}
      messages={messages}
      busy={busy}
      value={prompt}
      onValue={setPrompt}
      onSend={() => void send()}
      onPick={(p) => setPrompt(p)}
      onClose={() => setPanel(false)}
    />
  )

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar
          mode={backend!.mode}
          apps={apps}
          dashboards={dashboards}
          connections={conns.length}
          route={hash}
          currentDash={view.kind === "dash" ? (dash?.id ?? view.id) : null}
          theme={theme}
          onTheme={setTheme}
          onAction={onTree}
        />
        <SidebarInset className="min-w-0">
          <header className="bg-background/85 sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b px-3 backdrop-blur md:px-4">
            <SidebarTrigger className="text-muted-foreground" />
            <Separator orientation="vertical" className="mx-1 h-4 data-vertical:self-center" />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {crumbs.length > 1 ? <span className="text-muted-foreground hidden shrink-0 text-sm md:inline">{crumbs[0]} /</span> : null}
              <h1 className="truncate text-sm font-semibold">{crumbs[crumbs.length - 1]}</h1>
              {view.kind === "dash" && dash && dash.id === view.id ? (
                <>
                  <span className="text-muted-foreground hidden shrink-0 text-xs lg:inline">
                    v{dash.version || 1} · {relTime(dash.updated_at)}
                  </span>
                  <AboutDashboard dash={dash} conns={usedConns} />
                </>
              ) : null}
              {backend!.mode === "demo" ? (
                <Badge variant="warning-light" size="sm" className="hidden shrink-0 sm:inline-flex">
                  Demo
                </Badge>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {view.kind === "dash" && dash ? (
                <>
                  {dash.version > 1 && wideEnough ? (
                    <IconAction label={tr("Kembalikan versi sebelumnya", "Restore the previous version")} onClick={() => setUndoAsk(true)}>
                      <HistoryIcon />
                    </IconAction>
                  ) : null}
                  <IconAction label={tr("Muat ulang data", "Reload data")} onClick={() => setNonce((n) => n + 1)}>
                    <RefreshCwIcon />
                  </IconAction>
                </>
              ) : null}
              {view.kind !== "conn" && view.kind !== "home" && !(panel && wide) ? (
                <Button size="sm" className="ml-1" onClick={() => openBuild()}>
                  <SparklesIcon /> {tr("Build", "Build")}
                </Button>
              ) : null}
              <LanguageMenu />
            </div>
          </header>

          <main className="flex flex-1 flex-col gap-4 p-3 md:p-4">
            {view.kind === "conn" ? (
              <ConnectionsView backend={backend!} connections={conns} onChanged={refresh} toast={say} />
            ) : view.kind === "dash" ? (
              dashErr ? (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <TriangleAlertIcon />
                    </EmptyMedia>
                    <EmptyTitle>{tr("Dashboard tidak bisa dimuat", "The dashboard could not be loaded")}</EmptyTitle>
                    <EmptyDescription>{dashErr}</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button variant="outline" onClick={() => setNonce((n) => n + 1)}>
                      <RefreshCwIcon /> {tr("Coba lagi", "Try again")}
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : !dash || dash.id !== view.id ? (
                <DashSkeleton />
              ) : (
                <>
                  <DashboardBody backend={backend!} dash={dash} nonce={nonce} onAsk={(p) => openBuild(p)} />
                </>
              )
            ) : view.kind === "new" ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SparklesIcon />
                  </EmptyMedia>
                  <EmptyTitle>{tr("Dashboard baru", "New dashboard")}</EmptyTitle>
                  <EmptyDescription>
                    {conns.length
                      ? tr(
                          "Tulis di panel Build apa yang mau kamu lihat, misalnya “pendapatan per bulan dan pelanggan teratas”. Dashboard muncul di sini setelah Claude menyimpannya.",
                          "Write in the Build panel what you want to see, for example “revenue per month and top customers”. The dashboard appears here once Claude saves it.",
                        )
                      : tr("Belum ada sumber data. Tambahkan koneksi dulu di halaman Koneksi data.", "No data source yet. Add a connection under Data connections first.")}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  {conns.length ? (
                    <Button onClick={() => openBuild()}>
                      <SparklesIcon /> {tr("Buka panel Build", "Open the Build panel")}
                    </Button>
                  ) : (
                    <Button asChild>
                      <a href="#koneksi">
                        <DatabaseIcon /> {tr("Buka Koneksi data", "Open Data connections")}
                      </a>
                    </Button>
                  )}
                </EmptyContent>
              </Empty>
            ) : (
              <Home
                backend={backend!}
                apps={apps}
                conns={conns}
                appId={view.kind === "home" ? (view.appId ?? null) : null}
                onStart={(text, connIds, appId) => {
                  pending.current = { text, connIds }
                  const h = appId ? "baru/" + appId : "baru"
                  setStarted(h)
                  location.hash = "#" + h
                }}
              />
            )}
          </main>
        </SidebarInset>

        {wide ? (
          panel ? (
            <aside className="bg-background sticky top-2 m-2 ml-0 h-[calc(100svh-1rem)] w-[380px] shrink-0 overflow-hidden rounded-xl border shadow-sm" aria-label="Build">
              {panelEl}
            </aside>
          ) : null
        ) : (
          <Sheet open={panel} onOpenChange={setPanel}>
            <SheetContent side="right" showCloseButton={false} className="w-full gap-0 p-0 data-[side=right]:w-full sm:data-[side=right]:max-w-md">
              <SheetTitle className="sr-only">{tr("Tanya & build dengan Claude", "Ask & build with Claude")}</SheetTitle>
              <SheetDescription className="sr-only">{tr("Tanya soal data atau minta Claude membuat dan mengubah dashboard", "Ask about your data or have Claude build and change dashboards")}</SheetDescription>
              {panelEl}
            </SheetContent>
          </Sheet>
        )}

        <AlertDialog open={undoAsk} onOpenChange={setUndoAsk}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{tr("Kembalikan versi sebelumnya?", "Restore the previous version?")}</AlertDialogTitle>
              <AlertDialogDescription>{tr("Dashboard kembali ke susunan sebelum perubahan terakhir. Versi sekarang tetap tersimpan di riwayat, jadi bisa dikembalikan lagi.", "The dashboard goes back to how it was before the last change. The current version stays in the history, so you can bring it back.")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{tr("Batal", "Cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={() => void undo()}>{tr("Kembalikan", "Restore")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SidebarProvider>
      <Toaster theme={resolved} position="bottom-center" />
    </TooltipProvider>
  )
}

/** Language switch at the right end of the header. */
function LanguageMenu() {
  const { lang, setLang } = useLang()
  const opts = [
    ["id", "Bahasa Indonesia", "ID"],
    ["en", "English", "EN"],
  ] as const
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground ml-1 gap-1.5 px-2" aria-label={tr("Ganti bahasa", "Change language")}>
          <LanguagesIcon />
          <span className="text-xs font-medium">{lang.toUpperCase()}</span>
          <ChevronDownIcon className="size-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {opts.map(([v, label, short]) => (
          <DropdownMenuItem key={v} onSelect={() => setLang(v)}>
            <span className="text-muted-foreground w-6 text-xs font-medium">{short}</span>
            {label}
            {lang === v ? <CheckIcon className="ml-auto" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onClick} aria-label={label}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Description, section notes and sources live here instead of stacked above the widgets. */
function AboutDashboard({ dash, conns }: { dash: Dashboard; conns: Connection[] }) {
  const notes = dash.spec.sections.filter((s) => s.note)
  const count = dash.spec.sections.reduce((n, s) => n + s.widgets.length, 0)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-xs" className="text-muted-foreground shrink-0" aria-label={tr("Tentang dashboard ini", "About this dashboard")}>
          <InfoIcon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Frame spacing="sm" className="rounded-[inherit] border-0">
          <FrameHeader>
            <FrameTitle>{dash.title}</FrameTitle>
            {dash.description ? <FrameDescription className="text-xs">{dash.description}</FrameDescription> : null}
          </FrameHeader>
          <FramePanel className="flex flex-col gap-3 text-xs">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-muted-foreground">{tr("Versi", "Version")}</dt>
              <dd>
                {dash.version || 1}, {relTime(dash.updated_at)}
              </dd>
              <dt className="text-muted-foreground">Widget</dt>
              <dd>{count}</dd>
              {conns.length ? (
                <>
                  <dt className="text-muted-foreground">{tr("Sumber", "Sources")}</dt>
                  <dd>{conns.map((c) => c.name).join(", ")}</dd>
                </>
              ) : null}
            </dl>
            {notes.length ? (
              <div className="flex flex-col gap-2 border-t pt-3">
                {notes.map((s, i) => (
                  <div key={i}>
                    <div className="font-medium">{s.title}</div>
                    <div className="text-muted-foreground">{s.note}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </FramePanel>
        </Frame>
      </PopoverContent>
    </Popover>
  )
}

function DashSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  )
}

function SetupView({ health }: { health: Health }) {
  const rows: [string, string][] = [
    ["DASHY_DATABASE_URL", tr("Database Postgres milik Dashy untuk menyimpan koneksi dan dashboard.", "Dashy's own Postgres database for connections and dashboards.")],
    ["DASHY_SECRET", tr("Kunci acak untuk mengenkripsi password database.", "A random key that encrypts database passwords.")],
    ["ANTHROPIC_API_KEY", tr("API key Claude dari console.anthropic.com.", "A Claude API key from console.anthropic.com.")],
  ]
  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Setup Dashy</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {tr(
            "Server Dashy sudah jalan, tapi beberapa environment variable belum diisi di Vercel (Project → Settings → Environment Variables). Setelah diisi, redeploy lalu muat ulang halaman ini.",
            "The Dashy server is running, but some environment variables are not set in Vercel (Project → Settings → Environment Variables). Set them, redeploy, then reload this page.",
          )}
        </p>
      </div>
      <ItemGroup className="gap-2">
        {rows.map(([k, d]) => (
          <div key={k} className="rounded-lg border">
            <ItemContent className="p-3">
              <ItemTitle className="font-mono text-xs">
                {k}
                <Badge variant={health.env[k] ? "success-light" : "warning-light"} size="sm">
                  {health.env[k] ? tr("Terisi", "Set") : tr("Belum", "Missing")}
                </Badge>
              </ItemTitle>
              <ItemDescription>{d}</ItemDescription>
            </ItemContent>
          </div>
        ))}
      </ItemGroup>
      {health.storage_error ? <p className="text-destructive text-sm">{tr("Penyimpanan belum bisa dipakai:", "Storage is not usable yet:")} {health.storage_error}</p> : null}
    </div>
  )
}
