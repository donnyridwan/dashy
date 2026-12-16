// Dashboard renderer in the ReUI block idiom: one stats strip for every KPI, and each
// other widget as a Frame (title row on the frame, content on a raised panel).
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, XAxis, YAxis } from "recharts"
import { type ColumnDef, type PaginationState, type SortingState, useTable } from "@tanstack/react-table"
import {
  CodeIcon,
  InfoIcon,
  MoreHorizontalIcon,
  RefreshCwIcon,
  SearchIcon,
  SparklesIcon,
  TrashIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { DataGrid, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Backend } from "@/lib/api"
import { columnFormat, fmtFull, fmtLabel, fmtv, isNum, num } from "@/lib/format"
import type { Dashboard, Format, Widget, WidgetData } from "@/lib/types"
import { tr, useLang } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-7)", "var(--chart-8)"]

/* ------------------------------------------------------------------ data */

type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ok"; data: WidgetData }

function useWidgetData(backend: Backend, dashId: string, key: string, nonce: number): [Load, () => void] {
  const [load, setLoad] = useState<Load>({ state: "loading" })
  const [own, setOwn] = useState(0)
  useEffect(() => {
    let live = true
    setLoad({ state: "loading" })
    backend
      .widget(dashId, key)
      .then((data) => live && setLoad({ state: "ok", data }))
      .catch((e: Error) => live && setLoad({ state: "error", message: e.message }))
    return () => {
      live = false
    }
  }, [backend, dashId, key, nonce, own])
  return [load, () => setOwn((n) => n + 1)]
}

const numericSeries = (d: WidgetData, max = 3) => d.columns.slice(1).filter((c) => d.rows.some((r) => isNum(r[c]))).slice(0, max)

/* ------------------------------------------------------------------ widget menu */

function WidgetMenu({ w, onReload, onAsk }: { w: Widget; onReload: () => void; onAsk: (p: string) => void }) {
  const [sql, setSql] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground -me-1" aria-label={tr(`Opsi ${w.title}`, `Options for ${w.title}`)}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => onAsk(tr(`Ubah widget "${w.title}": `, `Change the widget "${w.title}": `))}>
              <SparklesIcon /> {tr("Ubah dengan Dashy", "Change with Dashy")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReload}>
              <RefreshCwIcon /> {tr("Muat ulang data", "Reload data")}
            </DropdownMenuItem>
            {w.sql ? (
              <DropdownMenuItem onSelect={() => setSql(true)}>
                <CodeIcon /> {tr("Lihat query", "View query")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onAsk(tr(`Hapus widget "${w.title}" dari dashboard ini.`, `Remove the widget "${w.title}" from this dashboard.`))}>
            <TrashIcon /> {tr("Minta hapus widget", "Ask to remove widget")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {w.sql ? (
        <Dialog open={sql} onOpenChange={setSql}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{w.title}</DialogTitle>
              <DialogDescription>{tr("Query baca yang dijalankan untuk widget ini.", "The read query this widget runs.")}</DialogDescription>
            </DialogHeader>
            <pre className="bg-muted max-h-[60vh] overflow-auto rounded-lg p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">{w.sql}</pre>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

function Info({ text }: { text: string }) {
  if (!text) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="text-muted-foreground/70 hover:text-foreground inline-flex shrink-0" aria-label={text}>
          <InfoIcon className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{text}</TooltipContent>
    </Tooltip>
  )
}

function Dots({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  if (items.length < 2) return null
  return (
    <div className="text-muted-foreground hidden items-center gap-3 text-xs @lg/w:flex">
      {items.map((i) => (
        <span key={i.label} className="inline-flex max-w-32 items-center gap-1.5">
          <span className={cn("size-2 shrink-0 rounded-full", i.dashed && "opacity-60")} style={{ background: i.color }} />
          <span className="truncate">{i.label}</span>
        </span>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ frame shell */

function WidgetFrame({
  w,
  load,
  onReload,
  onAsk,
  aside,
  footer,
  className,
  children,
  flushPanel,
}: {
  w: Widget
  load: Load
  onReload: () => void
  onAsk: (p: string) => void
  aside?: ReactNode
  footer?: ReactNode
  className?: string
  children: ReactNode
  flushPanel?: boolean
}) {
  const ok = load.state === "ok" && load.data.rows.length > 0
  let body = children
  if (load.state === "loading") body = <Skeleton className="h-[220px] w-full rounded-lg" />
  else if (load.state === "error") body = <Empty tone="error">{tr("Query gagal:", "Query failed:")} {load.message}</Empty>
  else if (!ok) body = <Empty>{tr("Query berjalan, tapi tidak ada baris untuk ditampilkan.", "The query ran but returned no rows to show.")}</Empty>
  return (
    <Frame spacing="sm" className={cn("@container/w min-w-0", className)}>
      <FrameHeader className="min-h-10 flex-row items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <FrameTitle className="truncate font-medium">{w.title}</FrameTitle>
          <Info text={w.subtitle} />
        </div>
        {ok ? aside : null}
        <WidgetMenu w={w} onReload={onReload} onAsk={onAsk} />
      </FrameHeader>
      <FramePanel className={cn("flex flex-col", flushPanel && ok && "p-0")}>{body}</FramePanel>
      {footer && ok ? <FrameFooter>{footer}</FrameFooter> : null}
    </Frame>
  )
}

function Empty({ children, tone }: { children: ReactNode; tone?: "error" }) {
  return (
    <div className={cn("flex min-h-40 flex-1 items-center justify-center p-4 text-center text-sm", tone === "error" ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ stats strip (all KPIs) */

const DELTA = /^([+\-−])\s?([\d.,]+\s?(?:%|pt|poin))\s*(.*)$/i
const LOWER_IS_BETTER = /retur|biaya|beban|churn|terlambat|keluhan|gagal|pengeluaran|melewati|lewat|hutang|utang|piutang|komplain/i

function StatCell({ backend, dash, w, k, nonce }: { backend: Backend; dash: Dashboard; w: Widget; k: string; nonce: number }) {
  const [load] = useWidgetData(backend, dash.id, k, nonce)
  let value: ReactNode = <Skeleton className="h-7 w-24" />
  let delta: ReactNode = null
  let note: ReactNode = null
  if (load.state === "error") {
    value = <span className="text-muted-foreground">—</span>
    note = <span className="text-destructive">{tr("Query gagal", "Query failed")}</span>
  }
  if (load.state === "ok") {
    const { columns, rows } = load.data
    const r = rows[0] ?? {}
    value = fmtv(r[columns[0]], w.format)
    const extra = columns[1] != null && r[columns[1]] != null ? String(r[columns[1]]) : null
    const m = extra?.match(DELTA)
    if (m) {
      const up = m[1] === "+"
      const good = LOWER_IS_BETTER.test(w.title) ? !up : up
      delta = (
        <Badge variant={good ? "success-light" : "destructive-light"} size="sm">
          {up ? <TrendingUpIcon /> : <TrendingDownIcon />}
          {up ? "+" : "−"}
          {m[2]}
        </Badge>
      )
      note = m[3] || null
    } else note = extra
  }
  return (
    <div className="bg-card flex min-w-0 flex-col gap-1.5 p-4">
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground truncate text-xs font-medium">{w.title}</span>
        <Info text={w.subtitle} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
        {delta}
      </div>
      {note ? <span className="text-muted-foreground line-clamp-1 text-xs">{note}</span> : null}
    </div>
  )
}

function StatsStrip({ backend, dash, items, nonce }: { backend: Backend; dash: Dashboard; items: { w: Widget; k: string }[]; nonce: number }) {
  const n = items.length
  const cols = n <= 4 ? n : n === 5 ? 5 : n === 6 ? 3 : 4
  return (
    <Frame spacing="sm">
      <FramePanel className="p-0">
        <div
          className={cn(
            "bg-border grid grid-cols-1 gap-px @md/dash:grid-cols-2",
            cols === 3 && "@4xl/dash:grid-cols-3",
            cols === 4 && "@4xl/dash:grid-cols-4",
            cols === 5 && "@4xl/dash:grid-cols-5",
          )}
        >
          {items.map(({ w, k }) => (
            <StatCell key={k} backend={backend} dash={dash} w={w} k={k} nonce={nonce} />
          ))}
          {/* close the hairline grid when the last row is short */}
          {Array.from({ length: (cols - (n % cols)) % cols }).map((_, i) => (
            <div key={i} className="bg-card hidden @4xl/dash:block" />
          ))}
          {n % 2 === 1 ? <div className="bg-card hidden @md/dash:block @4xl/dash:hidden" /> : null}
        </div>
      </FramePanel>
    </Frame>
  )
}

/* ------------------------------------------------------------------ line / area */

function TooltipRow({ k, label, value }: { k: string; label: string; value: string }) {
  return (
    <div className="flex w-full items-center justify-between gap-3">
      <div className="flex items-center gap-1.5">
        <div className="h-2.5 w-2.5 shrink-0 rounded-xs bg-(--color-bg)" style={{ "--color-bg": `var(--color-${k})` } as CSSProperties} />
        <span className="text-muted-foreground">{label}</span>
      </div>
      <span className="text-foreground font-semibold tabular-nums">{value}</span>
    </div>
  )
}

const axisWidth = (labels: string[]) => Math.min(96, Math.max(32, Math.max(...labels.map((l) => l.length)) * 7.8 + 16))

function lineModel(w: Widget, d: WidgetData) {
  const series = numericSeries(d)
  const many = d.rows.length > 24
  const data = d.rows.map((r) => {
    const o: Record<string, unknown> = { label: fmtLabel(r[d.columns[0]], many) }
    series.forEach((c, k) => (o["s" + k] = isNum(r[c]) ? Number(r[c]) : null))
    return o
  })
  const first = data.map((o) => o.s0 as number | null).filter((v): v is number => v != null)
  const config = Object.fromEntries(series.map((c, k) => ["s" + k, { label: c, color: COLORS[k] }])) satisfies ChartConfig
  return { series, data, first, config, w }
}

function LineBody({ m }: { m: ReturnType<typeof lineModel> }) {
  const { series, data, first, config, w } = m
  if (!series.length || !first.length) return <Empty>{tr("Query tidak punya kolom angka untuk digambar.", "The query has no numeric column to plot.")}</Empty>
  const vals = data.flatMap((o) => series.map((_, k) => o["s" + k] as number | null)).filter((v): v is number => v != null)
  if (w.target != null) vals.push(w.target)
  const yw = axisWidth([fmtv(Math.max(...vals, 0), w.format), fmtv(Math.min(...vals, 0), w.format)])
  const last = first[first.length - 1]
  const prev = first.length > 1 ? first[first.length - 2] : null
  const change = prev ? ((last - prev) / Math.abs(prev)) * 100 : null
  const gid = "ln" + w.title.replace(/\W/g, "").slice(0, 24) + series.length
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="text-muted-foreground truncate text-xs">{series[0].replace(/_/g, " ")} · {tr("terakhir", "latest")}</div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{fmtv(last, w.format)}</span>
            {change != null && Number.isFinite(change) ? (
              <span className={cn("text-xs font-medium tabular-nums", change >= 0 ? "text-success" : "text-destructive")}>
                {change >= 0 ? "+" : ""}
                {num(change)}%
              </span>
            ) : null}
          </div>
        </div>
        <div className="text-muted-foreground flex gap-2 text-xs">
          <span>
            Min <b className="text-foreground font-medium tabular-nums">{fmtv(Math.min(...first), w.format)}</b>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {tr("Maks", "Max")} <b className="text-foreground font-medium tabular-nums">{fmtv(Math.max(...first), w.format)}</b>
          </span>
        </div>
      </div>
      <ChartContainer config={config} className="aspect-auto h-[220px] w-full @4xl/dash:h-auto @4xl/dash:min-h-[220px] @4xl/dash:flex-1">
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-s0)" stopOpacity={0.28} />
              <stop offset="95%" stopColor="var(--color-s0)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} />
          <YAxis width={yw} tickLine={false} axisLine={false} tickFormatter={(v) => fmtv(v, w.format)} tickCount={4} />
          <ChartTooltip
            cursor={{ stroke: "var(--border)" }}
            content={
              <ChartTooltipContent
                indicator="dot"
                className="min-w-44 gap-2"
                labelFormatter={(l) => <div className="border-border/50 border-b pb-1.5 text-xs font-medium">{String(l)}</div>}
                formatter={(value, name) => <TooltipRow k={String(name)} label={config[String(name)]?.label ?? String(name)} value={fmtFull(value, w.format)} />}
              />
            }
          />
          {w.target != null ? (
            <ReferenceLine
              y={w.target}
              stroke="var(--muted-foreground)"
              strokeDasharray="4 4"
              label={{ value: "Target " + fmtv(w.target, w.format), position: "insideTopRight", fontSize: 11, fill: "var(--muted-foreground)" }}
            />
          ) : null}
          {series
            .map((_, k) => k)
            .reverse()
            .map((k) => (
              <Area
                key={k}
                dataKey={"s" + k}
                type="monotone"
                fill={k === 0 ? `url(#${gid})` : "none"}
                stroke={`var(--color-s${k})`}
                strokeWidth={k === 0 ? 2 : 1.5}
                strokeDasharray={k === 0 ? undefined : "4 4"}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)" }}
              />
            ))}
        </AreaChart>
      </ChartContainer>
    </div>
  )
}

/* ------------------------------------------------------------------ bars */

/** Ranked pill bars for categories. */
function RankBars({ w, d }: { w: Widget; d: WidgetData }) {
  const col = numericSeries(d, 1)[0]
  const rows = d.rows.map((r) => ({ label: fmtLabel(r[d.columns[0]]), v: Number(r[col]) || 0 }))
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), 1)
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r, i) => {
        const c = COLORS[i % 5]
        const pct = Math.max(4, (Math.abs(r.v) / max) * 100)
        return (
          <li key={i} className="flex items-center gap-3">
            <div className="bg-muted relative h-8 min-w-0 flex-1 overflow-hidden rounded-full">
              <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: `color-mix(in oklch, ${c} 28%, transparent)` }} />
              <div className="relative flex h-full items-center gap-2 px-3 text-sm">
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: c }} />
                <span className="truncate">{r.label}</span>
              </div>
            </div>
            <span className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums" style={{ color: c }}>
              {fmtv(r.v, w.format)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function ColumnBars({ w, d }: { w: Widget; d: WidgetData }) {
  const series = numericSeries(d)
  const data = d.rows.map((r) => {
    const o: Record<string, unknown> = { label: fmtLabel(r[d.columns[0]], d.rows.length > 24) }
    series.forEach((c, k) => (o["s" + k] = isNum(r[c]) ? Number(r[c]) : 0))
    return o
  })
  const config = Object.fromEntries(series.map((c, k) => ["s" + k, { label: c, color: COLORS[k] }])) satisfies ChartConfig
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...data.flatMap((o) => series.map((_, k) => o["s" + k] as number)), 0)
  return (
    <ChartContainer config={config} className="aspect-auto h-[240px] w-full">
      <BarChart
        data={data}
        margin={{ top: 6, right: 4, bottom: 0, left: 0 }}
        onMouseLeave={() => setActive(null)}
        onMouseMove={(s) => setActive(s && typeof s.activeTooltipIndex === "number" ? s.activeTooltipIndex : s?.activeTooltipIndex != null ? Number(s.activeTooltipIndex) : null)}
      >
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={6} />
        <YAxis width={axisWidth([fmtv(max, w.format)])} tickLine={false} axisLine={false} tickFormatter={(v) => fmtv(v, w.format)} tickCount={4} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              className="min-w-40 gap-2"
              labelFormatter={(l) => <div className="text-xs font-medium">{String(l)}</div>}
              formatter={(value, name) => <TooltipRow k={String(name)} label={config[String(name)]?.label ?? String(name)} value={fmtFull(value, w.format)} />}
            />
          }
        />
        {w.target != null ? <ReferenceLine y={w.target} stroke="var(--muted-foreground)" strokeDasharray="4 4" /> : null}
        {series.map((_, k) => (
          <Bar key={k} dataKey={"s" + k} fill={`var(--color-s${k})`} radius={4} maxBarSize={28}>
            {data.map((_, i) => (
              <Cell key={i} fillOpacity={active == null || active === i ? 1 : 0.35} />
            ))}
          </Bar>
        ))}
      </BarChart>
    </ChartContainer>
  )
}

const isRank = (d: WidgetData) => {
  if (numericSeries(d).length !== 1 || d.rows.length > 12) return false
  return !d.rows.every((r) => /^\d{4}-\d{2}/.test(String(r[d.columns[0]] ?? ""))) // time axes stay as columns
}

/* ------------------------------------------------------------------ donut */

function DonutBody({ w, d }: { w: Widget; d: WidgetData }) {
  const items = d.rows.slice(0, 8).map((r, i) => ({ key: "p" + i, name: fmtLabel(r[d.columns[0]]), value: Math.max(0, Number(r[d.columns[1]]) || 0) }))
  const total = items.reduce((s, x) => s + x.value, 0) || 1
  const config = Object.fromEntries(items.map((x, i) => [x.key, { label: x.name, color: COLORS[i] }])) satisfies ChartConfig
  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-5 @md:flex-row @md:gap-6">
        <div className="relative size-40 shrink-0">
          <ChartContainer config={config} className="aspect-square size-40">
            <PieChart>
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    className="min-w-40"
                    nameKey="key"
                    hideLabel
                    formatter={(value, _n, item) => <TooltipRow k={item.payload.key} label={item.payload.name} value={fmtFull(value, w.format)} />}
                  />
                }
              />
              <Pie data={items} dataKey="value" nameKey="key" innerRadius={54} outerRadius={76} paddingAngle={items.length > 1 ? 3 : 0} cornerRadius={4} strokeWidth={0}>
                {items.map((x, i) => (
                  <Cell key={x.key} fill={COLORS[i]} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-muted-foreground text-[11px]">Total</span>
            <span className="text-base font-semibold tabular-nums">{fmtv(total, w.format)}</span>
          </div>
        </div>
        {/* narrow: one list beside the donut; wide: tiles that fill the row */}
        <ul className="w-full min-w-0 flex-1 divide-y @3xl:hidden">
          {items.map((x, i) => (
            <li key={x.key} className="flex items-center gap-2 py-2 text-sm first:pt-0 last:pb-0">
              <span className="size-2 shrink-0 rounded-full" style={{ background: COLORS[i] }} />
              <span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className="font-medium tabular-nums">{fmtv(x.value, w.format)}</span>
              <span className="text-muted-foreground w-11 text-right text-xs tabular-nums">{num((x.value / total) * 100)}%</span>
            </li>
          ))}
        </ul>
        <ul className="hidden w-full min-w-0 flex-1 flex-wrap gap-2 @3xl:flex">
          {items.map((x, i) => {
            const pct = (x.value / total) * 100
            return (
              <li key={x.key} className="bg-muted/40 flex min-w-0 flex-[1_1_190px] flex-col gap-1.5 rounded-lg border px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: COLORS[i] }} />
                  <span className="text-muted-foreground min-w-0 flex-1 truncate">{x.name}</span>
                  <span className="text-muted-foreground tabular-nums">{num(pct)}%</span>
                </div>
                <div className="text-base font-semibold tabular-nums">{fmtv(x.value, w.format)}</div>
                <div className="bg-muted h-1 overflow-hidden rounded-full">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i] }} />
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ progress */

function ProgressBody({ w, d }: { w: Widget; d: WidgetData }) {
  const [c0, c1, c2] = d.columns
  return (
    <ul className="flex flex-col gap-4">
      {d.rows.map((r, i) => {
        const v = Number(r[c1])
        const t = c2 ? Number(r[c2]) : null
        const p = Math.max(0, t ? (v / t) * 100 : v)
        const over = p >= 100
        return (
          <li key={i} className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{fmtLabel(r[c0])}</span>
              {t ? (
                <span className="text-muted-foreground hidden text-xs tabular-nums sm:inline">
                  {fmtv(v, w.format)} / {fmtv(t, w.format)}
                </span>
              ) : null}
              <span className={cn("w-12 text-right text-sm font-semibold tabular-nums", over && "text-success")}>{num(p, 0)}%</span>
            </div>
            <div className="bg-muted h-1.5 overflow-hidden rounded-full">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, p)}%`, background: over ? "var(--chart-3)" : "var(--chart-1)" }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ table */

const STATUS_TONE: [RegExp, "success-light" | "warning-light" | "destructive-light" | "info-light"][] = [
  [/hampir|waspada|mendekati|menunggu|pending|tertunda|perlu|draft|draf|warning|risk/i, "warning-light"],
  [/lewat|habis|melebihi|kritis|batal|gagal|ditolak|blokir|expired|kedaluwarsa|cancel|fail|blocked|over/i, "destructive-light"],
  [/dibayar|selesai|aktif|diterima|lunas|sukses|berhasil|baik|aman|tercapai|done|paid|active|success|\bok\b/i, "success-light"],
  [/dikirim|proses|berjalan|shipped|processing|stabil/i, "info-light"],
]

function TableFrame({ w, load, onReload, onAsk, className }: { w: Widget; load: Load; onReload: () => void; onAsk: (p: string) => void; className?: string }) {
  const d = useMemo(() => (load.state === "ok" ? load.data : { columns: [] as string[], rows: [] as Record<string, unknown>[] }), [load])
  const [q, setQ] = useState("")
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([])
  const { lang } = useLang()
  const numericCols = useMemo(() => new Set(d.columns.filter((c) => d.rows.some((r) => isNum(r[c])) && d.rows.every((r) => r[c] == null || isNum(r[c])))), [d])
  const data = useMemo(() => {
    const s = q.trim().toLowerCase()
    return d.rows.map((r, i) => ({ ...r, __i: i }) as Record<string, unknown>).filter((r) => !s || d.columns.some((c) => String(r[c] ?? "").toLowerCase().includes(s)))
  }, [d, q])

  const columns = useMemo<ColumnDef<DataGridFeatures, Record<string, unknown>>[]>(
    () =>
      d.columns.map((c, ci) => {
        const isN = numericCols.has(c)
        const f: Format = columnFormat(c, w.columns ?? [], w.format)
        const status = /status|keadaan|state|kondisi/i.test(c)
        return {
          id: "c" + ci,
          accessorFn: (r) => (isN ? Number(r[c]) : r[c]),
          header: ({ column }) => <DataGridColumnHeader title={c.replace(/_/g, " ")} column={column} />,
          meta: isN ? { headerClassName: "[&>div]:w-full [&>div]:justify-end" } : undefined,
          cell: ({ row }) => {
            const v = row.original[c]
            if (status && v != null) {
              const tone = STATUS_TONE.find(([re]) => re.test(String(v)))?.[1]
              return (
                <Badge variant={tone ?? "outline"} size="sm">
                  {String(v)}
                </Badge>
              )
            }
            if (isN) {
              const n = Number(v)
              const text = f === "currency_idr" && Math.abs(n) < 1e9 ? fmtFull(n, f) : fmtv(n, f)
              return <div className={cn("text-right tabular-nums", n < 0 && "text-destructive")}>{text}</div>
            }
            return <span className={cn("block truncate", ci === 0 && "text-foreground font-medium")}>{fmtLabel(v, true)}</span>
          },
          size: isN ? 130 : ci === 0 ? 200 : 160,
          enableSorting: true,
        } as ColumnDef<DataGridFeatures, Record<string, unknown>>
      }),
    // lang: cells format numbers and dates in the UI language
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, numericCols, w.columns, w.format, lang],
  )

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data,
    pageCount: Math.ceil(data.length / pagination.pageSize),
    getRowId: (r) => String(r.__i),
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  })

  return (
    <DataGrid table={table} recordCount={data.length} emptyMessage={tr("Tidak ada baris yang cocok", "No matching rows")} tableLayout={{ headerBackground: true, width: "auto" }}>
      <WidgetFrame
        w={w}
        load={load}
        onReload={onReload}
        onAsk={onAsk}
        className={className}
        flushPanel
        aside={
          d.rows.length > 6 ? (
            <div className="relative hidden w-44 @md/w:block">
              <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Cari…", "Search…")} className="bg-background h-7 pl-8 text-xs" aria-label={tr(`Cari di ${w.title}`, `Search in ${w.title}`)} />
            </div>
          ) : (
            <span className="text-muted-foreground text-xs tabular-nums">{d.rows.length} {tr("baris", d.rows.length === 1 ? "row" : "rows")}</span>
          )
        }
        footer={
          data.length > 10 ? (
            <DataGridPagination rowsPerPageLabel={tr("Baris per halaman", "Rows per page")} info={tr("{from}–{to} dari {count}", "{from}–{to} of {count}")} previousPageLabel={tr("Sebelumnya", "Previous")} nextPageLabel={tr("Berikutnya", "Next")} sizes={[10, 25, 50]} />
          ) : null
        }
      >
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </WidgetFrame>
    </DataGrid>
  )
}

/* ------------------------------------------------------------------ one widget */

function WidgetSlot({ backend, dash, w, k, nonce, onAsk, className }: { backend: Backend; dash: Dashboard; w: Widget; k: string; nonce: number; onAsk: (p: string) => void; className?: string }) {
  const [load, reload] = useWidgetData(backend, dash.id, k, nonce)
  const props = { w, load, onReload: reload, onAsk, className }
  if (w.type === "table") return <TableFrame {...props} />
  const d = load.state === "ok" ? load.data : null
  let body: ReactNode = null
  let aside: ReactNode = null
  if (d && d.rows.length) {
    if (w.type === "line") {
      const m = lineModel(w, d)
      aside = <Dots items={[...m.series.map((c, i) => ({ label: c.replace(/_/g, " "), color: COLORS[i], dashed: i > 0 })), ...(w.target != null ? [{ label: "Target", color: "var(--muted-foreground)" }] : [])]} />
      body = <LineBody m={m} />
    } else if (w.type === "bar") {
      if (isRank(d)) body = <RankBars w={w} d={d} />
      else {
        aside = <Dots items={numericSeries(d).map((c, i) => ({ label: c.replace(/_/g, " "), color: COLORS[i] }))} />
        body = <ColumnBars w={w} d={d} />
      }
    } else if (w.type === "donut") body = <DonutBody w={w} d={d} />
    else if (w.type === "progress") body = <ProgressBody w={w} d={d} />
  }
  return (
    <WidgetFrame {...props} aside={aside}>
      {body}
    </WidgetFrame>
  )
}

/* ------------------------------------------------------------------ layout */

const LG = { 2: "@4xl/dash:col-span-2", 3: "@4xl/dash:col-span-3", 4: "@4xl/dash:col-span-4", 6: "@4xl/dash:col-span-6" } as const

/** Packs widgets into rows of a 6-column grid: wide + narrow, pairs, triples. */
function pack(ws: { w: Widget; k: string }[]) {
  const wide = (w: Widget) => w.span === 2 || w.type === "table"
  const out: { w: Widget; k: string; lg: 2 | 3 | 4 | 6; md: boolean }[] = []
  let i = 0
  while (i < ws.length) {
    const a = ws[i]
    const next = ws[i + 1]
    if (wide(a.w)) {
      if (a.w.type !== "table" && next && !wide(next.w)) {
        out.push({ ...a, lg: 4, md: true }, { ...next, lg: 2, md: true })
        i += 2
      } else {
        out.push({ ...a, lg: 6, md: true })
        i += 1
      }
      continue
    }
    const run = [a]
    while (run.length < 3 && ws[i + run.length] && !wide(ws[i + run.length].w)) run.push(ws[i + run.length])
    if (run.length === 1 && next && wide(next.w) && next.w.type !== "table") {
      out.push({ ...a, lg: 2, md: true }, { ...next, lg: 4, md: true })
      i += 2
      continue
    }
    const size = run.length === 3 ? 2 : run.length === 2 ? 3 : 6
    run.forEach((x, j) => out.push({ ...x, lg: size, md: run.length === 1 || (run.length === 3 && j === 2) }))
    i += run.length
  }
  return out
}

export function DashboardBody({ backend, dash, nonce, onAsk }: { backend: Backend; dash: Dashboard; nonce: number; onAsk: (p: string) => void }) {
  const all = dash.spec.sections.flatMap((s, si) => s.widgets.map((w, wi) => ({ w, k: `${si}.${wi}` })))
  const kpis = all.filter((x) => x.w.type === "kpi")
  const rest = pack(all.filter((x) => x.w.type !== "kpi"))
  return (
    <div className="@container/dash flex flex-col gap-4">
      {kpis.length ? <StatsStrip backend={backend} dash={dash} items={kpis} nonce={nonce} /> : null}
      {rest.length ? (
        <div className="grid grid-cols-1 gap-4 @2xl/dash:grid-cols-2 @4xl/dash:grid-cols-6">
          {rest.map(({ w, k, lg, md }) => (
            <WidgetSlot key={k} backend={backend} dash={dash} w={w} k={k} nonce={nonce} onAsk={onAsk} className={cn(md && "@2xl/dash:col-span-2", LG[lg])} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
