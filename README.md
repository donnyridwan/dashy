# Dashy

Dashboard dari database kamu sendiri, dibuat bersama Claude.

- **Demo** (GitHub Pages, data contoh): https://donnyridwan.github.io/dashy/
- **Live** (Vercel): halaman yang sama ditambah API di folder `api/`. Kalau API menjawab, Dashy masuk mode live; kalau tidak, mode demo.

## Cara kerja mode live

1. **Koneksi data**: sambungkan Postgres, Supabase atau Neon lewat form (connection string atau isi kolom). Koneksi diuji dulu, lalu password disimpan terenkripsi (AES-256-GCM) di database penyimpanan Dashy. Password tidak pernah dikirim balik ke browser.
2. **Build**: chat dengan Claude (`claude-opus-5-5`). Claude melihat tabel, menulis dan menguji query `SELECT`, lalu menyimpan dashboard.
3. **Dashboard**: setiap widget menyimpan query-nya di server. Browser hanya meminta data widget tertentu, tidak bisa mengirim SQL sendiri.

Semua query ke database kamu berjalan di transaksi **read-only**, dengan batas waktu 15 detik dan batas jumlah baris.

## Environment variable (Vercel → Settings → Environment Variables)

| Nama | Isi |
|---|---|
| `DASHY_DATABASE_URL` | Postgres milik Dashy untuk menyimpan koneksi, dashboard dan chat |
| `DASHY_SECRET` | 32 byte acak (base64) untuk enkripsi password database |
| `ANTHROPIC_API_KEY` | API key Claude dari console.anthropic.com (tagihan terpisah dari langganan claude.ai) |
| `DASHY_BUILD_LIMIT_PER_DAY` | Opsional. Batas pesan Build per 24 jam, default 50 |

⚠️ Mode live tidak punya login. Siapa pun yang tahu alamatnya bisa melihat dashboard, menambah koneksi, dan memakai Build (yang memakai API key kamu). Batas harian Build membatasi biaya terburuk.

## Pengembangan

Tampilan ada di folder `web/` (React, Tailwind CSS v4, komponen shadcn/ui dan [ReUI](https://reui.io)). Hasil build-nya ditulis ke root repo (`index.html`, `assets/`, `favicon.svg`) dan ikut di-commit, jadi Vercel dan GitHub Pages cukup menyajikan file statis tanpa langkah build.

```
cd web
npm install
npm run dev        # http://localhost:5173, /api diteruskan ke Vercel
npm run build      # tulis ulang index.html dan assets/ di root
```

API (`api/`) diperiksa dari root:

```
npm install
npm run typecheck
```
