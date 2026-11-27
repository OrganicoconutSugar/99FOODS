# Dokumentasi Knowledge — 99Foods Dashboard

Tanggal: 2026-11-11
Sumber: hanya dari source code, SQL, dan konfigurasi yang ada di project (`package.json`, `src/`, `supabase_*.sql`, `migrations/`, `functions/`, `wrangler.toml`, `docs/`, `README.md`, `MIGRATION.md`, `session.md`, git history).

---

## 1. Project Overview

**99Foods Dashboard** adalah aplikasi Point-of-Sale (POS) + manajemen stok + laporan keuangan untuk usaha kuliner kecil-menengah (contoh produk: Dimsum, Cireng, Minuman). Nama package: `99foods-dashboard` versi `0.1.0` (private).

Yang bisa dilakukan owner lewat aplikasi ini:

- Catat pesanan dari menu lewat halaman kasir, hasil struk bisa dicetak (browser atau printer Bluetooth).
- Pantau penjualan real-time di Dashboard (omset, modal, profit, jumlah transaksi).
- Catat belanja bahan baku dan pengeluaran operasional (gas, kemasan, listrik, dll).
- Hitung laba kas otomatis (omset − belanja bahan − operasional).
- Kelola antrean pesanan dapur (Baru → Diproses → Siap → Diserahkan) yang sinkron antar perangkat.
- Export laporan Excel 3 sheet untuk pembukuan.
- Ada halaman Landing publik di `/` untuk pengenalan produk.

Aplikasi ini dirancang untuk **satu owner** (satu toko), bukan multi-tenant.

---

## 2. Arsitektur

Secara garis besar:

```
Browser (SPA React)
  |
  |-- Supabase (backend saat ini):
  |     Auth (email+password), PostgreSQL + RLS, RPC atomik,
  |     Storage bucket "menu-images", Realtime (tabel transaksi)
  |
  |-- Cloudflare Pages Functions /api/* (migrasi berjalan, belum aktif):
  |     Guard JWT Cloudflare Access, D1 (SQLite), R2 (foto)
```

Poin penting arsitektur:

- **SPA tanpa backend server sendiri.** Frontend React memanggil Supabase langsung dari browser (Auth, query tabel, Storage, Realtime).
- **Penulisan transaksi hanya lewat RPC database** (`simpan_transaksi`, `buat_pesanan_qris`, dll). Browser tidak boleh INSERT/UPDATE tabel `transaksi`/`transaksi_detail` langsung (GRANT SELECT saja). Ini menjaga stok dan total selalu konsisten.
- **Authorization di level database.** RLS + fungsi `is_99foods_owner()` memastikan hanya akun owner yang bisa baca/tulis. Frontend cuma menahan route (ProtectedRoute), keamanan asli ada di Supabase.
- **Realtime** dipakai agar halaman Dapur/Kasir menerima perubahan transaksi tanpa muat ulang (tabel `transaksi` di-add ke publication `supabase_realtime`).
- **Mode demo** berjalan sepenuhnya di browser: `src/lib/demoSupabase.js` meniru Supabase client dan menyimpan data contoh di `localStorage`/`sessionStorage`. Demo tidak menyentuh data Supabase asli.
- **Cetak struk** pakai dua jalur: `window.print()` dengan CSS print khusus (StrukPrint), dan printer Bluetooth thermal via Web Serial (Classic/SPP) atau Web Bluetooth (BLE) di `src/lib/printerService.js`.
- **Data besar (rekap/ekspor)** diambil bertahap per halaman 500 baris lewat helper `fetchAllRows` (Supabase membatasi jumlah baris per respons).
- **Migrasi ke Cloudflare (belum selesai):** backend baru berupa Pages Functions di `/api/*` (`functions/api/`) dengan skema D1 di `migrations/0001_initial.sql`, foto ke R2, login pakai Cloudflare Access. Frontend saat ini **masih memanggil Supabase**, jadi build saat ini belum boleh dianggap migrasi selesai (lihat `docs/cloudflare-cutover.md`).

Struktur folder inti:

```
src/
├── App.jsx              Routing + AuthProvider + ErrorBoundary
├── main.jsx             Global error handlers
├── context/AuthContext.jsx   login/logout/session/avatar/demo
├── lib/
│   ├── supabase.js           Supabase client
│   ├── transactionService.js Checkout via RPC simpan_transaksi
│   ├── posWorkflow.js        RPC QRIS/refund/dapur
│   ├── cashLedger.js         Perhitungan omset neto & tanggal Jakarta
│   ├── demoSupabase.js       Mock Supabase untuk mode demo
│   ├── fetchAllRows.js       Pagination bertahap
│   ├── posSchema.js          Util terkait schema POS
│   └── printerService.js     ESC/POS + Web Serial/Web Bluetooth
├── components/layout/   AppLayout, Sidebar, Navbar
├── components/ui/       Modal, Button, StrukPrint, BluetoothPrintButton, dll
└── pages/               Landing, Login, Dashboard, KasirMenu, StokHPP,
                         PembelianBahan, Penjualan, PesananDapur, Laporan
functions/api/           Pages Functions (me, images) + _middleware guard
migrations/              0001_initial.sql (skema D1 Cloudflare)
```

---

## 3. Tech Stack

### Frontend (dari `package.json`)

| Teknologi | Versi | Kegunaan |
|---|---|---|
| React | 18.3 | UI library (hooks + StrictMode) |
| Vite | 5.4 | Build tool + dev server (port 5173) |
| react-router-dom | 6.26 | SPA routing |
| Tailwind CSS | 3.4 | Styling (palet custom `sage`) |
| Recharts | 2.12 | Chart (Area, Bar, Line, Pie) |
| lucide-react | 0.441 | Ikon |
| react-easy-crop | 6.2 | Crop foto menu/avatar |
| react-hot-toast | 2.4 | Notifikasi |
| date-fns | 3.6 | Format tanggal (locale id-ID) |
| xlsx | 0.18 | Export Excel |
| @supabase/supabase-js | 2.45 | Client Supabase |

Dev/test: `node --test` (ada 7 file test di `tests/`: posSchema, fetchAllRows, cashLedger, demoSupabase, requestId, printerService, transactionService).

### Backend saat ini (Supabase)

- PostgreSQL (tabel aplikasi + RLS + RPC)
- Auth (email + password)
- Storage bucket `menu-images` (public read)
- Realtime (tabel `transaksi`)
- RPC atomik untuk checkout/QRIS/refund/dapur

### Backend target migrasi (Cloudflare, belum aktif)

- Cloudflare Pages (`99foods.pages.dev`) + Pages Functions (`/api/*`)
- D1 (SQLite) `99foods-db`, binding `DB`
- R2 bucket `99foods-images` (binding `IMAGES`) — R2 belum diaktifkan di akun
- Cloudflare Access (Zero Trust) untuk login owner — juga belum diaktifkan

---

## 4. Struktur Database

Ada dua skema: **Postgres/Supabase** (aktif) dan **SQLite/D1** (migrasi). Tabel dan kolomnya sama secara konsep; bedanya D1 memakai ID TEXT dan rupiah integer.

### Tabel utama (Supabase, 10 tabel termasuk sistem)

| Tabel | Isi / kolom penting |
|---|---|
| `menu` | nama, kategori (default 'Dimsum'), harga_jual, **hpp (auto)**, aktif, `stok_menu` (INTEGER nullable), `gambar_url` |
| `resep` | menu_id (FK cascade), nama_bahan (teks bebas, tidak harus dari bahan_baku), jumlah, satuan, harga_per_satuan |
| `bahan_baku` | nama, satuan, stok, stok_minimum, harga_per_satuan |
| `pembelian_bahan` | bahan_id (nullable), nama_bahan, jumlah, satuan, harga_per_satuan, total (generated = jumlah × harga), tanggal, catatan |
| `pengeluaran_operasional` | keterangan, kategori, jumlah, tanggal |
| `transaksi` | kode (unik, format `TRX-YYYYMMDD-XXXX`), tanggal, channel (Tunai/QRIS/Ojek Online), nama_customer, catatan, total_omset, total_modal, total_untung (generated), `client_request_id` (unik, untuk idempotensi), kolom status POS: `payment_status` (menunggu/lunas/dibatalkan/refund), `order_status` (menunggu_pembayaran/baru/diproses/siap/diserahkan/dibatalkan), `payment_confirmed_at`, `payment_reference`, `canceled_at`, `cancel_reason`, `refunded_at`, `refund_reason`, `stock_restore_requested` |
| `transaksi_detail` | transaksi_id (FK cascade), menu_id (FK **ON DELETE SET NULL**), nama_menu (denormalisasi), jumlah_porsi, harga_jual, hpp, subtotal_omset & subtotal_modal (generated) |
| `riwayat_harga_bahan` | bahan_id, harga_per_satuan, tanggal |
| `transaksi_events` | Riwayat perubahan status transaksi: event_type (pembayaran/pesanan), from_status, to_status, reason, actor_id |
| `app_owners` | Daftar UUID user yang berstatus owner (tabel kontrol, tidak bisa diakses client) |

### Function & trigger Postgres

| Nama | Fungsi |
|---|---|
| `hitung_hpp(menu_id)` | HPP menu = Σ `resep.jumlah × resep.harga_per_satuan` |
| `trigger_update_hpp_on_resep_change` | Auto-update `menu.hpp` saat resep INSERT/UPDATE/DELETE |
| `trigger_pembelian_bahan_insert` | Jika `bahan_id` diisi: tambah stok bahan + catat riwayat harga |
| `simpan_transaksi(request_id, tanggal, channel, nama, catatan, items)` | Checkout atomik: validasi stok (row lock `FOR UPDATE`), simpan header+detail, potong stok, hitung total. Idempoten via `client_request_id` |
| `buat_pesanan_qris(...)` | Buat pesanan QRIS status `menunggu` — snapshot harga item, **tidak** potong stok dan tidak menambah omset |
| `konfirmasi_pembayaran_qris(id, reference)` | Setelah cek BNI Merchant: validasi + potong stok lagi secara atomik, status jadi `lunas`, masuk antrean dapur (`baru`) |
| `batalkan_pesanan_qris(id, alasan)` | Hanya untuk pesanan `menunggu`; stok & omset tidak berubah |
| `refund_transaksi(id, alasan, restore_stock)` | Hanya untuk transaksi `lunas`; alasan minimal 3 karakter; opsional kembalikan stok |
| `ubah_status_pesanan(id, next)` | Geser status dapur, hanya mengikuti urutan valid |
| `cegah_qris_lunas_langsung` (trigger) | Blokir INSERT transaksi QRIS yang langsung `lunas` |
| `catat_status_awal_transaksi` (trigger) | Catat event awal ke `transaksi_events` |
| `proses_transaksi(id)` | Function lama (sebelum hardening) — sudah dicabut hak aksesnya (REVOKE), tetap ada di database |
| `is_99foods_owner()` | Cek apakah user login ada di `app_owners` |

### Skema D1 Cloudflare (`migrations/0001_initial.sql`)

10 tabel yang sama (`bahan_baku`, `menu`, `resep`, `pembelian_bahan`, `pengeluaran_operasional`, `transaksi`, `transaksi_detail`, `riwayat_harga_bahan`, `transaksi_events`) dengan penyesuaian SQLite: nominal rupiah jadi INTEGER, tanggal ISO TEXT, CHECK constraint untuk channel/status, plus index untuk tanggal transaksi, antrean dapur, detail, dan events. ID dan timestamp diisi oleh Pages Function saat menulis.

### Storage

- Supabase: bucket `menu-images` (public). Foto menu + avatar di `avatars/{userId}.jpg`.
- Cloudflare: bucket `99foods-images` (rencana), diakses hanya lewat `/api/images/*`.

---

## 5. API/Endpoint

### Supabase RPC (dipanggil frontend via `supabase.rpc()`)

Semua RPC hanya bisa dipanggil user `authenticated` yang juga owner:

| RPC | Dipanggil dari |
|---|---|
| `simpan_transaksi` | `src/lib/transactionService.js` (checkout Tunai / Ojek Online) |
| `buat_pesanan_qris` | `src/lib/posWorkflow.js` (checkout QRIS) |
| `konfirmasi_pembayaran_qris` | `src/lib/posWorkflow.js` |
| `batalkan_pesanan_qris` | `src/lib/posWorkflow.js` |
| `refund_transaksi` | `src/lib/posWorkflow.js` |
| `ubah_status_pesanan` | `src/lib/posWorkflow.js` |

Selain RPC, frontend membaca tabel langsung (SELECT) dan menulis tabel non-transaksi (menu, resep, bahan_baku, pembelian_bahan, pengeluaran_operasional) langsung, dijaga RLS.

### Supabase Storage

- Upload/overwrite foto: `menu-images/...` (foto menu & avatar), policy hanya owner.

### Cloudflare Pages Functions (migrasi, belum dipakai frontend)

Semua `/api/*` dijaga `functions/api/_middleware.js`:

- Verifikasi JWT Cloudflare Access: header `Cf-Access-Jwt-Assertion`, alg RS256, issuer = team domain, audience (ACCESS_AUD), email harus sama dengan `OWNER_EMAIL`, exp/nbf dicek, signature diverifikasi terhadap `/cdn-cgi/access/certs`.
- Semua respons diberi `Cache-Control: no-store`.
- Konfigurasi env wajib: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAIL`.

Endpoint yang sudah ada:

| Method & Path | Fungsi |
|---|---|
| `GET /api/me` | Return id + email user yang lolos guard (endpoint percobaan) |
| `POST /api/images` | Upload foto ke R2. Hanya JPEG, maksimal 5 MB. Return URL `/api/images/{key}` |
| `GET /api/images/[key]` | Ambil foto dari R2 (validasi format UUID key) |
| `DELETE /api/images/[key]` | Hapus foto dari R2 |

Endpoint POS di D1 (checkout, QRIS, refund, dapur, laporan) **belum diimplementasikan**.

---

## 6. User Role & Permission

Hanya ada **satu role: owner**. Tidak ada role kasir/karyawan terpisah.

- **Owner (Supabase Auth)**: satu-satunya jenis akun yang boleh memakai aplikasi. Ditentukan lewat tabel `app_owners` (dikelola manual via SQL Editor, bukan dari UI).
  - Semua tabel aplikasi punya RLS policy `owner_access` yang mewajibkan `is_99foods_owner()`.
  - Tabel `transaksi`/`transaksi_detail`: owner hanya dapat SELECT; penulisan wajib lewat RPC.
  - Tabel `app_owners` dan `transaksi_events`: hanya baca.
  - Storage `menu-images`: owner boleh upload/update/delete; publik boleh baca.
  - Script `supabase_hardening.sql` otomatis menetapkan akun sebagai owner **hanya jika** ada tepat satu akun Auth. Jika lebih dari satu, UUID owner harus diisi manual dulu.
- **Akun non-owner (authenticated)**: tidak bisa baca/tulis tabel aplikasi maupun RPC (semua ditolak RLS/GRANT).
- **Anonim/publik**: bisa membaca foto di bucket `menu-images` dan halaman Landing (`/`); semua halaman aplikasi lain redirect ke `/login` kalau belum login (ProtectedRoute di `App.jsx`).
- **Mode demo**: akun `demo@99foods.test` / `99Foods-Coba2026!` (atau tombol "Isi akun demo"). Ini bukan akun Supabase — hanya membuka sesi lokal di browser dengan data contoh; tidak bisa menyentuh data toko.
- **Cloudflare (rencana)**: login digantikan Cloudflare Access yang hanya mengizinkan email owner `fairuzharits@gmail.com` (dicek ulang di `_middleware.js`).

---

## 7. Fitur yang Sudah Selesai

Berbasis README, session.md, dan kode yang benar-benar ada di `src/`:

1. **Landing page** (`/`, `Landing.jsx`) dengan galeri dan video intro (`public/videos/99foods-intro-landscape.mp4`).
2. **Login & auth**: email+password Supabase, protected route, logo di halaman login, plus mode demo lokal lengkap dengan data contoh dan tombol reset data demo di sidebar.
3. **Dashboard** (`/app`): periode Hari Ini/7 Hari/Bulan Ini, 4 stat card (omset, modal, profit, transaksi) dengan ikon sprite `dashboard-icon-atlas.png`, chart tren customizable (tipe Bar/Line/Area, 4 tema warna, toggle series, tinggi, tersimpan di localStorage), panel warning stok < 5, top 5 menu terlaris, 5 transaksi terbaru.
4. **Kasir / Menu** (`/menu`): grid menu + foto + badge stok, filter kategori + search, popup qty dengan validasi stok, cart floating (desktop) / bottom-bar (mobile), checkout modal (nama customer, channel Tunai/QRIS/Ojek Online), gambar QRIS statis 99 FOODS, simpan pesanan QRIS sebagai menunggu, struk modal + cetak.
5. **Stok Makanan** (`/stok`, `StokHPP.jsx`): CRUD menu, stok porsi, upload foto dengan drag & crop (react-easy-crop), gambar dikompres. (Fitur Resep/HPP dihilangkan dari UI halaman ini sesuai keputusan di session.md.)
6. **Pembelian Bahan** (`/pembelian`): tab Bahan Baku (nama bebas, jumlah, satuan, harga) dan tab Operasional (Gas, Kemasan, Listrik, dll), hapus catatan saat hover.
7. **Penjualan** (`/penjualan`): riwayat transaksi (kode, tanggal, customer, channel, omset, modal, untung), search kode/nama, filter channel, modal detail + cetak struk ulang, **Transaksi Manual**, konfirmasi/batalkan pesanan QRIS menunggu, **refund penuh** dengan alasan dan opsi kembalikan stok, riwayat perubahan status (transaksi_events).
8. **Pesanan Dapur** (`/dapur`): antrean pesanan lunas dengan status Baru → Diproses → Siap → Diserahkan, sinkron antar perangkat via Supabase Realtime.
9. **Laporan** (`/laporan`): filter tanggal Dari–Sampai + shortcut Bulan Ini/Bulan Lalu, stat card (omset, modal terpakai, laba bersih kas, pengeluaran), chart customizable (sama dengan dashboard), pie omset per channel, tabel performa menu, **Export Excel 3 sheet** (Ringkasan, Transaksi, Menu Terlaris). Pesanan menunggu/dibatalkan tidak masuk omzet; refund mengurangi omzet pada tanggal refund (logika `cashLedger.js`).
10. **Cetak struk**: cetak browser (`window.print()` + CSS print thermal 80mm) dan **cetak Bluetooth** via Web Serial (Classic/SPP) atau Web Bluetooth (BLE) dengan beberapa profil UUID umum + fallback cetak browser (`printerService.js`, `BluetoothPrintButton.jsx`).
11. **Profil**: upload avatar drag & crop ke `menu-images/avatars/{userId}.jpg`, disimpan di `user_metadata.avatar_url` (tanpa tabel baru), hapus avatar.
12. **Mobile responsive**: sidebar jadi drawer, cart jadi bottom-bar, modal jadi bottom-sheet, print CSS pakai `visibility` agar struk aman.
13. **Pengambilan data besar bertahap** (`fetchAllRows.js`) untuk rekap/ekspor + pagination server di tabel transaksi.
14. **Mode demo lengkap** (`demoSupabase.js`) — termasuk mock realtime listener.
15. **Tes otomatis frontend**: `npm test` (7 file test: schema POS, fetchAllRows, cash ledger, demo supabase, request id, printer service, transaction service).
16. **Persiapan migrasi Cloudflare**: skema D1 diterapkan ke database `99foods-db` (9 tabel aplikasi), guard API Access sudah ditulis, proyek Pages dibuat dengan binding D1 production.

---

## 8. Fitur yang Belum Selesai

Dari README (roadmap), MIGRATION.md, dan `docs/cloudflare-cutover.md`:

1. **Migrasi Cloudflare belum jadi**:
   - R2 belum diaktifkan di akun (error `10042`) → upload foto belum bisa.
   - Cloudflare Access belum diaktifkan → guard `/api/*` belum bisa jalan penuh.
   - Endpoint POS di D1 belum diimplementasikan; frontend masih memanggil Supabase; data Supabase belum diimpor ke D1.
2. **Aktivasi potongan komisi ojek online** (GoFood/GrabFood) — belum ada perhitungan komisi di kode.
3. **Notifikasi stok via WhatsApp/Telegram bot** — belum ada.
4. **Manajemen pre-order terintegrasi** — belum ada.
5. **Upload foto via kamera HP (mobile)** — belum ada (upload masih file picker).
6. **Edit transaksi yang sudah dibuat** — belum ada di UI.
7. **Hapus transaksi di Penjualan** — belum ada tombol hapus.
8. **Verifikasi printer fisik** — UUID BLE WOYA dan printer RPP02N belum diuji di perangkat nyata (dicatat di MIGRATION.md).
9. Catatan dari git history: fitur AI chatbot (Grok via n8n) pernah ditambahkan (commit `f3b13c5`) lalu **dihapus** (commit `79f1400`) — tidak ada di kode sekarang.

---

## 9. Business Rules

Aturan yang benar-benar terlihat di kode/SQL:

1. **Laba Bersih (Kas)** = Total Omset − Total Pembelian Bahan − Pengeluaran Operasional. Ini basis kas, bukan akrual.
2. **`transaksi.total_untung`** = total_omset − total_modal (generated column), yaitu margin kotor per transaksi berdasarkan HPP — **berbeda** dari laba kas periode. HPP di transaksi di-snapshot saat checkout (harga diambil dari tabel menu di server, bukan dari browser).
3. **HPP per menu** = Σ `resep.jumlah × harga_per_satuan`, otomatis di-update trigger saat resep berubah.
4. **Modal Terpakai** = SUM(`pembelian_bahan.total`) dalam periode (belanja bahan, cash basis — bukan HPP per porsi).
5. **Stok menu dipotong otomatis** saat checkout (`simpan_transaksi`) dengan row lock (`FOR UPDATE`) dalam satu transaksi database. Stok kurang → seluruh transaksi ditolak (tidak ada header/detail parsial).
6. **Idempotensi checkout**: setiap checkout punya `client_request_id` (UUID dari `src/utils/requestId.js`). Ulangi RPC dengan ID sama → mengembalikan transaksi lama, tidak membuat penjualan kedua.
7. **Validasi checkout di server**: 1–100 item per transaksi, qty harus bilangan bulat positif, menu yang sama hanya boleh muncul sekali, menu harus aktif, channel hanya Tunai/QRIS/Ojek Online.
8. **QRIS = dua langkah**: QRIS tidak boleh langsung `lunas` (trigger `cegah_qris_lunas_langsung`). Pesanan dibuat sebagai `menunggu` + `menunggu_pembayaran` (tanpa potong stok, tanpa menambah omset). Setelah kasir cek notifikasi BNI Merchant (QRIS statis, gambar tidak memverifikasi dana), konfirmasi pembayaran → stok dipotong ulang secara atomik, status `lunas`, masuk antrean dapur.
9. **Batalkan pesanan QRIS** hanya untuk status `menunggu`, alasan minimal 3 karakter (maks 500), stok & omset tetap.
10. **Refund** hanya untuk transaksi `lunas`, alasan minimal 3 karakter. Opsional kembalikan stok — **ditolak** jika ada item yang menunya sudah dihapus. Status order jadi `dibatalkan` kecuali sudah `diserahkan`.
11. **Status dapur** hanya boleh bergerak: `baru` → `diproses` → `siap` → `diserahkan` (perpindahan lain ditolak). Pesanan historis sebelum migrasi diberi status `diserahkan` agar tidak masuk antrean.
12. **Omzet neto**: pesanan menunggu/dibatalkan tidak masuk omzet; refund mengurangi omzet pada **tanggal refund** (bukan tanggal penjualan) — dihitung `cashLedger.js` dengan zona waktu Asia/Jakarta.
13. **Hapus menu tidak menghapus riwayat penjualan**: `transaksi_detail.menu_id` jadi NULL (ON DELETE SET NULL), snapshot nama/harga/hpp tetap ada.
14. **Pembelian bahan dengan `bahan_id`**: otomatis menambah stok bahan dan mencatat riwayat harga. Tanpa `bahan_id` (input bebas), hanya dicatat.
15. **Nama customer & catatan opsional** di semua form; disimpan NULL jika kosong.
16. **Stok porsi menu (`stok_menu`) bersifat manual** diisi owner — berbeda dari stok bahan baku. Nullable berarti stok tidak dipakai/dicatat untuk menu itu.
17. **Akun demo tidak boleh menyentuh data Supabase** — semua operasi demo dilayani localStorage.
18. **Foto upload Cloudflare (rencana)**: hanya JPEG maksimal 5 MB.

---

## 10. Bug / Technical Debt

Yang terdokumentasi di MIGRATION.md, session.md, dan terlihat dari kode:

1. **`supabase_migration.sql` destruktif** — file ini DROP dan membuat ulang tabel `resep`. MIGRATION.md secara eksplisit melarang menjalankannya ulang di database yang sudah berisi data. Instalasi baru harus mengikuti urutan: schema → migration → hardening → pos_workflow.
2. **Error klasik saat migrasi belum dijalankan**: `column transaksi.payment_status does not exist` — frontend lama akan menampilkan data lama; fitur QRIS/dapur/refund baru aktif setelah `supabase_pos_workflow.sql` diterapkan.
3. **Sisa function lama `proses_transaksi`** masih ada di database tapi sudah di-REVOKE (tidak bisa dipanggil). Ini debt kecil yang sebaiknya dibersihkan.
4. **Schema awal (`supabase_schema.sql`) masih membawa policy lama** `authenticated_full_access` (semua user login bisa apa saja) — sudah digantikan policy owner di `supabase_hardening.sql`, tapi file schema awal tidak diperbarui, jadi bisa menyesatkan kalau dibaca terpisah.
5. **QRIS statis tidak memverifikasi dana** — konfirmasi pembayaran manual oleh kasir setelah cek BNI Merchant. Salah konfirmasi = transaksi lunas padahal uang belum masuk (dicatat sebagai risiko prosedur, bukan bug kode).
6. **Printer Bluetooth belum terverifikasi** — profil UUID BLE WOYA belum diuji di printer RPP02N fisik; Web Serial/Web Bluetooth butuh HTTPS/localhost, jadi akses via `http://192.168.x.x` tidak punya konteks aman.
7. **Refund stok menu lama** — kalau menu sudah dihapus (menu_id NULL di detail), refund wajib tanpa pengembalian stok. Ini disengaja, tapi owner perlu paham batasannya.
8. **`total_untung` vs Laba Kas** — dua angka "untung" yang beda definisi bisa membingungkan pengguna (margin kotor per transaksi vs laba kas periode). Sudah dijelaskan di README, tapi rawan salah baca.
9. **File sampah di repo**: `test_push.txt` (sisa tes push pertama), `dist/` di folder lokal, `.env` berisi kredensial Supabase ada di working directory (harus tetap di luar git — `.gitignore` sudah mengaturnya).
10. **Sejarah fitur chatbot**: ditambahkan lalu dihapus pada commit berikutnya — tidak ada kode mati yang tertinggal, tapi ini contoh perubahan arah fitur yang perlu dicatat.
11. **Frontend dan SQL harus rilis bersama** — MIGRATION.md menegaskan frontend checkout baru wajib diterapkan dalam satu jendela pemeliharaan bersama `simpan_transaksi` + workflow SQL, kalau tidak fitur baru tidak akan berfungsi.
12. **Tes SQL/RLS belum otomatis** — MIGRATION.md mencatat "Tes SQL dan akses role perlu dijalankan pada proyek Supabase yang memakai schema sebenarnya", artinya pemeriksaan keamanan database masih manual.

---

## 11. Decision Log

Keputusan penting yang terlihat dari git history, SQL, dan dokumen:

| # | Keputusan | Alasan / bukti |
|---|---|---|
| 1 | Resep diubah: bahan diketik bebas (teks), tidak lagi wajib terhubung `bahan_baku` | `supabase_migration.sql` drop & recreate tabel `resep`; input lebih fleksibel untuk owner |
| 2 | Hitung laba pakai basis kas: Profit Bersih = Omset − Belanja Bahan − Operasional | session.md "Perubahan Logic Profit (Cash Basis)"; HPP resep tidak dipakai untuk laba periode |
| 3 | Halaman stok disederhanakan jadi "Stok Makanan" (CRUD menu + stok porsi), fitur Resep/HPP dihilangkan dari UI | session.md; halaman `StokHPP.jsx` |
| 4 | Dark mode dihapus, mode light only | session.md (ThemeContext dihapus) |
| 5 | Hardening database: role owner tunggal, RLS owner-only, checkout hanya via RPC atomik, idempotensi `client_request_id` | `supabase_hardening.sql` (komentar di file menjelaskan alasan keamanan) |
| 6 | QRIS wajib dua langkah (menunggu → konfirmasi) + trigger pemblokiran QRIS langsung lunas | `supabase_pos_workflow.sql`; QRIS statis tidak verifikasi otomatis |
| 7 | Antrean dapur + riwayat status (`transaksi_events`) + Realtime | `supabase_pos_workflow.sql`, halaman `PesananDapur.jsx` |
| 8 | Refund full dengan alasan wajib dan opsi kembalikan stok | `supabase_pos_workflow.sql`, halaman Penjualan |
| 9 | Mode demo lokal (mock Supabase di browser) agar bisa demo tanpa menyentuh data toko | `demoSupabase.js`, README "Akun Demo" |
| 10 | Cetak Bluetooth memakai Web Serial + Web Bluetooth native (tanpa paket `escpos-buffer` seperti rencana awal `nextfiture.md`) | `printerService.js` sudah jadi tanpa dependency tambahan; `nextfiture.md` adalah plan lama yang tidak dieksekusi persis |
| 11 | Pengambilan data rekap/ekspor bertahap per 500 baris | `fetchAllRows.js` + README known issue yang sudah dicentang |
| 12 | AI chatbot (Grok via n8n) ditambahkan lalu dihapus | commit `f3b13c5` (tambah) dan `79f1400` (hapus) |
| 13 | Migrasi backend ke Cloudflare Pages + D1 + R2 + Cloudflare Access, menggantikan Vercel+Supabase | `docs/cloudflare-cutover.md`, `docs/cloudflare-supabase-hosting-research-2026-11-02.md`, `docs/arenhost-expert-99foods-hosting-research-2026-11-02.md`, `wrangler.toml` |
| 14 | Owner email tunggal untuk Access: `fairuzharits@gmail.com` | `docs/cloudflare-cutover.md` |
| 15 | Landing page publik dengan video intro & galeri produk | commit `4e1dc44`, `516d424`, file `src/pages/Landing.jsx`, `public/videos/` |
| 16 | Fitur halaman selesai ditandai pagination server (bukan infinite scroll) | README "Known Issues" item yang dicentang |

---

## 12. Deployment Notes

### Local development

```bash
npm install
cp .env.example .env   # isi VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
npm run dev            # http://localhost:5173
npm test               # tes frontend (node --test)
npm run build          # build produksi -> dist/
npm run preview        # preview build
```

### Menyiapkan database Supabase (urutan wajib)

1. Instalasi baru: `supabase_schema.sql` → `supabase_migration.sql` → buat 1 akun owner di Supabase Auth → `supabase_hardening.sql` → `supabase_pos_workflow.sql`.
2. Database lama: **jangan** jalankan ulang `supabase_migration.sql` (drop tabel resep). Backup dulu, lalu jalankan `supabase_hardening.sql` dan `supabase_pos_workflow.sql` dalam satu jendela pemeliharaan, lalu terapkan frontend baru.
3. Jika ada lebih dari satu akun Auth, isi `app_owners` manual dulu (lihat MIGRATION.md langkah 4).
4. Buat bucket Storage publik `menu-images`.
5. Setelah migrasi, jalankan checklist pemeriksaan di MIGRATION.md (checkout, stok, idempotensi, QRIS, refund, dapur, printer, laporan contoh: omset 100rb − bahan 30rb − ops 10rb = laba kas 60rb).

### Deploy Vercel (rencana awal, tercatat di README/session)

1. Import repo GitHub `OrganicoconutSugar/99FOODS` di vercel.com/new.
2. Framework preset: Vite (auto-detect).
3. Env vars wajib: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
4. Deploy → domain `*.vercel.app`.

### Migrasi Cloudflare (status 2026-11-02, dari docs/cloudflare-cutover.md)

Sudah: D1 `99foods-db` dibuat (APAC), 9 tabel diterapkan, proyek Pages `99foods.pages.dev` dibuat dengan binding D1 production, guard API ditulis, skema lolos parser SQLite.

Belum: R2 dan Cloudflare Access belum diaktifkan di akun; bucket `99foods-images` belum dibuat; `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAIL` belum diisi di Pages production; endpoint POS belum diimplementasikan; frontend masih memanggil Supabase; data belum diimpor.

Langkah selanjutnya (dari dokumen cutover): aktifkan R2 + Zero Trust Access → buat bucket → set env Pages → isi `wrangler.toml` dari `wrangler.toml.example` → terapkan migrasi ke D1 lokal dulu → impor data Supabase (konversi tipe + rekonsiliasi baris/stok/omzet/status) → implementasikan endpoint POS dan ganti panggilan Supabase → uji login, checkout idempoten, QRIS, refund, dapur, laporan, gambar, printer → baru pindahkan trafik production. Tidak ada data Supabase yang dihapus oleh tahap persiapan.

### Catatan printer

- Pasangkan printer RPP02N di pengaturan Bluetooth OS sebelum "Cetak Bluetooth Classic" (Web Serial, profil SPP). BLE via "Coba koneksi BLE". Butuh HTTPS/localhost. Jika gagal, gunakan Cetak Browser.

---

## 13. MOC (Map of Content)

Peta dokumen & file penting — mulai dari sini kalau mau paham project:

**Dokumen project**
- `README.md` — ringkasan fitur, tech stack, schema, setup, logika bisnis, known issues.
- `session.md` — catatan teknis & progres historis (paling detail soal keputusan UI/logic).
- `MIGRATION.md` — cara menerapkan perubahan database + checklist pasca migrasi + catatan printer.
- `nextfiture.md` — plan lama integrasi printer Bluetooth (status: plan only, sudah diimplementasikan dengan pendekatan berbeda di `printerService.js`).
- `docs/cloudflare-cutover.md` — status & langkah migrasi ke Cloudflare.
- `docs/cloudflare-supabase-hosting-research-2026-11-02.md` dan `docs/arenhost-expert-99foods-hosting-research-2026-11-02.md` — riset hosting.
- `docs/knowledge-99foods-dashboard.md` — dokumen ini.

**SQL database**
- `supabase_schema.sql` → schema awal (referensi).
- `supabase_migration.sql` → restrukturisasi resep + kolom tambahan (destruktif, jangan rerun di data hidup).
- `supabase_hardening.sql` → role owner, RLS, `simpan_transaksi` atomik.
- `supabase_pos_workflow.sql` → QRIS menunggu, dapur, refund, transaksi_events.
- `supabase_reset.sql` + `reset_storage.js` → reset data uji.
- `migrations/0001_initial.sql` → skema D1 Cloudflare.

**Kode inti**
- `src/App.jsx` — routing & proteksi halaman.
- `src/context/AuthContext.jsx` — login, avatar, mode demo.
- `src/lib/supabase.js` / `transactionService.js` / `posWorkflow.js` / `cashLedger.js` / `fetchAllRows.js` / `demoSupabase.js` / `printerService.js` / `posSchema.js`.
- `src/utils/requestId.js` — UUID idempotensi.
- Halaman: `Landing`, `Login`, `Dashboard`, `KasirMenu`, `StokHPP`, `PembelianBahan`, `Penjualan`, `PesananDapur`, `Laporan`.
- UI penting: `StrukPrint.jsx`, `BluetoothPrintButton.jsx`, `ChartSettings.jsx`, `ImageCropper.jsx`, `ErrorBoundary.jsx`.
- Cloudflare: `functions/api/_middleware.js`, `functions/api/me.js`, `functions/api/images/*`.
- Konfigurasi: `package.json`, `vite.config.js` (port 5173), `tailwind.config.js` (palet sage), `wrangler.toml` / `wrangler.toml.example`, `.env.example`.

---

## 14. Readme (Ringkasan Cara Menjalankan)

**Apa ini?** Aplikasi POS + stok + laporan keuangan untuk 99Foods (usaha kuliner kecil). Satu owner, data tersimpan di Supabase (saat ini), sedang dimigrasikan ke Cloudflare.

**Menjalankan lokal:**
1. `npm install`
2. Salin `.env.example` jadi `.env`, isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
3. Siapkan database sesuai urutan SQL di bagian Deployment Notes, dan buat bucket `menu-images`.
4. `npm run dev` → buka http://localhost:5173

**Login:**
- Owner: akun Supabase yang terdaftar di `app_owners`.
- Demo: `demo@99foods.test` / `99Foods-Coba2026!` (data contoh lokal di browser, tombol "Isi akun demo" tersedia di halaman login; reset via tombol di sidebar).

**Routing:**

| Path | Halaman |
|---|---|
| `/` | Landing (publik) |
| `/login` | Login |
| `/app` | Dashboard |
| `/menu` | Kasir (Menu) |
| `/stok` | Stok Makanan |
| `/pembelian` | Pembelian Bahan & Operasional |
| `/penjualan` | Riwayat Transaksi |
| `/dapur` | Pesanan Dapur |
| `/laporan` | Laporan & Export Excel |

**Perintah:**

| Command | Fungsi |
|---|---|
| `npm run dev` | Dev server port 5173 |
| `npm run build` | Build produksi ke `dist/` |
| `npm run preview` | Preview build |
| `npm test` | Tes frontend (node --test) |

**Warna brand:** palet `sage` di `tailwind.config.js` — primary `#5c835c`, background `#fafaf9`, light `#f4f7f4`, dark `#324532`.
