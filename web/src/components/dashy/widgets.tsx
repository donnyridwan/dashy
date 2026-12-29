// Dashboard renderer in the ReUI block idiom: one stats strip for every KPI, and each
// other widget as a Frame (title row on the frame, content on a raised panel). Charts are
// Tremor components (MIT, see components/tremor/LICENSE.md).
import { useEffect, useMemo, useState, type ReactNode } from "react"

import { type ColumnDef, type PaginationState, type SortingState, useTable } from "@tanstack/react-table"
import {
  CodeIcon,
  InfoIcon,
  Maximize2Icon,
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
import { DetailDialog, LOWER_IS_BETTER, toneOf, type Selection } from "@/components/dashy/detail-dialog"
import { AreaChart } from "@/components/tremor/AreaChart"
import { BarChart } from "@/components/tremor/BarChart"
import { BarList } from "@/components/tremor/BarList"
import { ComboChart } from "@/components/tremor/ComboChart"
import { ConditionalBarChart } from "@/components/tremor/ConditionalBarChart"
import { DonutChart } from "@/components/tremor/DonutChart"
import { ProgressBar } from "@/components/tremor/ProgressBar"
import { SparkAreaChart } from "@/components/tremor/SparkChart"
import { Tracker } from "@/components/tremor/Tracker"
import { CategoryBar } from "@/components/tremor/CategoryBar"
import { type AvailableChartColorsKeys, getColorClassName } from "@/components/tremor/chartUtils"
import { LineChart } from "@/components/tremor/LineChart"
import { ProgressCircle } from "@/components/tremor/ProgressCircle"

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

function WidgetMenu({ w, onReload, onAsk, onDetail }: { w: Widget; onReload: () => void; onAsk: (p: string) => void; onDetail?: () => void }) {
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
            {onDetail ? (
              <DropdownMenuItem onSelect={onDetail}>
                <Maximize2Icon /> {tr("Lihat detail", "View details")}
              </DropdownMenuItem>
            ) : null}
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

/* ------------------------------------------------------------------ frame shell */

function WidgetFrame({
  w,
  load,
  onReload,
  onAsk,
  onDetail,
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
  onDetail?: () => void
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
    <Frame spacing="sm" dense className={cn("bg-card @container/w min-w-0", className)}>
      <FrameHeader className="min-h-10 flex-row items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <FrameTitle className="truncate font-medium">{w.title}</FrameTitle>
          <Info text={w.subtitle} />
        </div>
        {ok ? aside : null}
        <WidgetMenu w={w} onReload={onReload} onAsk={onAsk} onDetail={ok ? onDetail : undefined} />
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

function StatCell({ backend, dash, w, k, nonce, onAsk }: { backend: Backend; dash: Dashboard; w: Widget; k: string; nonce: number; onAsk: (p: string) => void }) {
  const [load] = useWidgetData(backend, dash.id, k, nonce)
  const [open, setOpen] = useState(false)
  const ok = load.state === "ok" && load.data.rows.length > 0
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
    <>
    <div
      role={ok ? "button" : undefined}
      tabIndex={ok ? 0 : undefined}
      onClick={ok ? () => setOpen(true) : undefined}
      onKeyDown={ok ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setOpen(true)) : undefined}
      aria-label={ok ? tr(`Detail ${w.title}`, `${w.title} details`) : undefined}
      className={cn("bg-card flex min-w-0 flex-col gap-1.5 p-4 outline-none", ok && "hover:bg-muted/40 focus-visible:bg-muted/40 cursor-pointer transition-colors")}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground truncate text-xs font-medium">{w.title}</span>
        <Info text={w.subtitle} />
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-foreground font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums">{value}</span>
        {delta}
      </div>
      {note ? <span className="text-muted-foreground line-clamp-1 text-xs">{note}</span> : null}
    </div>
    {ok ? <DetailDialog backend={backend} dashId={dash.id} wkey={k} w={w} data={load.data} sel={open ? { row: 0 } : null} onClose={() => setOpen(false)} onAsk={onAsk} /> : null}
    </>
  )
}

function StatsStrip({ backend, dash, items, nonce, onAsk }: { backend: Backend; dash: Dashboard; items: { w: Widget; k: string }[]; nonce: number; onAsk: (p: string) => void }) {
  const n = items.length
  const cols = n <= 4 ? n : n === 5 ? 5 : n === 6 ? 3 : 4
  return (
    <Frame spacing="sm" dense className="bg-card">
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
            <StatCell key={k} backend={backend} dash={dash} w={w} k={k} nonce={nonce} onAsk={onAsk} />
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

/* ------------------------------------------------------------------ shared chart bits */

type TremorColor = AvailableChartColorsKeys
type OnPick = (row: number, metric?: string) => void
const SERIES_COLORS: TremorColor[] = ["blue", "orange", "emerald", "amber", "pink", "violet", "gray"]
const seriesColors = (n: number): TremorColor[] => (n === 2 ? ["blue", "gray"] : SERIES_COLORS.slice(0, n))
const label = (c: string) => c.replace(/_/g, " ")
const yWidth = (labels: string[]) => Math.min(104, Math.max(36, Math.max(...labels.map((l) => l.length)) * 7.6 + 18))
const NO_NUMBERS = () => tr("Query tidak punya kolom angka untuk digambar.", "The query has no numeric column to plot.")

/** Rows as Tremor chart data: `__x` is the x label, one key per series (legend name). */
function seriesModel(w: Widget, d: WidgetData, max = 3, zero = false) {
  const series = numericSeries(d, max)
  const names = series.map(label)
  const many = d.rows.length > 24
  const data = d.rows.map((r) => {
    const o: Record<string, unknown> = { __x: fmtLabel(r[d.columns[0]], many) }
    series.forEach((c, k) => (o[names[k]] = isNum(r[c]) ? Number(r[c]) : zero ? 0 : null))
    if (w.target != null) o.Target = w.target
    return o
  })
  const vals = data.flatMap((o) => names.map((c) => o[c] as number | null)).filter((v): v is number => v != null)
  return { series, names, data, vals }
}

function Headline({ w, values, name }: { w: Widget; values: number[]; name: string }) {
  if (!values.length) return null
  const last = values[values.length - 1]
  const prev = values.length > 1 ? values[values.length - 2] : null
  const change = prev ? ((last - prev) / Math.abs(prev)) * 100 : null
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className="font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums">{fmtv(last, w.format)}</span>
      {change != null && Number.isFinite(change) ? (
        <span className={cn("text-sm font-medium tabular-nums", change >= 0 ? "text-emerald-700 dark:text-emerald-500" : "text-red-700 dark:text-red-500")}>
          {change >= 0 ? "+" : ""}
          {num(change)}%
        </span>
      ) : null}
      <span className="text-muted-foreground text-sm">
        {name} · {tr("terakhir", "latest")}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ line & area (Tremor LineChart / AreaChart) */

function TrendBody({ w, d, onPick, area }: { w: Widget; d: WidgetData; onPick: OnPick; area?: boolean }) {
  const { names, data, vals } = seriesModel(w, d)
  const first = data.map((o) => o[names[0]] as number | null).filter((v): v is number => v != null)
  if (!names.length || !first.length) return <Empty>{NO_NUMBERS()}</Empty>
  const cats = w.target != null ? [...names, "Target"] : names
  const colors = [...seriesColors(names.length), ...(w.target != null ? (["gray"] as TremorColor[]) : [])]
  const all = w.target != null ? [...vals, w.target] : vals
  const props = {
    className: "h-56 cursor-pointer",
    data,
    index: "__x",
    categories: cats,
    colors,
    valueFormatter: (v: number) => fmtv(v, w.format),
    yAxisWidth: yWidth([fmtv(Math.max(...all, 0), w.format), fmtv(Math.min(...all, 0), w.format)]),
    showLegend: cats.length > 1,
    legendPosition: "right" as const,
    connectNulls: true,
    tickGap: 24,
    onIndexClick: (i: number) => onPick(i),
  }
  return (
    <div className="flex flex-col gap-4">
      <Headline w={w} values={first} name={names[0]} />
      {area ? <AreaChart {...props} fill="gradient" /> : <LineChart {...props} />}
    </div>
  )
}

/* ------------------------------------------------------------------ bars (Tremor BarChart / BarList) */

/** Ranked categories as a Tremor BarList. */
function RankBars({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const col = numericSeries(d, 1)[0]
  const data = d.rows.map((r, i) => ({ key: String(i), name: fmtLabel(r[d.columns[0]]), value: Number(r[col]) || 0 }))
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-muted-foreground flex justify-between text-xs font-medium">
        <span>{label(d.columns[0])}</span>
        <span>{label(col)}</span>
      </div>
      <BarList data={data} sortOrder="none" valueFormatter={(v) => fmtv(v, w.format)} onValueChange={(b) => onPick(Number(b.key))} />
    </div>
  )
}

function ColumnBars({ w, d, onPick, stacked }: { w: Widget; d: WidgetData; onPick: OnPick; stacked?: boolean }) {
  const { names, data } = seriesModel(w, d, stacked ? 6 : 3, true)
  if (!names.length) return <Empty>{NO_NUMBERS()}</Empty>
  const tops = data.map((o) => (stacked ? names.reduce((s, c) => s + Math.max(0, o[c] as number), 0) : Math.max(...names.map((c) => o[c] as number))))
  const colors = stacked ? SERIES_COLORS.slice(0, names.length) : seriesColors(names.length)
  return (
    <BarChart
      className="h-60 cursor-pointer"
      data={data}
      index="__x"
      categories={names}
      colors={colors}
      type={stacked ? "stacked" : "default"}
      valueFormatter={(v) => fmtv(v, w.format)}
      yAxisWidth={yWidth([fmtv(Math.max(...tops, 0), w.format)])}
      showLegend={names.length > 1}
      legendPosition="right"
      tickGap={4}
      onIndexClick={(i) => onPick(i)}
    />
  )
}

const isRank = (d: WidgetData) => {
  if (numericSeries(d).length !== 1 || d.rows.length > 12) return false
  return !d.rows.every((r) => /^\d{4}-\d{2}/.test(String(r[d.columns[0]] ?? ""))) // time axes stay as columns
}

/* ------------------------------------------------------------------ combo (Tremor ComboChart) */

function ComboBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const [bar, line] = numericSeries(d, 2)
  if (!bar) return <Empty>{NO_NUMBERS()}</Empty>
  const fb = columnFormat(bar, w.columns, w.format)
  const fl = line ? columnFormat(line, w.columns, "number") : "number"
  const [nb, nl] = [label(bar), line ? label(line) : ""]
  const data = d.rows.map((r) => ({ __x: fmtLabel(r[d.columns[0]], d.rows.length > 24), [nb]: Number(r[bar]) || 0, ...(line ? { [nl]: isNum(r[line]) ? Number(r[line]) : null } : {}) }))
  const maxB = Math.max(...data.map((o) => o[nb] as number), 0)
  const maxL = line ? Math.max(...data.map((o) => (o[nl] as number) ?? 0), 0) : 0
  return (
    <ComboChart
      className="h-60 cursor-pointer"
      data={data}
      index="__x"
      enableBiaxial={!!line}
      legendPosition="right"
      tickGap={8}
      onIndexClick={(i) => onPick(i)}
      barSeries={{ categories: [nb], colors: ["blue"], valueFormatter: (v) => fmtv(v, fb), yAxisWidth: yWidth([fmtv(maxB, fb)]) }}
      lineSeries={line ? { categories: [nl], colors: ["amber"], valueFormatter: (v) => fmtv(v, fl), yAxisWidth: yWidth([fmtv(maxL, fl)]), connectNulls: true } : undefined}
    />
  )
}

/* ------------------------------------------------------------------ diverging (Tremor ConditionalBarChart) */

function DivergingBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const col = numericSeries(d, 1)[0]
  if (!col) return <Empty>{NO_NUMBERS()}</Empty>
  const name = label(col)
  const data = d.rows.map((r) => ({ __x: fmtLabel(r[d.columns[0]], d.rows.length > 24), [name]: Number(r[col]) || 0 }))
  const vals = data.map((o) => o[name] as number)
  const total = vals.reduce((a, b) => a + b, 0)
  const pos = vals.filter((v) => v >= 0).length
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className={cn("font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums", total < 0 && "text-red-700 dark:text-red-500")}>{fmtv(total, w.format)}</span>
        <span className="text-muted-foreground text-sm">
          {tr("total", "total")} · {pos} {tr("positif", "positive")}, {vals.length - pos} {tr("negatif", "negative")}
        </span>
      </div>
      <ConditionalBarChart
        className="h-56 cursor-pointer"
        data={data}
        index="__x"
        categories={[name]}
        showLegend={false}
        valueFormatter={(v) => fmtv(v, w.format)}
        yAxisWidth={yWidth([fmtv(Math.max(...vals, 0), w.format), fmtv(Math.min(...vals, 0), w.format)])}
        colorFor={(v) => (v >= 0 ? "fill-emerald-500 dark:fill-emerald-500" : "fill-red-500 dark:fill-red-500")}
        tickGap={4}
        onIndexClick={(i) => onPick(i)}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ shares: donut (CategoryBar) and pie (DonutChart) */

const SHARE_COLORS: TremorColor[] = ["blue", "orange", "emerald", "amber", "pink", "violet", "gray"]

function shareModel(d: WidgetData) {
  const items = d.rows.slice(0, 8).map((r) => ({ name: fmtLabel(r[d.columns[0]]), value: Math.max(0, Number(r[d.columns[1]]) || 0) }))
  const total = items.reduce((s, x) => s + x.value, 0) || 1
  return { items, total, pct: items.map((x) => (x.value / total) * 100) }
}

function ShareLegend({ w, m, onPick, className }: { w: Widget; m: ReturnType<typeof shareModel>; onPick: OnPick; className?: string }) {
  // One row per slice: swatch and name on the left, value and share right-aligned.
  return (
    <ul className={cn("grid gap-x-8", className)}>
      {m.items.map((x, i) => (
        <li key={i} className="min-w-0 border-b border-dashed last:border-b-0">
          <button type="button" onClick={() => onPick(i)} className="hover:bg-muted/60 -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors">
            <span className={cn("size-2.5 shrink-0 rounded-sm", getColorClassName(SHARE_COLORS[i], "bg"))} />
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
            <span className="text-muted-foreground shrink-0 tabular-nums">{fmtv(x.value, w.format)}</span>
            <span className="w-14 shrink-0 text-right font-medium tabular-nums">{num(m.pct[i])}%</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function DonutBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const m = shareModel(d)
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="text-muted-foreground text-sm">Total</div>
        <div className="font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums">{fmtv(m.total, w.format)}</div>
      </div>
      <CategoryBar values={m.pct} colors={SHARE_COLORS.slice(0, m.items.length)} showLabels={false} />
      <ShareLegend w={w} m={m} onPick={onPick} className="grid-cols-1 @3xl/w:grid-cols-2" />
    </div>
  )
}

function PieBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const m = shareModel(d)
  return (
    <div className="flex flex-col items-center gap-6 @sm/w:flex-row @sm/w:items-center">
      <DonutChart
        className="size-40 shrink-0 @lg/w:size-44"
        data={m.items}
        category="name"
        value="value"
        colors={SHARE_COLORS.slice(0, m.items.length)}
        showLabel
        label={fmtv(m.total, w.format)}
        valueFormatter={(v) => fmtv(v, w.format)}
        onValueChange={(e) => {
          if (!e) return
          const i = m.items.findIndex((x) => x.name === e.categoryClicked)
          if (i >= 0) onPick(i)
        }}
      />
      <ShareLegend w={w} m={m} onPick={onPick} className="w-full grid-cols-1" />
    </div>
  )
}

/* ------------------------------------------------------------------ progress */

function ProgressBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const [c0, c1, c2] = d.columns
  const rows = d.rows.map((r) => {
    const v = Number(r[c1])
    const t = c2 ? Number(r[c2]) : null
    return { name: fmtLabel(r[c0]), v, t, p: Math.max(0, t ? (v / t) * 100 : v) }
  })
  if (rows.length === 1) {
    const r = rows[0]
    return (
      <button type="button" onClick={() => onPick(0)} className="hover:bg-muted/50 -m-2 flex items-center justify-between gap-6 rounded-lg p-2 text-left">
        <div className="min-w-0">
          <div className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <span className="size-2.5 rounded-sm bg-blue-500" /> {r.name}
          </div>
          <div className="font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums">{num(r.p)}%</div>
          {r.t ? (
            <div className="text-muted-foreground text-sm tabular-nums">
              {fmtv(r.v, w.format)} / {fmtv(r.t, w.format)}
            </div>
          ) : null}
        </div>
        <ProgressCircle value={Math.min(100, r.p)} radius={44} strokeWidth={8} variant={r.p >= 100 ? "success" : "default"}>
          <span className="text-sm font-medium tabular-nums">{num(r.p, 0)}%</span>
        </ProgressCircle>
      </button>
    )
  }
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((r, i) => (
        <li key={i}>
          <button type="button" onClick={() => onPick(i)} className="hover:bg-muted/50 -mx-2 flex w-[calc(100%+1rem)] flex-col gap-1.5 rounded-md px-2 py-1.5 text-left transition-colors">
            <div className="flex w-full items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
              {r.t ? (
                <span className="text-muted-foreground hidden text-xs tabular-nums sm:inline">
                  {fmtv(r.v, w.format)} / {fmtv(r.t, w.format)}
                </span>
              ) : null}
              <span className={cn("w-12 text-right font-semibold tabular-nums", r.p >= 100 && "text-emerald-600 dark:text-emerald-500")}>{num(r.p, 0)}%</span>
            </div>
            <ProgressBar value={Math.min(100, r.p)} variant={r.p >= 100 ? "success" : "default"} className="w-full" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ spark cards (Tremor SparkAreaChart) */

function SparkBody({ w, d, onPick }: { w: Widget; d: WidgetData; onPick: OnPick }) {
  const series = numericSeries(d, 6)
  if (!series.length) return <Empty>{NO_NUMBERS()}</Empty>
  const last = d.rows.length - 1
  return (
    <div className={cn("grid grid-cols-1 gap-3 @sm/w:grid-cols-2", series.length >= 3 && "@3xl/w:grid-cols-3", series.length === 4 && "@5xl/w:grid-cols-4")}>
      {series.map((c, k) => {
        const f = columnFormat(c, w.columns, w.format)
        const vals = d.rows.map((r) => (isNum(r[c]) ? Number(r[c]) : null))
        const v = vals[last]
        const p = last > 0 ? vals[last - 1] : null
        const ch = v != null && p ? ((v - p) / Math.abs(p)) * 100 : null
        const color = SERIES_COLORS[k % SERIES_COLORS.length]
        const good = ch != null && (LOWER_IS_BETTER.test(c) ? ch <= 0 : ch >= 0)
        return (
          <button key={c} type="button" onClick={() => onPick(last, c)} className="hover:bg-muted/40 flex flex-col gap-2 rounded-lg border p-3 text-left transition-colors">
            <span className="text-muted-foreground truncate text-xs font-medium">{label(c)}</span>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg font-semibold tracking-tight tabular-nums">{fmtv(v, f)}</div>
                {ch != null && Number.isFinite(ch) ? (
                  <div className={cn("text-xs font-medium tabular-nums", good ? "text-emerald-700 dark:text-emerald-500" : "text-red-700 dark:text-red-500")}>
                    {ch >= 0 ? "+" : ""}
                    {num(ch)}% <span className="text-muted-foreground font-normal">{tr("dari", "vs")} {fmtLabel(d.rows[last - 1][d.columns[0]])}</span>
                  </div>
                ) : null}
              </div>
              <SparkAreaChart className="h-10 w-24 shrink-0 @lg/w:w-28" data={d.rows.map((r, i) => ({ i, v: vals[i] }))} index="i" categories={["v"]} colors={[color]} fill="gradient" autoMinValue connectNulls />
            </div>
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ tracker (Tremor Tracker) */

const TRACK_BG = {
  "success-light": "bg-emerald-500 dark:bg-emerald-500",
  "info-light": "bg-blue-500 dark:bg-blue-500",
  "warning-light": "bg-amber-500 dark:bg-amber-500",
  "destructive-light": "bg-red-500 dark:bg-red-500",
} as const

function TrackerBody({ d, onPick }: { d: WidgetData; onPick: OnPick }) {
  const [c0, c1, c2] = d.columns
  const tones = d.rows.map((r) => toneOf(r[c1]))
  const counts = new Map<string, number>()
  d.rows.forEach((r) => counts.set(String(r[c1] ?? "—"), (counts.get(String(r[c1] ?? "—")) ?? 0) + 1))
  const good = tones.filter((t) => t === "success-light").length
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-serif text-[1.85rem] leading-none font-normal tracking-tight tabular-nums">{num((good / d.rows.length) * 100)}%</span>
        <span className="text-muted-foreground text-sm">
          {good} {tr("dari", "of")} {d.rows.length} {tr("baik", "good")}
        </span>
      </div>
      <Tracker
        className="h-9"
        hoverEffect
        data={d.rows.map((r, i) => ({
          color: tones[i] ? TRACK_BG[tones[i]!] : "bg-gray-300 dark:bg-gray-600",
          tooltip: `${fmtLabel(r[c0])} · ${r[c1] ?? "—"}${c2 && r[c2] != null ? ` · ${r[c2]}` : ""}`,
          onClick: () => onPick(i),
        }))}
      />
      <div className="text-muted-foreground flex justify-between text-xs">
        <span>{fmtLabel(d.rows[0][c0])}</span>
        <span>{fmtLabel(d.rows[d.rows.length - 1][c0])}</span>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {top.map(([k, n]) => {
          const t = toneOf(k)
          return (
            <li key={k} className="text-muted-foreground inline-flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", t ? TRACK_BG[t] : "bg-gray-300 dark:bg-gray-600")} />
              {k} <span className="text-foreground font-medium tabular-nums">{n}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ table */

function TableFrame({ w, load, onReload, onAsk, onDetail, onPick, className }: { w: Widget; load: Load; onReload: () => void; onAsk: (p: string) => void; onDetail: () => void; onPick: OnPick; className?: string }) {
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
              const tone = toneOf(v)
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
    <DataGrid table={table} recordCount={data.length} onRowClick={(r) => onPick(Number(r.__i))} emptyMessage={tr("Tidak ada baris yang cocok", "No matching rows")} tableLayout={{ headerBackground: true, width: "auto" }}>
      <WidgetFrame
        w={w}
        load={load}
        onReload={onReload}
        onAsk={onAsk}
        onDetail={onDetail}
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
  const [sel, setSel] = useState<Selection | null>(null)
  const onPick: OnPick = (row, metric) => setSel({ row, metric })
  const props = { w, load, onReload: reload, onAsk, onDetail: () => setSel({ row: null }), className }
  const d = load.state === "ok" ? load.data : null
  let body: ReactNode = null
  if (d && d.rows.length) {
    const p = { w, d, onPick }
    if (w.type === "line") body = <TrendBody {...p} />
    else if (w.type === "area") body = <TrendBody {...p} area />
    else if (w.type === "bar") body = isRank(d) ? <RankBars {...p} /> : <ColumnBars {...p} />
    else if (w.type === "stacked_bar") body = <ColumnBars {...p} stacked />
    else if (w.type === "combo") body = <ComboBody {...p} />
    else if (w.type === "diverging") body = <DivergingBody {...p} />
    else if (w.type === "donut") body = <DonutBody {...p} />
    else if (w.type === "pie") body = <PieBody {...p} />
    else if (w.type === "progress") body = <ProgressBody {...p} />
    else if (w.type === "spark") body = <SparkBody {...p} />
    else if (w.type === "tracker") body = <TrackerBody d={d} onPick={onPick} />
  }
  return (
    <>
      {w.type === "table" ? <TableFrame {...props} onPick={onPick} /> : <WidgetFrame {...props}>{body}</WidgetFrame>}
      <DetailDialog backend={backend} dashId={dash.id} wkey={k} w={w} data={d} sel={sel} onClose={() => setSel(null)} onAsk={onAsk} />
    </>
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
      {kpis.length ? <StatsStrip backend={backend} dash={dash} items={kpis} nonce={nonce} onAsk={onAsk} /> : null}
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
