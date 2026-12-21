// Sample apps and dashboards for the demo (GitHub Pages): same spec format as live,
// with each widget's rows stored next to it instead of fetched by SQL.
import type { Backend } from "./api"
import { tr } from "./i18n"
import type { App, Dashboard, Format, Widget, WidgetData } from "./types"

type DemoWidget = Omit<Widget, "connection_id" | "columns" | "format" | "span" | "target" | "subtitle"> & {
  subtitle?: string
  format?: Format
  span?: 1 | 2
  target?: number | null
  columns?: Widget["columns"]
  data: WidgetData
}
type DemoDash = Omit<Dashboard, "spec" | "version" | "updated_at"> & {
  sections: { title: string; note: string; widgets: DemoWidget[] }[]
}

const rows = (cols: string[], data: unknown[][]): WidgetData => ({
  columns: cols,
  rows: data.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))),
})
const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]
const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`)
const daily = [38.2, 41.5, 39.8, 44.1, 47.9, 52.3, 49.6, 42.0, 40.7, 43.8, 46.2, 50.9, 55.4, 53.1, 45.3, 44.0, 47.5, 49.8, 54.2, 58.7, 56.3, 48.1, 46.9, 50.2, 53.6, 57.9, 62.4, 60.1, 52.8, 51.6]

const APPS: App[] = [
  { id: "toko", name: "Toko Online" },
  { id: "keu", name: "Keuangan" },
  { id: "ops", name: "Operasional" },
]

const DASH: DemoDash[] = [
  {
    id: "penjualan",
    app_id: "toko",
    title: "Ringkasan penjualan",
    description: "Pendapatan, pesanan dan kanal penjualan toko, November 2026.",
    sections: [
      {
        title: "Angka utama",
        note: "Dibanding Oktober 2026.",
        widgets: [
          { type: "kpi", title: "Pendapatan", format: "currency_idr", data: rows(["nilai", "catatan"], [[1.28e9, "+12,5% dari Oktober"]]) },
          { type: "kpi", title: "Pesanan", data: rows(["nilai", "catatan"], [[3412, "+8,1% dari Oktober"]]) },
          { type: "kpi", title: "Rata-rata nilai pesanan", format: "currency_idr", data: rows(["nilai", "catatan"], [[375000, "+4,0% dari Oktober"]]) },
          { type: "kpi", title: "Tingkat retur", format: "percent", data: rows(["nilai", "catatan"], [[2.1, "-0,4 pt dari Oktober"]]) },
        ],
      },
      {
        title: "Tren",
        note: "Garis putus-putus adalah bulan sebelumnya.",
        widgets: [
          {
            type: "line",
            title: "Pendapatan harian",
            subtitle: "November dibanding Oktober 2026",
            format: "currency_idr",
            span: 2,
            data: rows(["tanggal", "November", "Oktober"], days.map((d, i) => [d, daily[i] * 1e6, Math.round((daily[i] * 0.88 + Math.sin(i) * 2) * 1e6)])),
          },
          {
            type: "donut",
            title: "Kanal penjualan",
            subtitle: "Pesanan per kanal, November",
            data: rows(["kanal", "pesanan"], [["Website", 1433], ["Shopee", 921], ["Tokopedia", 648], ["Instagram", 273], ["Lainnya", 137]]),
          },
          {
            type: "bar",
            title: "Pesanan per bulan",
            subtitle: "Januari–Desember 2026, Desember masih berjalan",
            data: rows(["bulan", "pesanan"], months.map((m, i) => [m, [2210, 2340, 2580, 2490, 2720, 2650, 2890, 3010, 2840, 2960, 3412, 1590][i]])),
          },
          {
            type: "bar",
            title: "Kategori terlaris",
            subtitle: "Pendapatan per kategori, November",
            format: "currency_idr",
            data: rows(["kategori", "pendapatan"], [["Kopi biji", 418e6], ["Alat seduh", 276e6], ["Teh", 189e6], ["Roti & kue", 154e6], ["Merchandise", 97e6]]),
          },
        ],
      },
      {
        title: "Target & stok",
        note: "Target kuartal IV, sisa 15 hari.",
        widgets: [
          {
            type: "progress",
            title: "Target kuartal IV",
            subtitle: "Realisasi terhadap target",
            data: rows(["target", "realisasi", "sasaran"], [["Pesanan", 8880, 12000], ["Pelanggan baru", 1820, 2000], ["Ulasan bintang 5", 412, 400], ["Pelanggan kembali", 1240, 1800]]),
          },
          {
            type: "table",
            title: "Stok kritis",
            subtitle: "Produk di bawah 20% stok normal",
            columns: [{ name: "harga", format: "currency_idr" }],
            data: rows(["produk", "sisa", "stok normal", "harga"], [["Arabika Gayo 250 g", 12, 120, 98000], ["V60 Dripper Kaca", 7, 60, 245000], ["Filter kertas 100 lbr", 31, 200, 45000], ["Teh melati 50 g", 9, 80, 38000]]),
          },
        ],
      },
      {
        title: "Pesanan terbaru",
        note: "10 pesanan terakhir.",
        widgets: [
          {
            type: "table",
            title: "Pesanan terbaru",
            subtitle: "Diurutkan dari yang terbaru",
            format: "currency_idr",
            columns: [{ name: "total", format: "currency_idr" }],
            data: rows(
              ["no_pesanan", "pelanggan", "kanal", "status", "total"],
              [
                ["TK-4821", "Rina Hartono", "Website", "Dibayar", 1284000],
                ["TK-4820", "Bagus Pratama", "Shopee", "Dikirim", 459000],
                ["TK-4819", "Sari Wulandari", "Website", "Dibayar", 2150000],
                ["TK-4818", "Dimas Saputra", "Tokopedia", "Menunggu", 189000],
                ["TK-4817", "Ayu Lestari", "Instagram", "Dikirim", 735000],
                ["TK-4816", "Fajar Nugroho", "Shopee", "Batal", 1020000],
                ["TK-4815", "Maya Kusuma", "Website", "Dibayar", 642000],
                ["TK-4814", "Hendra Wijaya", "Tokopedia", "Dikirim", 318000],
                ["TK-4813", "Putri Anggraini", "Website", "Dibayar", 1475000],
                ["TK-4812", "Yoga Permana", "Shopee", "Menunggu", 267000],
              ],
            ),
          },
        ],
      },
    ],
  },
  {
    id: "kas",
    app_id: "keu",
    title: "Arus kas",
    description: "Pemasukan, pengeluaran dan saldo kas, Juli–November 2026.",
    sections: [
      {
        title: "Ringkasan",
        note: "Per 30 November 2026.",
        widgets: [
          { type: "kpi", title: "Saldo kas", format: "currency_idr", data: rows(["nilai", "catatan"], [[482e6, "per 30 November"]]) },
          { type: "kpi", title: "Pemasukan November", format: "currency_idr", data: rows(["nilai", "catatan"], [[210e6, "+8% dari Oktober"]]) },
          { type: "kpi", title: "Pengeluaran November", format: "currency_idr", data: rows(["nilai", "catatan"], [[168e6, "+3% dari Oktober"]]) },
          { type: "kpi", title: "Runway", data: rows(["nilai", "catatan"], [[14, "bulan, pada laju sekarang"]]) },
        ],
      },
      {
        title: "Pemasukan & pengeluaran",
        note: "Per bulan.",
        widgets: [
          {
            type: "line",
            title: "Pemasukan vs pengeluaran",
            subtitle: "Juli–November 2026",
            format: "currency_idr",
            data: rows(["bulan", "pemasukan", "pengeluaran"], [["2026-07", 168e6, 150e6], ["2026-08", 175e6, 158e6], ["2026-09", 181e6, 155e6], ["2026-10", 194e6, 163e6], ["2026-11", 210e6, 168e6]]),
          },
          {
            type: "donut",
            title: "Pengeluaran per kategori",
            subtitle: "November, dari Rp168 jt",
            format: "currency_idr",
            data: rows(["kategori", "jumlah"], [["Gaji", 97e6], ["Server & tools", 29e6], ["Pemasaran", 23e6], ["Kantor", 12e6], ["Lainnya", 7e6]]),
          },
          {
            type: "progress",
            title: "Anggaran terpakai",
            subtitle: "Per pos, Desember berjalan",
            format: "currency_idr",
            data: rows(["pos", "terpakai", "anggaran"], [["Gaji", 49e6, 95e6], ["Server & tools", 20e6, 28e6], ["Pemasaran", 22e6, 25e6], ["Kantor", 5e6, 12e6]]),
          },
          {
            type: "table",
            title: "Transaksi terbesar",
            subtitle: "November, di atas Rp5 jt",
            format: "currency_idr",
            columns: [{ name: "jumlah", format: "currency_idr" }],
            data: rows(
              ["tanggal", "keterangan", "kategori", "jumlah"],
              [
                ["2026-11-28", "Pembayaran klien PT Arunika Data", "Pemasukan", 48e6],
                ["2026-11-25", "Gaji karyawan November", "Gaji", -96.5e6],
                ["2026-11-12", "Langganan cloud tahunan", "Server & tools", -18.2e6],
                ["2026-11-08", "Kampanye iklan Q4", "Pemasaran", -12e6],
                ["2026-11-03", "Pembayaran klien Koperasi Tani", "Pemasukan", 31.5e6],
              ],
            ),
          },
        ],
      },
    ],
  },
]

const toDashboard = (d: DemoDash): Dashboard => ({
  id: d.id,
  app_id: d.app_id,
  app_name: APPS.find((a) => a.id === d.app_id)?.name,
  title: d.title,
  description: d.description,
  version: 3,
  updated_at: "2026-12-15T09:12:00+07:00",
  spec: {
    title: d.title,
    description: d.description,
    sections: d.sections.map((s) => ({
      title: s.title,
      note: s.note,
      widgets: s.widgets.map((w) => ({
        type: w.type,
        title: w.title,
        subtitle: w.subtitle ?? "",
        connection_id: "demo",
        format: w.format ?? "number",
        span: w.span ?? (w.type === "table" ? 2 : 1),
        target: w.target ?? null,
        columns: w.columns ?? [],
      })),
    })),
  },
})

const readOnly = () => Promise.reject(new Error(tr("Ini mode demo. Buka versi live untuk mengubah data.", "This is demo mode. Open the live version to change data.")))
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 120))

export const demoBackend: Backend = {
  mode: "demo",
  list: () =>
    wait({
      apps: APPS,
      dashboards: DASH.map((d) => ({ id: d.id, app_id: d.app_id, title: d.title, description: d.description, updated_at: "2026-12-15T09:12:00+07:00" })),
    }),
  dashboard: (id) => {
    const d = DASH.find((x) => x.id === id)
    return d ? wait({ dashboard: toDashboard(d), chat_id: null }) : Promise.reject(new Error("Dashboard tidak ditemukan."))
  },
  widget: (id, key) => {
    const [si, wi] = key.split(".").map(Number)
    const w = DASH.find((x) => x.id === id)?.sections[si]?.widgets[wi]
    return w ? wait(w.data) : Promise.reject(new Error("Widget tidak ditemukan."))
  },
  undo: readOnly,
  renameDashboard: readOnly,
  deleteDashboard: readOnly,
  createApp: readOnly,
  renameApp: readOnly,
  deleteApp: readOnly,
  connections: () =>
    wait([
      { id: "demo", name: "Neon · toko_db", kind: "neon", summary: { host: "ep-demo.neon.tech", database: "toko_db", user: "dashy_reader" } },
      { id: "demo2", name: "Supabase · akuntansi", kind: "supabase", summary: { host: "aws-0.pooler.supabase.com", database: "postgres", user: "dashy_reader" } },
    ]),
  addConnection: readOnly,
  deleteConnection: readOnly,
  renameConnection: readOnly,
  suggest: () =>
    wait({
      connections: [
        {
          id: "demo",
          name: "Neon · toko_db",
          new: [
            { label: "Ringkasan pelanggan aktif", prompt: "Buat dashboard pelanggan aktif per bulan dan pelanggan baru" },
            { label: "Performa produk", prompt: "Buat dashboard produk terlaris dan stok kritis" },
          ],
          add: [
            { label: "Tambah perbandingan dengan tahun lalu", prompt: "Tambahkan perbandingan pendapatan dengan tahun lalu" },
            { label: "Tambah 10 pelanggan teratas", prompt: "Tambahkan tabel 10 pelanggan dengan belanja terbesar" },
          ],
        },
      ],
    }),
  async build(_payload, onEvent) {
    await wait(null)
    onEvent({ type: "text", text: tr("Ini mode demo, jadi Claude belum tersambung dan permintaan ini tidak diproses. Buka versi live di Vercel untuk membuat dashboard dari database kamu.", "This is demo mode, so Claude isn't connected and this request wasn't processed. Open the live version on Vercel to build dashboards from your database.") })
  },
}
