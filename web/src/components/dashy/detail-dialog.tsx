// Detail popup: opens when a point, bar, slice, row or KPI is clicked (or from the widget menu).
// Shows the clicked row's numbers in context (change from the previous period, share, rank),
// then the records behind it from the widget's detail_sql, or the widget's own rows.
import { useEffect, useMemo, useState, type ReactNode } from "react"

import { DownloadIcon, SearchIcon, SparklesIcon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { Backend } from "@/lib/api"
import { columnFormat, fmtFull, fmtLabel, isNum, num } from "@/lib/format"
import { tr } from "@/lib/i18n"
import type { Format, Widget, WidgetData } from "@/lib/types"
import { cn } from "@/lib/utils"

export type Selection = { row: number | null; metric?: string }

export const STATUS_TONE: [RegExp, "success-light" | "warning-light" | "destructive-light" | "info-light"][] = [
  [/hampir|waspada|mendekati|menunggu|pending|tertunda|perlu|draft|draf|warning|risk|lambat|terlambat|late/i, "warning-light"],
  [/lewat|habis|melebihi|kritis|batal|gagal|ditolak|blokir|expired|kedaluwarsa|cancel|fail|blocked|over|down|gangguan|error|retur/i, "destructive-light"],
  [/dibayar|selesai|aktif|diterima|lunas|sukses|berhasil|baik|aman|tercapai|done|paid|active|success|tepat|\bok\b|\bup\b|normal/i, "success-light"],
  [/dikirim|proses|berjalan|shipped|processing|stabil/i, "info-light"],
]
/** Measures where a drop is good news. */
export const LOWER_IS_BETTER = /retur|biaya|beban|churn|terlambat|keluhan|gagal|pengeluaran|melewati|lewat|hutang|utang|piutang|komplain|jam|durasi|cost|return|late/i

export const toneOf = (v: unknown) => STATUS_TONE.find(([re]) => re.test(String(v ?? "")))?.[1]

const label = (c: string) => c.replace(/_/g, " ")
const isTimeLabel = (v: unknown) => /^\d{4}-\d{2}/.test(String(v ?? ""))
const MONEY = /total|harga|nilai|pendapatan|omzet|omset|biaya|gaji|rupiah|(^|_)rp(_|$)|amount|price|revenue|bayar|saldo|tagihan|nominal|subtotal|ongkir|diskon|jumlah_rp|belanja|pemasukan|pengeluaran|anggaran|terpakai|laba|rugi/i
const PERCENT = /persen|percent|rate|rasio|(^|_)pct|%/i
const RANKISH = /peringkat|rank|^no\.?$|^#$|jumlah|count|qty|kuantitas|banyak|tahun|year|(^|_)id$|stok|sisa|unit|pcs/i

/** Format for a column of the drill-down rows, which have their own column names. */
function detailFormat(col: string, w: Widget): Format {
  const c = w.columns.find((x) => x.name === col)
  if (c) return c.format
  if (PERCENT.test(col)) return "percent"
  if (MONEY.test(col)) return "currency_idr"
  if (w.format === "currency_idr" && /^(jumlah|amount|value)$/i.test(col)) return "currency_idr"
  if (RANKISH.test(col)) return "number"
  return "number"
}

const keyOf = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v))

function csv(d: WidgetData) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [d.columns.map(esc).join(","), ...d.rows.map((r) => d.columns.map((c) => esc(r[c])).join(","))].join("\n")
}

function download(name: string, d: WidgetData) {
  const blob = new Blob(["\ufeff" + csv(d)], { type: "text/csv;charset=utf-8" })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() + ".csv"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/* ------------------------------------------------------------------ records table */

export function RecordsTable({ d, fmt, highlight, onRow }: { d: WidgetData; fmt: (c: string) => Format; highlight?: number | null; onRow?: (i: number) => void }) {
  const [q, setQ] = useState("")
  const numeric = useMemo(() => new Set(d.columns.filter((c) => d.rows.some((r) => isNum(r[c])) && d.rows.every((r) => r[c] == null || isNum(r[c])))), [d])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return d.rows.map((r, i) => ({ r, i })).filter(({ r }) => !s || d.columns.some((c) => String(r[c] ?? "").toLowerCase().includes(s)))
  }, [d, q])
  // phones get one card per record: label and the main amount on top, the rest underneath
  const lastNum = [...d.columns.slice(1)].reverse().find((c) => numeric.has(c))
  return (
    <div className="flex min-h-0 flex-col gap-2">
      {d.rows.length > 8 ? (
        <div className="relative">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Cari di rincian…", "Search the details…")} className="h-8 pl-8 text-sm" />
        </div>
      ) : null}
      <ul className="flex max-h-[52vh] flex-col overflow-auto rounded-lg border sm:hidden">
        {rows.map(({ r, i }) => (
          <li
            key={i}
            onClick={onRow ? () => onRow(i) : undefined}
            className={cn("flex flex-col gap-1.5 border-t px-3 py-2.5 first:border-t-0", i === highlight && "bg-blue-50 dark:bg-blue-500/10")}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-sm font-medium">{fmtLabel(r[d.columns[0]], true)}</span>
              {lastNum ? (
                <span className={cn("shrink-0 text-sm font-semibold tabular-nums", Number(r[lastNum]) < 0 && "text-destructive")}>
                  {r[lastNum] == null ? "—" : fmtFull(Number(r[lastNum]), fmt(lastNum))}
                </span>
              ) : null}
            </div>
            <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {d.columns.slice(1).filter((c) => c !== lastNum).map((c) =>
                r[c] == null || r[c] === "" ? null : /status|keadaan|state|kondisi/i.test(c) ? (
                  <Badge key={c} variant={toneOf(r[c]) ?? "outline"} size="sm">
                    {String(r[c])}
                  </Badge>
                ) : (
                  <span key={c}>
                    {numeric.has(c) ? `${label(c)} ${fmtFull(Number(r[c]), fmt(c))}` : fmtLabel(r[c], true)}
                  </span>
                ),
              )}
            </div>
          </li>
        ))}
        {!rows.length ? <li className="text-muted-foreground px-3 py-6 text-center text-sm">{tr("Tidak ada baris yang cocok", "No matching rows")}</li> : null}
      </ul>
      <div className="hidden max-h-[46vh] overflow-auto rounded-lg border sm:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 sticky top-0 z-10 backdrop-blur">
            <tr>
              {d.columns.map((c) => (
                <th key={c} className={cn("text-muted-foreground px-3 py-2 text-left text-xs font-medium whitespace-nowrap", numeric.has(c) && "text-right")}>
                  {label(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ r, i }) => (
              <tr
                key={i}
                onClick={onRow ? () => onRow(i) : undefined}
                className={cn("border-t", i === highlight && "bg-blue-50 dark:bg-blue-500/10", onRow && "hover:bg-muted/50 cursor-pointer")}
              >
                {d.columns.map((c, ci) => {
                  const v = r[c]
                  if (/status|keadaan|state|kondisi/i.test(c) && v != null)
                    return (
                      <td key={c} className="px-3 py-2">
                        <Badge variant={toneOf(v) ?? "outline"} size="sm">
                          {String(v)}
                        </Badge>
                      </td>
                    )
                  if (numeric.has(c)) {
                    const n = Number(v)
                    return (
                      <td key={c} className={cn("px-3 py-2 text-right whitespace-nowrap tabular-nums", n < 0 && "text-destructive")}>
                        {v == null ? "—" : fmtFull(n, fmt(c))}
                      </td>
                    )
                  }
                  return (
                    <td key={c} className={cn("max-w-72 px-3 py-2", ci === 0 && "font-medium", fmtLabel(v, true).length <= 14 && "whitespace-nowrap")}>
                      <span className="line-clamp-2">{fmtLabel(v, true)}</span>
                    </td>
                  )
                })}
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={d.columns.length} className="text-muted-foreground px-3 py-6 text-center">
                  {tr("Tidak ada baris yang cocok", "No matching rows")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ stats for the clicked row */

type Stat = { name: string; value: string; sub?: ReactNode; tone?: "up" | "down" }

function statsFor(w: Widget, d: WidgetData, i: number, metric?: string): { stats: Stat[]; fields: [string, string][] } {
  const row = d.rows[i]
  const [c0, ...rest] = d.columns
  // tables guess per column (counts vs money); charts use the widget's format unless a column says otherwise
  const fmt = (c: string) => (w.type === "table" ? columnFormat(c, w.columns, w.format) : (w.columns.find((x) => x.name === c)?.format ?? w.format))
  if (w.type === "kpi") {
    const note = d.columns[1] ? row[d.columns[1]] : null
    return { stats: [{ name: w.title, value: fmtFull(row[c0], w.format), sub: note ? String(note) : undefined }], fields: [] }
  }
  const time = d.rows.every((r) => isTimeLabel(r[c0]))
  let measures = rest.filter((c) => d.rows.some((r) => isNum(r[c])))
  if (metric) measures = [metric, ...measures.filter((c) => c !== metric)]
  const stats: Stat[] = []
  if (w.type === "progress" && measures.length >= 1) {
    const v = Number(row[measures[0]])
    const t = measures[1] ? Number(row[measures[1]]) : null
    const p = t ? (v / t) * 100 : v
    stats.push({ name: tr("Tercapai", "Achieved"), value: `${num(p)}%`, sub: t ? `${fmtFull(v, w.format)} / ${fmtFull(t, w.format)}` : undefined, tone: p >= 100 ? "up" : undefined })
    if (t && t > v) stats.push({ name: tr("Kurang", "Remaining"), value: fmtFull(t - v, w.format) })
  } else {
    for (const c of measures.slice(0, 6)) {
      const v = Number(row[c])
      const s: Stat = { name: label(c), value: row[c] == null ? "—" : fmtFull(v, fmt(c)) }
      if (time && i > 0 && isNum(d.rows[i - 1][c])) {
        const p = Number(d.rows[i - 1][c])
        if (p) {
          const ch = ((v - p) / Math.abs(p)) * 100
          s.sub = `${ch >= 0 ? "+" : ""}${num(ch)}% ${tr("dari", "vs")} ${fmtLabel(d.rows[i - 1][c0])}`
          s.tone = (LOWER_IS_BETTER.test(c) ? ch <= 0 : ch >= 0) ? "up" : "down"
        }
      } else if (!time && d.rows.length > 1 && w.type !== "table") {
        const vals = d.rows.map((r) => Number(r[c]) || 0)
        const total = vals.reduce((a, b) => a + Math.max(0, b), 0)
        const rank = [...vals].sort((a, b) => b - a).indexOf(v) + 1
        const share = total > 0 && v >= 0 && w.type !== "diverging" ? `${num((v / total) * 100)}% ${tr("dari total", "of total")} · ` : ""
        s.sub = `${share}${tr("peringkat", "rank")} ${rank} ${tr("dari", "of")} ${d.rows.length}`
      }
      stats.push(s)
    }
  }
  const fields = d.columns
    .filter((c, ci) => ci > 0 && !measures.includes(c) && row[c] != null && row[c] !== "")
    .map((c) => [label(c), fmtLabel(row[c], true)] as [string, string])
  return { stats, fields }
}

/* ------------------------------------------------------------------ dialog */

export function DetailDialog({
  backend,
  dashId,
  wkey,
  w,
  data,
  sel,
  onClose,
  onAsk,
}: {
  backend: Backend
  dashId: string
  wkey: string
  w: Widget
  data: WidgetData | null
  sel: Selection | null
  onClose: () => void
  onAsk: (p: string) => void
}) {
  const open = sel != null && data != null
  const row = open && sel.row != null ? data.rows[sel.row] : null
  const c0 = data?.columns[0] ?? ""
  const isKpi = w.type === "kpi"
  const wantsDetail = !!w.detail_sql && (isKpi || row != null)
  const key = isKpi || !row ? null : keyOf(row[c0])

  const [detail, setDetail] = useState<{ state: "idle" } | { state: "loading" } | { state: "error"; message: string } | { state: "ok"; data: WidgetData }>({ state: "idle" })
  useEffect(() => {
    if (!open || !wantsDetail) {
      setDetail({ state: "idle" })
      return
    }
    let live = true
    setDetail({ state: "loading" })
    backend
      .detail(dashId, wkey, key)
      .then((d) => live && setDetail({ state: "ok", data: d }))
      .catch((e: Error) => live && setDetail({ state: "error", message: e.message }))
    return () => {
      live = false
    }
  }, [open, wantsDetail, backend, dashId, wkey, key])

  if (!open) return null
  const rowName = row && !isKpi ? fmtLabel(row[c0]) : null
  const title = isKpi ? w.title : rowName ? (sel.metric ? `${label(sel.metric)} · ${rowName}` : rowName) : w.title
  const eyebrow = isKpi ? w.subtitle || tr("Angka utama", "Key figure") : row ? w.title : tr("Semua data widget", "All widget data")
  const { stats, fields } = row ? statsFor(w, data, sel.row!, sel.metric) : { stats: [], fields: [] }

  const records: { title: string; d: WidgetData; fmt: (c: string) => Format; highlight?: number | null } | null =
    detail.state === "ok"
      ? { title: tr("Rincian", "Details"), d: detail.data, fmt: (c) => detailFormat(c, w) }
      : !wantsDetail && !isKpi
        ? { title: row ? tr("Semua data di widget ini", "All data in this widget") : tr("Data", "Data"), d: data, fmt: (c) => columnFormat(c, w.columns, w.format), highlight: sel.row }
        : null

  const ask = () => {
    onAsk(
      row && !isKpi
        ? tr(`Jelaskan "${title}" di widget "${w.title}": `, `Explain "${title}" in the widget "${w.title}": `)
        : tr(`Jelaskan angka di widget "${w.title}": `, `Explain the numbers in the widget "${w.title}": `),
    )
    onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-5 overflow-y-auto sm:max-w-3xl [&>*]:shrink-0"
        onOpenAutoFocus={(e) => {
          // focus the dialog itself, not the first button, so no focus ring flashes on open
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).focus()
        }}
      >
        <DialogHeader className="gap-1">
          <DialogDescription className="text-xs">{eyebrow}</DialogDescription>
          <DialogTitle className="text-xl">{title}</DialogTitle>
        </DialogHeader>

        {stats.length ? (
          <div className={cn("bg-border grid grid-cols-1 gap-px overflow-hidden rounded-xl border", stats.length === 2 && "sm:grid-cols-2", stats.length >= 3 && "sm:grid-cols-2 md:grid-cols-3")}>
            {stats.map((s) => (
              <div key={s.name} className="bg-card flex flex-col gap-1 p-4">
                <span className="text-muted-foreground truncate text-xs font-medium">{s.name}</span>
                <span className="text-xl font-semibold tracking-tight tabular-nums">{s.value}</span>
                {s.sub ? (
                  <span className={cn("text-xs", s.tone === "up" ? "text-emerald-700 dark:text-emerald-500" : s.tone === "down" ? "text-red-700 dark:text-red-500" : "text-muted-foreground")}>{s.sub}</span>
                ) : null}
              </div>
            ))}
            {Array.from({ length: stats.length > 3 ? (3 - (stats.length % 3)) % 3 : 0 }).map((_, i) => (
              <div key={i} className="bg-card hidden md:block" />
            ))}
          </div>
        ) : null}

        {fields.length ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {fields.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-muted-foreground text-xs">{k}</dt>
                <dd className="truncate text-sm font-medium">
                  {toneOf(v) && /status|keadaan|state|kondisi/i.test(k) ? (
                    <Badge variant={toneOf(v)} size="sm">
                      {v}
                    </Badge>
                  ) : (
                    v
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {wantsDetail && detail.state === "loading" ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
        ) : null}
        {detail.state === "error" ? <p className="text-destructive text-sm">{tr("Rincian gagal dimuat:", "Couldn't load the details:")} {detail.message}</p> : null}

        {records ? (
          <section className="flex min-h-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-medium">{records.title}</h3>
              <span className="text-muted-foreground text-xs tabular-nums">
                {records.d.rows.length} {tr("baris", records.d.rows.length === 1 ? "row" : "rows")}
                {records.d.truncated ? tr(" (dibatasi)", " (capped)") : ""}
              </span>
              <Button variant="ghost" size="sm" className="text-muted-foreground ms-auto h-7" onClick={() => download(`${w.title} ${rowName ?? ""}`, records.d)} disabled={!records.d.rows.length}>
                <DownloadIcon /> CSV
              </Button>
            </div>
            {records.d.rows.length ? (
              <RecordsTable d={records.d} fmt={records.fmt} highlight={records.highlight} />
            ) : (
              <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">{tr("Tidak ada data di balik angka ini.", "There are no records behind this number.")}</p>
            )}
          </section>
        ) : null}

        <DialogFooter className="sm:justify-between">
          <span className="text-muted-foreground hidden self-center text-xs sm:block">
            {w.subtitle && row ? w.subtitle : ""}
          </span>
          <Button variant="outline" onClick={ask}>
            <SparklesIcon /> {tr("Tanya Dashy soal ini", "Ask Dashy about this")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

