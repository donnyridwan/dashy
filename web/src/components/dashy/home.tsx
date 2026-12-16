// Home: one big composer ("what do you want to build?") and the user's apps below it.
import { useEffect, useRef, useState } from "react"
import { ArrowUpIcon, CheckIcon, DatabaseIcon, PlusIcon, SparklesIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { Backend } from "@/lib/api"
import type { App, Connection, Suggestion } from "@/lib/types"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

interface Props {
  backend: Backend
  apps: App[]
  conns: Connection[]
  onStart: (text: string, connIds: string[], appId: string | null) => void
  /** the app a new dashboard goes into (from an app's "Dashboard baru" link); null starts a new app */
  appId: string | null
}

export function Home({ backend, apps, conns, onStart, appId }: Props) {
  const [text, setText] = useState("")
  const [picked, setPicked] = useState<string[]>(() => conns.map((c) => c.id))
  const [sugs, setSugs] = useState<Suggestion[]>([])
  const box = useRef<HTMLTextAreaElement>(null)
  const t = useT()

  useEffect(() => setPicked(conns.map((c) => c.id)), [conns])
  useEffect(() => {
    if (appId) box.current?.focus()
  }, [appId])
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

  const target = appId ? (apps.find((a) => a.id === appId) ?? null) : null
  const ready = conns.length > 0 && picked.length > 0
  const submit = () => {
    const v = text.trim()
    if (!v || !ready) return
    onStart(v, picked.length === conns.length ? [] : picked, target?.id ?? null)
  }

  return (
    <div className="relative -m-3 flex flex-1 flex-col md:-m-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-70 dark:opacity-40"
        style={{ background: "radial-gradient(60% 100% at 50% 0%, color-mix(in oklch, var(--chart-2) 22%, transparent), transparent 70%)" }}
      />
      <div className="relative mx-auto my-auto flex w-full max-w-3xl flex-col items-center px-4 py-12 text-center md:pb-24">
        <h1 className="text-3xl font-semibold tracking-tight text-balance md:text-5xl">{t("Mau bikin dashboard apa?", "What do you want to build?")}</h1>
        <p className="text-muted-foreground mt-3 max-w-xl text-base text-balance">
          {t(
            "Ceritakan dashboard yang kamu mau, atau tanyakan sesuatu soal datamu. Dashy menyusunnya dari koneksi datamu.",
            "Describe a dashboard, or ask a question about your data. Dashy builds it from your data connections.",
          )}
        </p>
        {target ? (
          <div className="bg-background/70 text-muted-foreground mt-4 inline-flex items-center gap-2 rounded-full border py-1 pr-1 pl-3 text-xs backdrop-blur">
            {t("Dashboard baru masuk ke", "New dashboard goes into")} <b className="text-foreground font-medium">{target.name}</b>
            <a href="#" className="hover:bg-accent hover:text-foreground rounded-full p-1" aria-label={t("Buat sebagai app baru", "Start a new app instead")}>
              <XIcon className="size-3" />
            </a>
          </div>
        ) : null}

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
            placeholder={conns.length ? t("Minta Dashy membuat dashboard pengeluaran per kategori per bulan…", "Ask Dashy for a dashboard of spending per category per month…") : t("Sambungkan database dulu di Koneksi data.", "Connect a database first under Data connections.")}
            aria-label={t("Ceritakan dashboard yang kamu mau", "Describe the dashboard you want")}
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
                  title={on ? t(`Jangan pakai ${c.name}`, `Don't use ${c.name}`) : t(`Pakai ${c.name}`, `Use ${c.name}`)}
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
              <PlusIcon className="size-3.5" /> {conns.length ? t("Tambah", "Add") : t("Tambah sumber data", "Add a data source")}
            </a>
            <Button type="submit" size="icon" className="ml-auto size-9 rounded-full" disabled={!text.trim() || !ready} aria-label={t("Kirim", "Send")}>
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
