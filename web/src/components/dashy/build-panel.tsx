import { Fragment, useEffect, useRef, type ReactNode } from "react"
import { ArrowUpIcon, ChevronRightIcon, CircleCheckIcon, DatabaseIcon, SparklesIcon, XIcon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { Suggestion } from "@/lib/types"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export type Msg =
  | { kind: "intro"; text: ReactNode }
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "status"; text: string; done: boolean }
  | { kind: "error"; text: string }
  | { kind: "suggestions"; from: string; items: Suggestion[] }
  | { kind: "loading-suggestions" }

/** Tiny safe Markdown: paragraphs, bullet lists, **bold** and `code`. */
function Md({ text }: { text: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
      p.startsWith("**") && p.endsWith("**") ? (
        <b key={i} className="font-semibold">
          {p.slice(2, -2)}
        </b>
      ) : p.startsWith("`") && p.endsWith("`") ? (
        <code key={i} className="bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]">
          {p.slice(1, -1)}
        </code>
      ) : (
        <Fragment key={i}>{p}</Fragment>
      ),
    )
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length)
      blocks.push(
        <ul key={blocks.length} className="ml-4 list-disc space-y-1">
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
          ))}
        </ul>,
      )
    list = []
  }
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*[-*]\s+(.*)/)
    if (m) {
      list.push(m[1])
      continue
    }
    flush()
    if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <div className="space-y-2">{blocks}</div>
}

interface Props {
  title: string
  context: string[]
  messages: Msg[]
  busy: boolean
  value: string
  onValue: (v: string) => void
  onSend: () => void
  onPick: (prompt: string) => void
  onClose: () => void
  className?: string
}

export function BuildPanel({ title, context, messages, busy, value, onValue, onSend, onPick, onClose, className }: Props) {
  const t = useT()
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })
  }, [messages])
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    if (value) input.current?.focus()
  }, [value])

  return (
    <div className={cn("bg-background flex h-full min-h-0 flex-col", className)}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <span className="bg-foreground text-background flex size-7 items-center justify-center rounded-lg">
          <SparklesIcon className="size-4" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold">{t("Tanya & build dengan Claude", "Ask & build with Claude")}</div>
          <div className="text-muted-foreground truncate text-xs">{title}</div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("Tutup panel Build", "Close the Build panel")}>
          <XIcon />
        </Button>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-4 text-sm leading-relaxed">
          {messages.map((m, i) => {
            if (m.kind === "intro") return <div key={i} className="text-muted-foreground">{m.text}</div>
            if (m.kind === "user")
              return (
                <div key={i} className="bg-primary text-primary-foreground ml-8 self-end rounded-2xl rounded-br-md px-3.5 py-2 whitespace-pre-wrap">
                  {m.text}
                </div>
              )
            if (m.kind === "assistant") return <Md key={i} text={m.text} />
            if (m.kind === "error")
              return (
                <div key={i} className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-3 py-2">
                  {m.text}
                </div>
              )
            if (m.kind === "status")
              return (
                <div key={i} className="text-muted-foreground flex items-center gap-2 text-xs">
                  {m.done ? <CircleCheckIcon className="text-success size-3.5" /> : <Spinner className="size-3.5" />}
                  {m.text}
                </div>
              )
            if (m.kind === "loading-suggestions")
              return (
                <div key={i} className="text-muted-foreground flex items-center gap-2 text-xs">
                  <Spinner className="size-3.5" /> {t("Menyiapkan saran dari database…", "Preparing suggestions from your database…")}
                </div>
              )
            return (
              <div key={i} className="flex flex-col gap-2">
                <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <DatabaseIcon className="size-3.5" /> {t("Saran dari", "Suggestions from")} {m.from}
                </div>
                <ItemGroup className="gap-2">
                  {m.items.map((s) => (
                    <Item key={s.label} variant="outline" size="sm" asChild>
                      <button type="button" onClick={() => onPick(s.prompt)} className="hover:bg-accent w-full text-left">
                        <ItemContent>
                          <ItemTitle className="font-normal">{s.label}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                          <ChevronRightIcon className="text-muted-foreground size-4" />
                        </ItemActions>
                      </button>
                    </Item>
                  ))}
                </ItemGroup>
              </div>
            )
          })}
        </div>
      </div>

      <form
        className="shrink-0 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault()
          onSend()
        }}
      >
        <div className="focus-within:ring-ring/50 focus-within:border-ring rounded-xl border p-2 transition focus-within:ring-3">
          <Textarea
            ref={input}
            value={value}
            onChange={(e) => onValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                onSend()
              }
            }}
            rows={2}
            placeholder={t("Tanya soal datamu, atau minta Dashy membuat dashboard…", "Ask about your data, or ask Dashy for a dashboard…")}
            aria-label={t("Pesan untuk Dashy", "Message to Dashy")}
            className="max-h-40 min-h-12 resize-none border-0 bg-transparent p-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <div className="flex items-center gap-2 pt-1">
            <div className="flex min-w-0 flex-1 flex-wrap gap-1">
              {context.length ? (
                context.slice(0, 3).map((c) => (
                  <Badge key={c} variant="outline" className="max-w-40 truncate">
                    <DatabaseIcon /> {c}
                  </Badge>
                ))
              ) : (
                <span className="text-muted-foreground text-xs">{t("Belum ada sumber data", "No data source yet")}</span>
              )}
            </div>
            <Button type="submit" size="icon" className="size-8 rounded-full" disabled={busy || !value.trim()} aria-label={t("Kirim", "Send")}>
              {busy ? <Spinner /> : <ArrowUpIcon />}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
