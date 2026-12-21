// Made-up records behind the demo dashboards, so the detail popup has something to show.
// Deterministic: the same click always gives the same rows.
import type { WidgetData } from "./types"

function rng(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T,>(r: () => number, items: [T, number][]) => {
  const total = items.reduce((s, [, w]) => s + w, 0)
  let x = r() * total
  for (const [v, w] of items) if ((x -= w) < 0) return v
  return items[items.length - 1][0]
}
const table = (columns: string[], rows: unknown[][], truncated = false): WidgetData => ({
  columns,
  rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))),
  truncated,
})
const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()

const NAMES = [
  "Rina Hartono", "Bagus Pratama", "Sari Wulandari", "Dimas Saputra", "Ayu Lestari", "Fajar Nugroho", "Maya Kusuma", "Hendra Wijaya", "Putri Anggraini", "Yoga Permana",
  "Nadia Rahma", "Arif Setiawan", "Dewi Kartika", "Rizky Ramadhan", "Lina Marlina", "Eko Prasetyo", "Tari Susanti", "Gilang Mahendra", "Wulan Sari", "Andi Firmansyah",
]
const CHANNELS: [string, number][] = [["Website", 42], ["Shopee", 27], ["Tokopedia", 19], ["Instagram", 8], ["Lainnya", 4]]
const STATUS: [string, number][] = [["Dibayar", 40], ["Dikirim", 30], ["Selesai", 20], ["Menunggu", 6], ["Batal", 3], ["Retur", 2]]
export const PRODUCTS: [string, string, number][] = [
  ["Kopi biji", "Arabika Gayo 250 g", 98000], ["Kopi biji", "Robusta Temanggung 250 g", 72000], ["Kopi biji", "Kintamani Natural 200 g", 115000], ["Kopi biji", "House Blend 1 kg", 265000],
  ["Alat seduh", "V60 Dripper Kaca", 245000], ["Alat seduh", "French Press 600 ml", 189000], ["Alat seduh", "Grinder Manual", 420000], ["Alat seduh", "Timbangan Digital", 175000],
  ["Teh", "Teh melati 50 g", 38000], ["Teh", "Earl Grey 100 g", 64000], ["Teh", "Teh hijau Tambi", 45000],
  ["Roti & kue", "Croissant mentega (6)", 96000], ["Roti & kue", "Banana bread", 68000],
  ["Merchandise", "Tumbler Dashy", 125000], ["Merchandise", "Totebag kanvas", 85000],
]
const PRODUCT_W: [number, number][] = PRODUCTS.map((p, i) => [i, p[0] === "Kopi biji" ? 6 : p[0] === "Alat seduh" ? 3 : p[0] === "Teh" ? 3 : 2])

type Order = { no: string; tanggal: string; pelanggan: string; kanal: string; kategori: string; produk: string; qty: number; total: number; status: string }

const cache = new Map<string, Order[]>()
/** Orders of one month ("2026-11"), newest first. */
export function orders(month: string, n = 220): Order[] {
  if (cache.has(month)) return cache.get(month)!
  const r = rng("orders" + month)
  const days = daysIn(month)
  const base = 4000 + (Number(month.slice(5, 7)) - 1) * 230
  const out: Order[] = Array.from({ length: n }, (_, i) => {
    const p = PRODUCTS[pick(r, PRODUCT_W)]
    const qty = 1 + Math.floor(r() * r() * 4)
    const day = 1 + Math.floor((i / n) * days)
    return {
      no: `TK-${base + i}`,
      tanggal: `${month}-${String(day).padStart(2, "0")}`,
      pelanggan: NAMES[Math.floor(r() * NAMES.length)],
      kanal: pick(r, CHANNELS),
      kategori: p[0],
      produk: p[1],
      qty,
      total: p[2] * qty + (r() < 0.3 ? 15000 : 0),
      status: month === "2026-11" && day > 26 ? pick(r, [["Dibayar", 5], ["Menunggu", 2], ["Dikirim", 3]]) : pick(r, STATUS),
    }
  }).reverse()
  cache.set(month, out)
  return out
}

const ORDER_COLS = ["no_pesanan", "tanggal", "pelanggan", "kanal", "produk", "status", "total"]
const orderRows = (list: Order[], cap = 200) => table(ORDER_COLS, list.slice(0, cap).map((o) => [o.no, o.tanggal, o.pelanggan, o.kanal, o.produk, o.status, o.total]), list.length > cap)

export const salesDetail = {
  revenue: () => orderRows([...orders("2026-11")].sort((a, b) => b.total - a.total), 50),
  orders: () => orderRows(orders("2026-11"), 50),
  returns: () => orderRows(orders("2026-11").filter((o) => o.status === "Retur" || o.status === "Batal")),
  day: (key: string | null) => orderRows(orders("2026-11").filter((o) => o.tanggal === String(key).slice(0, 10))),
  channel: (key: string | null) => orderRows(orders("2026-11").filter((o) => o.kanal === key)),
  month: (key: string | null) => orderRows(orders(String(key).slice(0, 7))),
  category: (key: string | null) => {
    const by = new Map<string, { qty: number; total: number; n: number }>()
    for (const o of orders("2026-11").filter((x) => x.kategori === key)) {
      const v = by.get(o.produk) ?? { qty: 0, total: 0, n: 0 }
      by.set(o.produk, { qty: v.qty + o.qty, total: v.total + o.total, n: v.n + 1 })
    }
    return table(["produk", "pesanan", "terjual", "pendapatan"], [...by.entries()].sort((a, b) => b[1].total - a[1].total).map(([p, v]) => [p, v.n, v.qty, v.total * 18]))
  },
  orderItems: (key: string | null) => {
    const r = rng("items" + key)
    const n = 1 + Math.floor(r() * 3)
    return table(
      ["produk", "kategori", "qty", "harga", "subtotal"],
      Array.from({ length: n }, () => {
        const p = PRODUCTS[pick(r, PRODUCT_W)]
        const q = 1 + Math.floor(r() * 2)
        return [p[1], p[0], q, p[2], p[2] * q]
      }),
    )
  },
}

/* ------------------------------------------------------------------ cash */

const OUT: [string, string[], number][] = [
  ["Gaji", ["Gaji karyawan", "Lembur tim gudang", "BPJS karyawan"], 32e6],
  ["Server & tools", ["Langganan cloud", "Domain & email", "Lisensi desain", "Tools analitik"], 6e6],
  ["Pemasaran", ["Iklan Meta", "Iklan marketplace", "Endorse kreator", "Cetak brosur"], 5e6],
  ["Kantor", ["Sewa ruko", "Listrik & air", "Internet kantor", "ATK"], 3e6],
  ["Lainnya", ["Biaya bank", "Konsumsi rapat", "Perjalanan"], 1.2e6],
]
const CLIENTS = ["PT Arunika Data", "Koperasi Tani Makmur", "CV Sinar Jaya", "Kafe Ruang Temu", "Hotel Senja", "Toko Kopi Lumbung"]

export function transactions(month: string) {
  const r = rng("kas" + month)
  const days = daysIn(month)
  const rows: [string, string, string, number][] = []
  for (const [cat, items, size] of OUT)
    for (const it of items) {
      const n = cat === "Gaji" ? 1 : 1 + Math.floor(r() * 2)
      for (let k = 0; k < n; k++) rows.push([`${month}-${String(1 + Math.floor(r() * days)).padStart(2, "0")}`, it, cat, -Math.round((size * (0.4 + r())) / 1000) * 1000])
    }
  for (let k = 0; k < 7; k++) rows.push([`${month}-${String(1 + Math.floor(r() * days)).padStart(2, "0")}`, `Pembayaran klien ${CLIENTS[Math.floor(r() * CLIENTS.length)]}`, "Pemasukan", Math.round((12e6 + r() * 36e6) / 1000) * 1000])
  return rows.sort((a, b) => b[0].localeCompare(a[0]))
}
const TX_COLS = ["tanggal", "keterangan", "kategori", "jumlah"]
export const cashDetail = {
  month: (key: string | null) => table(TX_COLS, transactions(String(key).slice(0, 7))),
  category: (key: string | null) => table(TX_COLS, transactions("2026-11").filter((t) => t[2] === key)),
  balance: () => table(TX_COLS, transactions("2026-11")),
}

/* ------------------------------------------------------------------ operations */

const COURIERS = ["JNE", "J&T", "SiCepat", "GoSend"]
export const opsDetail = {
  lateOnDay: (key: string | null) => {
    const day = String(key).slice(0, 10)
    const r = rng("late" + day)
    const list = orders("2026-11").filter((o) => o.tanggal === day)
    return table(
      ["no_pesanan", "pelanggan", "kurir", "status", "terlambat_jam"],
      list.slice(0, 14).map((o) => {
        const late = r() < 0.35
        return [o.no, o.pelanggan, COURIERS[Math.floor(r() * 4)], late ? "Terlambat" : "Tepat waktu", late ? 2 + Math.floor(r() * 30) : 0]
      }),
    )
  },
  returnReason: (key: string | null) => {
    const r = rng("retur" + key)
    return table(
      ["no_pesanan", "tanggal", "pelanggan", "produk", "alasan", "total"],
      orders("2026-11")
        .filter(() => r() < 0.12)
        .slice(0, 12)
        .map((o) => [o.no, o.tanggal, o.pelanggan, o.produk, key, o.total]),
    )
  },
  tracking: (key: string | null) => {
    const r = rng("track" + key)
    const steps = ["Pesanan dikemas", "Diserahkan ke kurir", "Tiba di gudang transit", "Dalam perjalanan", "Gagal antar: alamat tidak ditemukan", "Dijadwalkan ulang"]
    const n = 3 + Math.floor(r() * 3)
    return table(
      ["waktu", "status", "lokasi"],
      steps.slice(0, n).map((s, i) => [`${20 + i} Nov, ${String(8 + Math.floor(r() * 10)).padStart(2, "0")}.${String(Math.floor(r() * 60)).padStart(2, "0")}`, s, ["Gudang Bandung", "Hub Cimahi", "Hub Jakarta Timur", "Kurir lokal", "Kurir lokal", "Kurir lokal"][i]]).reverse(),
    )
  },
}
