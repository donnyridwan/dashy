// Home: one big composer ("what do you want to build?") and the user's apps below it.
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUpIcon, CheckIcon, ChevronDownIcon, DatabaseIcon, FolderIcon, LayoutGridIcon, PlusIcon, SparklesIcon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame"
import { IconTile } from "@/components/reui/icon-tile"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuGroup, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import type { Backend } from "@/lib/api"
import { relAgo } from "@/lib/format"
import type { App, Connection, DashboardSummary, Suggestion } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Props {
  backend: Backend
  apps: App[]
  dashboards: DashboardSummary[]
  conns: Connection[]
  onStart: (text: string, connIds: string[], appId: string | null) => void
  onNewApp: () => void
}

export function Home({ backend, apps, dashboards, conns, onStart, onNewApp }: Props) {
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<string[]>(() => conns.map((c) => c.id))
  const [appId, setAppId] = useState<string | null>(null)
  const [sugs, setSugs] = useState<Suggestion[]>([])
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => setPicked(conns.map((c) => c.id)), [conns])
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
      <div className="relative mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-16 pb-10 text-center md:pt-24">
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
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={!conns.length}>
                  <DatabaseIcon />
                  {picked.length === conns.length ? `${conns.length} sumber data` : `${picked.length} dari ${conns.length} sumber`}
                  <ChevronDownIcon className="opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-72 p-1">
                <div className="text-muted-foreground px-2 py-1.5 text-xs font-medium">Pakai sumber data</div>
                {conns.map((c) => {
                  const on = picked.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                      className="hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
                    >
                      <span className={cn("flex size-4 items-center justify-center rounded border", on && "bg-primary border-primary text-primary-foreground")}>
                        {on ? <CheckIcon className="size-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="text-muted-foreground text-xs">{c.summary.database}</span>
                    </button>
                  )
                })}
                <a href="#koneksi" className="text-muted-foreground hover:bg-accent hover:text-foreground mt-1 flex items-center gap-2 rounded-md border-t px-2 py-1.5 text-sm">
                  <PlusIcon className="size-4" /> Tambah sumber data
                </a>
              </PopoverContent>
            </Popover>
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
        ) : !conns.length ? (
          <Button asChild variant="outline" className="mt-4 rounded-full">
            <a href="#koneksi">
              <DatabaseIcon /> Buka Koneksi data
            </a>
          </Button>
        ) : null}
      </div>

      <section className="relative mx-auto w-full max-w-6xl px-4 pb-10 md:px-6">
        <Frame spacing="sm">
          <FrameHeader className="flex-row items-center gap-3">
            <FrameTitle className="flex-1 font-medium">App kamu</FrameTitle>
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onNewApp}>
              <PlusIcon /> App baru
            </Button>
          </FrameHeader>
          {cards.length ? (
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map(({ a, ds, last }) => (
                <FramePanel key={a.id} className="p-0 transition-shadow hover:shadow-md">
                  <a href={ds[0] ? `#d/${ds[0].id}` : `#baru/${a.id}`} className="flex flex-col gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <IconTile variant="frame" size="default">
                        <LayoutGridIcon />
                      </IconTile>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{a.name}</div>
                        <div className="text-muted-foreground truncate text-xs">
                          {ds.length} dashboard{last ? ` · diedit ${relAgo(last)}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex min-h-5 flex-wrap gap-1.5">
                      {ds.slice(0, 2).map((d) => (
                        <Badge key={d.id} variant="outline" className="max-w-full truncate font-normal">
                          {d.title}
                        </Badge>
                      ))}
                      {ds.length > 2 ? (
                        <Badge variant="outline" className="font-normal">
                          +{ds.length - 2}
                        </Badge>
                      ) : null}
                      {!ds.length ? <span className="text-muted-foreground text-xs">Belum ada dashboard</span> : null}
                    </div>
                  </a>
                </FramePanel>
              ))}
            </div>
          ) : (
            <FramePanel className="text-muted-foreground p-8 text-center text-sm">Belum ada app. Tulis permintaan di atas, Dashy akan membuatkan app pertamamu.</FramePanel>
          )}
        </Frame>
      </section>
    </div>
  )
}
