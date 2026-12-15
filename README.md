# Dashy

Prototipe aplikasi dashboard: sambungkan sumber data, minta AI membuat dashboard, lalu lihat hasilnya sebagai kartu chart.

Satu file `index.html`, tanpa build step dan tanpa server. Buka langsung di browser, atau publikasikan lewat GitHub Pages.

## Isi prototipe

- **Shell tetap**: sidebar berisi app dan dashboard-nya, Koneksi data, dan akun; topbar berisi chip sumber data, tombol Build dan Bagikan.
- **Dashboard contoh**
  - Bonus-App → *KPI performance tracker* dan *Beban kerja & produktivitas* (Supabase + Neon)
  - Keuangan → *Arus kas* (data keuangan dengan template chart yang sama)
- **Widget**: strip KPI, garis + target, bar (periode berjalan diarsir), waterfall, donat, progres, bar divergen, tabel.
- **Panel Build**: contoh percakapan AI dan saran dashboard. AI belum tersambung di prototipe ini.
- **Koneksi data**: daftar sumber yang tersambung dan katalog connector.
- Responsif dari HP sampai desktop, dan mengikuti mode gelap sistem.

Gaya visual: hitam-putih netral ala Midday, sudut kotak, angka berfont serif (Hedvig Letters Serif), garis putus-putus dan arsir. Desain lengkap dan 41 template chart ada di file Figma proyek.

Semua angka adalah data contoh.

## Publikasi dengan GitHub Pages

Settings → Pages → Build and deployment → Source: **Deploy from a branch** → Branch: `main`, folder `/ (root)` → Save.
