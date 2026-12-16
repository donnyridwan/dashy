import { getLang, locale } from "./i18n"
import type { Format } from "./types"

export const num = (v: number, d = 1) => v.toLocaleString(locale(), { maximumFractionDigits: d })

export const isNum = (v: unknown) =>
  v !== null && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v))

/** A value in a widget's format: compact rupiah, percent or a plain number. */
export function fmtv(v: unknown, f: Format = "number"): string {
  if (v === null || v === undefined || v === "") return "—"
  const n = typeof v === "number" ? v : Number(v)
  if (!Number.isFinite(n)) return String(v)
  if (f === "currency_idr") {
    const a = Math.abs(n)
    const en = getLang() === "en"
    const body =
      a >= 1e9
        ? "Rp" + num(a / 1e9, 2) + (en ? "B" : " M")
        : a >= 1e6
          ? "Rp" + num(a / 1e6) + (en ? "M" : " jt")
          : a >= 1e3
            ? "Rp" + num(a / 1e3, 0) + (en ? "K" : " rb")
            : "Rp" + num(a, 0)
    return n < 0 ? `(${body})` : body
  }
  if (f === "percent") return num(n) + "%"
  return Math.abs(n) >= 1e6 ? num(n / 1e6) + (getLang() === "en" ? "M" : " jt") : num(n, Math.abs(n) < 10 ? 2 : 1)
}

/** Exact value for tooltips and tables. */
export function fmtFull(v: unknown, f: Format = "number"): string {
  if (!isNum(v)) return fmtLabel(v)
  const n = Number(v)
  if (f === "currency_idr") return (n < 0 ? "-" : "") + "Rp" + Math.abs(n).toLocaleString(locale(), { maximumFractionDigits: 0 })
  if (f === "percent") return num(n, 2) + "%"
  return num(n, 2)
}

/** Month, date and timestamp labels in the UI language; anything else as text. */
export function fmtLabel(v: unknown, many = false): string {
  const s = String(v ?? "")
  if (!s) return "—"
  if (/^\d{4}-\d{2}$/.test(s))
    return new Date(s + "-01T00:00:00").toLocaleDateString(locale(), { month: "short", year: "2-digit" })
  if (/^\d{4}-\d{2}-01T00:00:00(\.000)?Z?$/.test(s) && !many)
    return new Date(s).toLocaleDateString(locale(), { month: "short", year: "2-digit" })
  if (/^\d{4}-\d{2}-\d{2}/.test(s))
    return new Date(s.slice(0, 10) + "T00:00:00").toLocaleDateString(locale(), { day: "numeric", month: "short" })
  return s
}

const RANKISH = /peringkat|rank|^no\.?$|^#$|jumlah|count|qty|kuantitas|banyak|tahun|year|(^|_)id$/i

/** The format for a table column: explicit, else number for counts/ranks, else the widget's. */
export function columnFormat(col: string, columns: { name: string; format: Format }[], fallback: Format): Format {
  const c = columns.find((x) => x.name === col)
  if (c) return c.format
  return RANKISH.test(col) ? "number" : fallback
}

export function relTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

export const initials = (s: string) =>
  s
    .split(/[\s·]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("")

/** "3 hari lalu", "4 minggu lalu" */
export function relAgo(iso: string) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: "auto" })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ]
  for (const [u, n] of steps) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u)
  return getLang() === "en" ? "just now" : "baru saja"
}
