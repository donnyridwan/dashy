// Home: one big composer ("what do you want to build?") and the user's apps below it.
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUpIcon, CheckIcon, ChevronDownIcon, DatabaseIcon, FolderIcon, PlusIcon, SparklesIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuGroup, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import type { Backend } from "@/lib/api"
import type { App, Connection, DashboardSummary, Suggestion } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Props {
  backend: Backend
  apps: App[]
  dashboards: DashboardSummary[]
  conns: Connection[]
  onStart: (text: string, connIds: string[], appId: string | null) => void
  onNewApp: () => void
  /** an app just created elsewhere; pick it and focus the composer */
  preferAppId?: string | null
}

export function Home({ backend, apps, dashboards, conns, onStart, onNewApp, preferAppId }: Props) {
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<string[]>(() => conns.map((c) => c.id))
  const [appId, setAppId] = useState<string | null>(null)
  const [sugs, setSugs] = useState<Suggestion[]>([])
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setPicked(conns.map((c) => c.id)), [conns])
  useEffect(() => {
    if (!preferAppId) return
    setAppId(preferAppId)
    box.current?.focus()
  }, [preferAppId])
  useEffect(() => {
    if (!conns.length) return
    let live = true
    backend
      .suggest()
      .then((r) => {
        if (!live) return
        const out: Suggestion[] = []
        for (let k = 0; k < 3; k++) for (const c of r.connections) if (c.new[k] && out.length < 3) out.push(c.new[k])
        setSugs(out)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [backend, conns.length])

  // apps, most recently edited first
  const cards = useMemo(
    () =>
      apps
        .map((a) => {
          const ds = dashboards.filter((d) => d.app_id === a.id)
          const last = ds.map((d) => d.updated_at).sort().at(-1) ?? null
          return { a, ds, last }
        })
        .sort((x, y) => (y.last ?? "").localeCompare(x.last ?? "")),
    [apps, dashboards],
  )
  const target = apps.find((a) => a.id === appId) ?? cards[0]?.a ?? null
  const ready = conns.length > 0 && picked.length > 0
  const submit = () => {
    const t = text.trim()
    if (!t || !ready) return
    onStart(t, picked.length === conns.length ? [] : picked, target?.id ?? null)
  }

  return (
    <div className="relative -m-3 flex flex-1 flex-col md:-m-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-70 dark:opacity-40"
        style={{ background: "radial-gradient(60% 100% at 50% 0%, color-mix(in oklch, var(--chart-2) 22%, transparent), transparent 70%)" }}
      />
      <div className="relative mx-auto my-auto flex w-full max-w-3xl flex-col items-center px-4 py-12 text-center md:pb-24">
        <h1 className="text-3xl font-semibold tracking-tight text-balance md:text-5xl">Mau bikin dashboard apa?</h1>
        <p className="text-muted-foreground mt-3 max-w-xl text-base text-balance">
          Ceritakan dashboard yang kamu mau, atau tanyakan sesuatu soal datamu. Dashy menyusunnya dari koneksi datamu.
        </p>

        <form
          className="bg-card focus-within:ring-ring/30 mt-10 w-full rounded-2xl border p-3 text-left shadow-lg shadow-black/5 transition focus-within:ring-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            rows={3}
            disabled={!conns.length}
            placeholder={conns.length ? "Minta Dashy membuat dashboard pengeluaran per kategori per bulan…" : "Sambungkan database dulu di Koneksi data."}
            aria-label="Ceritakan dashboard yang kamu mau"
            className="min-h-24 resize-none border-0 bg-transparent p-1 text-base shadow-none focus-visible:ring-0 md:text-base dark:bg-transparent"
          />
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {conns.map((c) => {
              const on = picked.includes(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  title={on ? `Jangan pakai ${c.name}` : `Pakai ${c.name}`}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                  className={cn(
                    "inline-flex h-8 max-w-56 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
                    on ? "bg-primary/5 border-primary/30 text-foreground" : "text-muted-foreground hover:text-foreground border-dashed",
                  )}
                >
                  <DatabaseIcon className="size-3.5 shrink-0" />
                  <span className="truncate">{c.name}</span>
                  {on ? <CheckIcon className="size-3.5 shrink-0" /> : null}
                </button>
              )
            })}
            <a
              href="#koneksi"
              className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed px-3 text-sm transition-colors"
            >
              <PlusIcon className="size-3.5" /> {conns.length ? "Tambah" : "Tambah sumber data"}
            </a>
            {apps.length ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="text-muted-foreground rounded-full">
                    <FolderIcon />
                    <span className="max-w-40 truncate">{target?.name}</span>
                    <ChevronDownIcon className="opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Simpan di app</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  {apps.map((a) => (
                    <DropdownMenuItem key={a.id} onSelect={() => setAppId(a.id)}>
                      <FolderIcon /> <span className="truncate">{a.name}</span>
                      {a.id === target?.id ? <CheckIcon className="ml-auto" /> : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onNewApp}>
                    <PlusIcon /> App baru
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button type="submit" size="icon" className="ml-auto size-9 rounded-full" disabled={!text.trim() || !ready} aria-label="Kirim">
              <ArrowUpIcon />
            </Button>
          </div>
        </form>

        {sugs.length ? (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {sugs.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setText(s.prompt)
                  box.current?.focus()
                }}
                className="bg-background/70 text-muted-foreground hover:text-foreground hover:bg-accent inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur transition-colors"
              >
                <SparklesIcon className="size-3" /> {s.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

    </div>
  )
}
