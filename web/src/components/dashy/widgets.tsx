import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  LabelList,
  Pie,
  PieChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"
import { type ColumnDef, type PaginationState, type SortingState, useTable } from "@tanstack/react-table"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CodeIcon,
  MoreHorizontalIcon,
  RefreshCwIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { DataGrid, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import type { Backend } from "@/lib/api"
import { columnFormat, fmtFull, fmtLabel, fmtv, isNum, num } from "@/lib/format"
import type { Dashboard, Format, Widget, WidgetData } from "@/lib/types"
import { cn } from "@/lib/utils"

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)", "var(--chart-7)", "var(--chart-8)"]

/* ------------------------------------------------------------------ data hook */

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

/* ------------------------------------------------------------------ shell */

interface ShellProps {
  w: Widget
  onReload: () => void
  onAsk: (prompt: string) => void
  children: ReactNode
  className?: string
  footer?: ReactNode
  bodyClassName?: string
}

function WidgetMenu({ w, onReload, onAsk }: { w: Widget; onReload: () => void; onAsk: (p: string) => void }) {
  const [sql, setSql] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="-me-1.5 -mt-1" aria-label={`Opsi ${w.title}`}>
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => onAsk(`Ubah widget "${w.title}": `)}>
              <SparklesIcon /> Ubah dengan Dashy
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReload}>
              <RefreshCwIcon /> Muat ulang data
            </DropdownMenuItem>
            {w.sql ? (
              <DropdownMenuItem onSelect={() => setSql(true)}>
                <CodeIcon /> Lihat query
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onSelect={() => onAsk(`Hapus widget "${w.title}" dari dashboard ini.`)}>
              <TriangleAlertIcon /> Minta hapus widget
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {w.sql ? (
        <Dialog open={sql} onOpenChange={setSql}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{w.title}</DialogTitle>
              <DialogDescription>Query baca yang dijalankan untuk widget ini.</DialogDescription>
            </DialogHeader>
            <pre className="bg-muted max-h-[60vh] overflow-auto rounded-lg p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {w.sql}
            </pre>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

function Shell({ w, onReload, onAsk, children, className, footer, bodyClassName }: ShellProps) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>{w.title}</CardTitle>
        {w.subtitle ? <CardDescription>{w.subtitle}</CardDescription> : null}
        <CardAction>
          <WidgetMenu w={w} onReload={onReload} onAsk={onAsk} />
        </CardAction>
      </CardHeader>
      <CardContent className={cn("flex flex-1 flex-col", bodyClassName)}>{children}</CardContent>
      {footer}
    </Card>
  )
}

function Note({ children, tone }: { children: ReactNode; tone?: "error" }) {
  return (
    <div
      className={cn(
        "flex min-h-24 flex-1 items-center justify-center rounded-lg border border-dashed p-4 text-center text-sm",
        tone === "error" ? "border-destructive/30 text-destructive" : "text-muted-foreground",
      )}
    >
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ KPI (card-15) */

const DELTA = /^([+\-−])\s?([\d.,]+\s?(?:%|pt|poin))\s*(.*)$/i

export function KpiWidget({ w, load, onReload, onAsk }: { w: Widget; load: Load; onReload: () => void; onAsk: (p: string) => void }) {
  let value: ReactNode = <Skeleton className="h-8 w-28" />
  let note: ReactNode = w.subtitle || null
  if (load.state === "error") {
    value = <span className="text-muted-foreground">—</span>
    note = <span className="text-destructive">Query gagal: {load.message}</span>
  }
  if (load.state === "ok") {
    const { columns, rows } = load.data
    const r = rows[0] ?? {}
    value = fmtv(r[columns[0]], w.format)
    const extra = columns[1] != null && r[columns[1]] != null ? String(r[columns[1]]) : null
    if (extra) {
      const m = extra.match(DELTA)
      if (m) {
        const up = m[1] === "+"
        const good = /retur|biaya|beban|churn|terlambat|keluhan|gagal|pengeluaran/i.test(w.title) ? !up : up
        note = (
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge variant={good ? "success-light" : "destructive-light"}>
              {up ? <ArrowUpIcon aria-hidden="true" /> : <ArrowDownIcon aria-hidden="true" />}
              {m[2]}
            </Badge>
            <span>{m[3] || w.subtitle}</span>
          </span>
        )
      } else note = extra
    }
  }
  return (
    <Card className="min-w-0">
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-muted-foreground text-sm font-medium">{w.title}</h3>
          <WidgetMenu w={w} onReload={onReload} onAsk={onAsk} />
        </div>
        <div className="space-y-2.5">
          <div className="text-foreground truncate text-2xl font-medium tracking-tight tabular-nums">{value}</div>
          <Separator />
          <div className="text-muted-foreground min-h-4 text-xs">{note}</div>
        </div>
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ helpers for charts */

function numericSeries(d: WidgetData, max = 3) {
  return d.columns.slice(1).filter((c) => d.rows.some((r) => isNum(r[c]))).slice(0, max)
}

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

function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  if (items.length < 2) return null
  return (
    <div className="text-muted-foreground mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span
            className={cn("h-0.5 w-3.5 rounded-full", i.dashed && "bg-transparent border-t-2 border-dashed")}
            style={i.dashed ? { borderColor: i.color } : { background: i.color }}
          />
          {i.label}
        </span>
      ))}
    </div>
  )
}

const axisWidth = (labels: string[]) => Math.min(96, Math.max(36, Math.max(...labels.map((l) => l.length)) * 7.4 + 14))

/* ------------------------------------------------------------------ line (chart-13) */

function LineChartBody({ w, d }: { w: Widget; d: WidgetData }) {
  const series = numericSeries(d)
  const many = d.rows.length > 24
  const data = d.rows.map((r) => {
    const o: Record<string, unknown> = { label: fmtLabel(r[d.columns[0]], many) }
    series.forEach((c, k) => (o["s" + k] = isNum(r[c]) ? Number(r[c]) : null))
    return o
  })
  const config = Object.fromEntries(series.map((c, k) => ["s" + k, { label: c, color: COLORS[k] }])) satisfies ChartConfig
  const vals = data.flatMap((o) => series.map((_, k) => o["s" + k] as number | null)).filter((v): v is number => v != null)
  if (w.target != null) vals.push(w.target)
  const yw = axisWidth([fmtv(Math.max(...vals, 0), w.format), fmtv(Math.min(...vals, 0), w.format)])
  if (!series.length) return <Note>Query tidak punya kolom angka untuk digambar.</Note>
  const gid = `g-${w.title.replace(/\W/g, "")}-${series.length}`
  return (
    <>
      <Legend
        items={[
          ...series.map((c, k) => ({ label: c, color: COLORS[k], dashed: k > 0 })),
          ...(w.target != null ? [{ label: "Target", color: "var(--muted-foreground)", dashed: true }] : []),
        ]}
      />
      <ChartContainer config={config} className="aspect-auto h-[240px] w-full lg:h-auto lg:min-h-[240px] lg:flex-1">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-s0)" stopOpacity={0.35} />
              <stop offset="95%" stopColor="var(--color-s0)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
          <YAxis width={yw} tickLine={false} axisLine={false} tickFormatter={(v) => fmtv(v, w.format)} />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                indicator="dot"
                className="min-w-44 gap-2.5"
                labelFormatter={(l) => <div className="border-border/50 mb-0.5 border-b pb-2 text-xs font-medium">{String(l)}</div>}
                formatter={(value, name) => (
                  <TooltipRow k={String(name)} label={config[String(name)]?.label ?? String(name)} value={fmtFull(value, w.format)} />
                )}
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
                connectNulls={false}
                fill={k === 0 ? `url(#${gid})` : "none"}
                stroke={`var(--color-s${k})`}
                strokeWidth={k === 0 ? 2 : 1.5}
                strokeDasharray={k === 0 ? undefined : "4 4"}
                dot={data.length <= 12 && k === 0 ? { r: 3, fill: "var(--card)", strokeWidth: 2 } : false}
                activeDot={{ r: 4 }}
              />
            ))}
        </AreaChart>
      </ChartContainer>
    </>
  )
}

/* ------------------------------------------------------------------ bar (chart-1 / chart-12) */

function BarChartBody({ w, d }: { w: Widget; d: WidgetData }) {
  const series = numericSeries(d)
  const labels = d.rows.map((r) => fmtLabel(r[d.columns[0]], d.rows.length > 24))
  const data = d.rows.map((r, i) => {
    const o: Record<string, unknown> = { label: labels[i] }
    series.forEach((c, k) => (o["s" + k] = isNum(r[c]) ? Number(r[c]) : 0))
    return o
  })
  const config = Object.fromEntries(series.map((c, k) => ["s" + k, { label: c, color: COLORS[k] }])) satisfies ChartConfig
  if (!series.length) return <Note>Query tidak punya kolom angka untuk digambar.</Note>
  const longLabels = Math.max(...labels.map((l) => l.length)) > 8
  const horizontal = series.length === 1 && longLabels && data.length <= 12
  const tooltip = (
    <ChartTooltip
      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
      content={
        <ChartTooltipContent
          className="min-w-40 gap-2"
          labelFormatter={(l) => <div className="text-xs font-medium">{String(l)}</div>}
          formatter={(value, name) => (
            <TooltipRow k={String(name)} label={config[String(name)]?.label ?? String(name)} value={fmtFull(value, w.format)} />
          )}
        />
      }
    />
  )
  if (horizontal) {
    const yw = Math.min(140, axisWidth(labels))
    return (
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(160, data.length * 40 + 16) }}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 64, top: 0, bottom: 0 }} barCategoryGap={8}>
          <XAxis type="number" dataKey="s0" hide />
          <YAxis dataKey="label" type="category" tickLine={false} axisLine={false} width={yw} tickMargin={6} />
          {tooltip}
          <Bar dataKey="s0" fill="var(--color-s0)" radius={6}>
            <LabelList dataKey="s0" position="right" offset={8} className="fill-foreground text-xs font-medium" formatter={(v: unknown) => fmtv(v, w.format)} />
          </Bar>
        </BarChart>
      </ChartContainer>
    )
  }
  const max = Math.max(...data.flatMap((o) => series.map((_, k) => o["s" + k] as number)), 0)
  return (
    <>
      <Legend items={series.map((c, k) => ({ label: c, color: COLORS[k] }))} />
      <ChartContainer config={config} className="aspect-auto h-[240px] w-full lg:h-auto lg:min-h-[240px] lg:flex-1">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={8} />
          <YAxis width={axisWidth([fmtv(max, w.format)])} tickLine={false} axisLine={false} tickFormatter={(v) => fmtv(v, w.format)} />
          {tooltip}
          {w.target != null ? <ReferenceLine y={w.target} stroke="var(--muted-foreground)" strokeDasharray="4 4" /> : null}
          {series.map((_, k) => (
            <Bar key={k} dataKey={"s" + k} fill={`var(--color-s${k})`} radius={[5, 5, 0, 0]} maxBarSize={36} />
          ))}
        </BarChart>
      </ChartContainer>
    </>
  )
}

/* ------------------------------------------------------------------ donut (chart-19) */

function DonutBody({ w, d }: { w: Widget; d: WidgetData }) {
  const items = d.rows.slice(0, 8).map((r, i) => ({
    key: "p" + i,
    name: fmtLabel(r[d.columns[0]]),
    value: Math.max(0, Number(r[d.columns[1]]) || 0),
    fill: `url(#dn-${i})`,
  }))
  const total = items.reduce((s, x) => s + x.value, 0) || 1
  const config = Object.fromEntries(items.map((x, i) => [x.key, { label: x.name, color: COLORS[i] }])) satisfies ChartConfig
  return (
    <div className="@container flex flex-1 flex-col justify-center"><div className="flex flex-col gap-5 @lg:flex-row @lg:items-center @lg:justify-center @lg:gap-10">
      <ChartContainer config={config} className="mx-auto aspect-square w-full max-w-[200px] shrink-0">
        <PieChart>
          <defs>
            {items.map((x, i) => (
              <linearGradient key={x.key} id={`dn-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLORS[i]} stopOpacity={1} />
                <stop offset="100%" stopColor={COLORS[i]} stopOpacity={0.82} />
              </linearGradient>
            ))}
          </defs>
          <ChartTooltip
            content={
              <ChartTooltipContent
                className="min-w-40"
                nameKey="key"
                formatter={(value, _n, item) => (
                  <TooltipRow k={item.payload.key} label={item.payload.name} value={`${fmtFull(value, w.format)} · ${Math.round((Number(value) / total) * 100)}%`} />
                )}
              />
            }
          />
          <Pie data={items} dataKey="value" nameKey="key" innerRadius="62%" outerRadius="92%" cornerRadius={6} paddingAngle={items.length > 1 ? 3 : 0} stroke="var(--card)" strokeWidth={3}>
            {items.map((x) => (
              <Cell key={x.key} fill={x.fill} />
            ))}
            <Label
              content={({ viewBox }) =>
                viewBox && "cx" in viewBox && "cy" in viewBox ? (
                  <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                    <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-xl font-semibold">
                      {fmtv(total, w.format)}
                    </tspan>
                    <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 20} className="fill-muted-foreground text-xs">
                      total
                    </tspan>
                  </text>
                ) : null
              }
            />
          </Pie>
        </PieChart>
      </ChartContainer>
      <ul className="grid min-w-0 flex-1 gap-2 text-sm @lg:max-w-sm">
        {items.map((x, i) => (
          <li key={x.key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-xs" style={{ background: COLORS[i] }} />
            <span className="text-muted-foreground min-w-0 flex-1 truncate">{x.name}</span>
            <span className="text-muted-foreground text-xs tabular-nums">{fmtv(x.value, w.format)}</span>
            <span className="w-10 text-right font-medium tabular-nums">{Math.round((x.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ progress */

function ProgressBody({ w, d }: { w: Widget; d: WidgetData }) {
  const [c0, c1, c2] = d.columns
  return (
    <div className="grid gap-4">
      {d.rows.map((r, i) => {
        const v = Number(r[c1])
        const t = c2 ? Number(r[c2]) : null
        const p = Math.max(0, Math.min(100, t ? (v / t) * 100 : v))
        return (
          <div key={i} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{fmtLabel(r[c0])}</span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {t ? (
                  <>
                    <span className="text-foreground font-medium">{num(p, 0)}%</span> · {fmtv(v, w.format)} dari {fmtv(t, w.format)}
                  </>
                ) : (
                  <span className="text-foreground font-medium">{fmtv(v, "percent")}</span>
                )}
              </span>
            </div>
            <Progress value={p} className="h-1.5 [&>[data-slot=progress-indicator]]:bg-(--c)" style={{ "--c": p >= 100 ? "var(--chart-3)" : "var(--chart-1)" } as CSSProperties} />
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ table (data-grid) */

const STATUS_TONE: [RegExp, "success-outline" | "warning-outline" | "destructive-outline" | "info-outline"][] = [
  [/dibayar|selesai|aktif|diterima|lunas|sukses|berhasil|baik|aman|tercapai|done|paid|active|success|\bok\b/i, "success-outline"],
  [/hampir|waspada|mendekati|menunggu|pending|tertunda|perlu|draft|draf|warning/i, "warning-outline"],
  [/lewat|habis|melebihi|kritis|batal|gagal|ditolak|blokir|expired|kedaluwarsa|cancel|fail|blocked|over/i, "destructive-outline"],
  [/dikirim|proses|berjalan|shipped|processing|stabil/i, "info-outline"],
]

function TableBody({ w, d }: { w: Widget; d: WidgetData }) {
  const pageSize = 10
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize })
  const [sorting, setSorting] = useState<SortingState>([])
  const numericCols = useMemo(() => new Set(d.columns.filter((c) => d.rows.some((r) => isNum(r[c])) && d.rows.every((r) => r[c] == null || isNum(r[c])))), [d])
  const data = useMemo(() => d.rows.map((r, i) => ({ ...r, __i: i })), [d])

  const columns = useMemo<ColumnDef<DataGridFeatures, Record<string, unknown>>[]>(
    () =>
      d.columns.map((c, ci) => {
        const isN = numericCols.has(c)
        const f: Format = columnFormat(c, w.columns ?? [], w.format)
        const status = /status|keadaan|state/i.test(c)
        return {
          id: "c" + ci,
          accessorFn: (r) => (isN ? Number(r[c]) : r[c]),
          header: ({ column }) => <DataGridColumnHeader title={c} column={column} />,
          cell: ({ row }) => {
            const v = row.original[c]
            if (status && v != null) {
              const tone = STATUS_TONE.find(([re]) => re.test(String(v)))?.[1]
              return <Badge variant={tone ?? "outline"}>{String(v)}</Badge>
            }
            if (isN) {
              const n = Number(v)
              const text = f === "currency_idr" && Math.abs(n) < 1e9 ? fmtFull(n, f) : fmtv(n, f)
              return <div className={cn("text-right font-medium tabular-nums", n < 0 && "text-destructive")}>{text}</div>
            }
            return <span className={cn(ci === 0 && "text-foreground font-medium")}>{fmtLabel(v, true)}</span>
          },
          meta: { headerClassName: isN ? "text-right [&>div]:justify-end" : undefined, cellClassName: isN ? "text-right" : undefined },
          size: isN ? 120 : ci === 0 ? 200 : 150,
          enableSorting: true,
        } as ColumnDef<DataGridFeatures, Record<string, unknown>>
      }),
    [d, numericCols, w.columns, w.format],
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
    <DataGrid table={table} recordCount={data.length} emptyMessage="Tidak ada baris" tableLayout={{ dense: true, headerBackground: true }}>
      <div className="-mx-(--card-spacing,1.5rem) border-y">
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </div>
      {data.length > pageSize ? (
        <div className="-mb-2 pt-2">
          <DataGridPagination rowsPerPageLabel="Baris per halaman" info="{from}–{to} dari {count}" previousPageLabel="Sebelumnya" nextPageLabel="Berikutnya" sizes={[10, 25, 50]} />
        </div>
      ) : null}
    </DataGrid>
  )
}

/* ------------------------------------------------------------------ one widget */

function ChartWidget({ w, load, onReload, onAsk, className }: { w: Widget; load: Load; onReload: () => void; onAsk: (p: string) => void; className?: string }) {
  let body: ReactNode
  if (load.state === "loading") body = <Skeleton className="min-h-[200px] w-full flex-1 rounded-lg" />
  else if (load.state === "error") body = <Note tone="error">Query gagal: {load.message}</Note>
  else if (!load.data.rows.length) body = <Note>Query berjalan, tapi tidak ada baris untuk ditampilkan.</Note>
  else if (w.type === "line") body = <LineChartBody w={w} d={load.data} />
  else if (w.type === "bar") body = <BarChartBody w={w} d={load.data} />
  else if (w.type === "donut") body = <DonutBody w={w} d={load.data} />
  else if (w.type === "progress") body = <ProgressBody w={w} d={load.data} />
  else body = <TableBody w={w} d={load.data} />
  return (
    <Shell w={w} onReload={onReload} onAsk={onAsk} className={className} bodyClassName={w.type === "table" ? "pb-0" : undefined}>
      {body}
    </Shell>
  )
}

function WidgetSlot({
  backend,
  dash,
  w,
  k,
  nonce,
  onAsk,
  className,
}: {
  backend: Backend
  dash: Dashboard
  w: Widget
  k: string
  nonce: number
  onAsk: (p: string) => void
  className?: string
}) {
  const [load, reload] = useWidgetData(backend, dash.id, k, nonce)
  if (w.type === "kpi") return <KpiWidget w={w} load={load} onReload={reload} onAsk={onAsk} />
  return <ChartWidget w={w} load={load} onReload={reload} onAsk={onAsk} className={className} />
}

/* ------------------------------------------------------------------ layout */

const LG = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" } as const

/** Packs non-KPI widgets into rows of a 6-column grid: wide+narrow, pairs, triples. */
function pack(ws: { w: Widget; i: number }[]) {
  const out: { w: Widget; i: number; lg: 2 | 3 | 4 | 6; md: boolean }[] = []
  let k = 0
  while (k < ws.length) {
    const a = ws[k]
    const wide = a.w.span === 2 || a.w.type === "table"
    const next = ws[k + 1]
    const nextNarrow = next && next.w.span !== 2 && next.w.type !== "table"
    if (wide) {
      if (a.w.type !== "table" && nextNarrow) {
        out.push({ ...a, lg: 4, md: true }, { ...next, lg: 2, md: true })
        k += 2
      } else {
        out.push({ ...a, lg: 6, md: true })
        k += 1
      }
      continue
    }
    const run: typeof ws = [a]
    while (run.length < 3 && ws[k + run.length] && ws[k + run.length].w.span !== 2 && ws[k + run.length].w.type !== "table") run.push(ws[k + run.length])
    // a lone narrow card followed by a wide chart: put it beside that chart instead
    if (run.length === 1 && next && (next.w.span === 2 || next.w.type === "table")) {
      out.push({ ...a, lg: 2, md: true }, { ...next, lg: 4, md: true })
      k += 2
      continue
    }
    const size = run.length === 3 ? 2 : run.length === 2 ? 3 : 6
    run.forEach((x) => out.push({ ...x, lg: size, md: run.length === 1 }))
    k += run.length
  }
  return out
}

export function DashboardBody({ backend, dash, nonce, onAsk }: { backend: Backend; dash: Dashboard; nonce: number; onAsk: (p: string) => void }) {
  return (
    <div className="flex flex-col gap-8">
      {dash.spec.sections.map((s, si) => {
        const all = s.widgets.map((w, i) => ({ w, i }))
        const kpis = all.filter((x) => x.w.type === "kpi")
        const rest = pack(all.filter((x) => x.w.type !== "kpi"))
        return (
          <section key={si} className="flex flex-col gap-4" aria-label={s.title}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-base font-semibold tracking-tight">{s.title}</h2>
              {s.note ? <p className="text-muted-foreground text-sm">{s.note}</p> : null}
            </div>
            {kpis.length ? (
              <div
                className={cn(
                  "grid grid-cols-1 gap-4 sm:grid-cols-2",
                  kpis.length === 3 && "xl:grid-cols-3",
                  kpis.length >= 4 && "xl:grid-cols-4",
                  kpis.length >= 5 && "2xl:grid-cols-5",
                )}
              >
                {kpis.map(({ w, i }) => (
                  <WidgetSlot key={i} backend={backend} dash={dash} w={w} k={`${si}.${i}`} nonce={nonce} onAsk={onAsk} />
                ))}
              </div>
            ) : null}
            {rest.length ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6">
                {rest.map(({ w, i, lg, md }) => (
                  <WidgetSlot
                    key={i}
                    backend={backend}
                    dash={dash}
                    w={w}
                    k={`${si}.${i}`}
                    nonce={nonce}
                    onAsk={onAsk}
                    className={cn(md && "md:col-span-2", LG[lg])}
                  />
                ))}
              </div>
            ) : null}
          </section>
        )
      })}
    </div>
  )
}

