# 99Foods Dashboard

Sistem kasir, stok, dapur, transaksi, dan laporan 99Foods. Produksi berjalan sepenuhnya di ArenHost melalui React/Vite, Laravel 12, MariaDB, dan storage lokal Laravel.

## Arsitektur produksi

```text
Browser
  -> https://99foods.my.id (React/Vite di public_html)
  -> /api/* (Laravel 12 di /home/foodsmyi/99foods-api)
  -> MariaDB foodsmyi_99foods
  -> storage/app/public/uploads (foto menu dan avatar)
```

Cloudflare D1, R2, Workers, Pages, dan Supabase bukan dependency runtime aplikasi produksi.

## Fitur

- Login owner berbasis session Laravel dan CSRF.
- Dashboard penjualan, omzet, laba, dan stok.
- Kasir tunai dan QRIS manual.
- Checkout atomik dan idempotent.
- Pengurangan stok, pembelian bahan, dan HPP.
- Status pesanan dapur.
- Konfirmasi QRIS, pembatalan, dan refund.
- Laporan dan ekspor Excel.
- Upload foto menu dan avatar ke storage ArenHost.
- Printer Bluetooth/ESC-POS pada browser yang mendukung.
- Akun demo lokal yang terpisah dari database produksi.

## Pengembangan lokal

### Frontend

```bash
npm ci
npm test
npm run dev
```

Build produksi:

```bash
npm run build
```

### Backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan test
php artisan serve
```

Konfigurasikan database lokal melalui `backend/.env`. Jangan menaruh credential produksi di repository atau chat.

## Deployment ArenHost

Panduan lengkap tersedia di [`docs/arenhost-deployment.md`](docs/arenhost-deployment.md). Ringkasnya:

1. Build frontend di lokal.
2. Letakkan isi `dist/` di `/home/foodsmyi/public_html`.
3. Letakkan backend Laravel di `/home/foodsmyi/99foods-api`.
4. Jalankan Composer tanpa dependency development.
5. Jalankan migrasi, cache production, dan buat symlink storage.

```bash
cd /home/foodsmyi/99foods-api
composer install --no-dev --optimize-autoloader --no-interaction
php artisan migrate --force
php artisan optimize
```

## Akun dan data

- Owner produksi: `fairuzharits@gmail.com`.
- Database produksi dimulai kosong sesuai keputusan saat migrasi.
- Password hanya dibuat melalui prompt tersembunyi di server.
- Akun demo menggunakan browser storage dan tidak menulis ke MariaDB.

## Verifikasi

```bash
npm test
npm run build
cd backend
composer validate --strict
php artisan test
```

Endpoint produksi yang perlu diperiksa:

- `/` — landing page.
- `/login` — login owner.
- `/up` — health check Laravel.
- `/api/csrf` — token dan session API.

## Batasan

- QRIS menggunakan gambar statis dan konfirmasi manual, bukan callback payment gateway.
- Printer Bluetooth bergantung pada dukungan browser dan perangkat kasir.
- Source test dan tooling development tidak perlu diunggah ke hosting produksi.
