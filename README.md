<div align="center">
  <img src="./src/assets/element/logo.png" alt="Logo 99Foods" width="115" />

  <h1>99Foods — Website &amp; Dashboard Operasional</h1>
  <p><strong>One Bite At A Time</strong></p>
  <p>
    Website resmi sekaligus aplikasi kasir, pemesanan Pre-Order (PO), stok bahan, dapur, dan laporan keuangan untuk usaha kuliner <strong>99Foods</strong>.
  </p>

  <p>
    <a href="https://99foods.my.id">
      <img src="https://img.shields.io/badge/Website-99foods.my.id-5c835c?style=for-the-badge" alt="Website 99Foods" />
    </a>
    <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=181512" alt="React 18" />
    <img src="https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 5" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Laravel-12-FF2D20?style=for-the-badge&logo=laravel&logoColor=white" alt="Laravel 12" />
    <img src="https://img.shields.io/badge/PHP-8.3-777BB4?style=for-the-badge&logo=php&logoColor=white" alt="PHP 8.3" />
    <img src="https://img.shields.io/badge/MariaDB-Database-003545?style=for-the-badge&logo=mariadb&logoColor=white" alt="MariaDB" />
    <img src="https://img.shields.io/badge/Google_Gemini-AI_Chatbot-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" />
  </p>
</div>

---

## Tentang 99Foods

**99Foods** adalah aplikasi web all-in-one yang dibuat untuk membantu operasional harian bisnis kuliner 99Foods sekaligus mempermudah pelanggan saat mau memesan makanan secara online.

Di satu website yang sama, aplikasi ini terbagi menjadi dua sisi utama:
1. **Halaman Publik untuk Pelanggan** — tempat pengunjung mengenal 99Foods, bertanya langsung ke asisten chat **Mimin 99Foods**, memilih menu Pre-Order (PO), membagikan titik lokasi pengantaran, membayar lewat QRIS/COD, dan memantau status pesanannya secara langsung.
2. **Dashboard Operasional untuk Owner & Kasir** — tempat mengelola kasir harian, antrean dapur, stok & modal (HPP), pembelian bahan baku, kloter Pre-Order, rekap masak, hingga laporan omset dan ekspor Excel.

---

## Framework & Teknologi yang Digunakan

| Bagian | Teknologi / Framework | Kegunaan |
| :--- | :--- | :--- |
| **Frontend** | **React 18** + **Vite 5** | Membangun tampilan web yang cepat, responsif di HP maupun laptop, dan ringan saat dibuka. |
| **Styling UI** | **Tailwind CSS 3** + Custom CSS | Mengatur desain khas 99Foods yang bersih, tajam, dan rapi di layar mobile maupun desktop. |
| **Navigasi & Grafik** | **React Router 6**, **Recharts**, **Lucide Icons** | Perpindahan halaman tanpa reload, grafik omset harian, dan ikon antarmuka. |
| **Backend & API** | **Laravel 12** (**PHP 8.3**) | Mengolah seluruh data transaksi, login owner, keamanan CSRF/session, unggahan gambar, dan logika Pre-Order. |
| **Database** | **MariaDB** *(produksi)* / **SQLite** *(lokal)* | Menyimpan data menu, kloter PO, pesanan, transaksi kasir, stok, pembelian bahan, dan pengaturan chatbot. |
| **Chatbot AI** | **Laravel AI SDK** + **Google Gemini** | Menggerakkan asisten chat **Mimin 99Foods** yang menjawab pertanyaan pelanggan dengan bahasa santai dan ramah, tetap mengacu pada data toko yang sedang aktif. |
| **Fitur Pendukung** | **Web Bluetooth (ESC/POS)**, **Google Maps**, **Export Excel XML** | Cetak struk kasir thermal 58 mm, arahkan kurir langsung ke lokasi pembeli di Google Maps (diurutkan dari jarak terdekat), serta unduh laporan penjualan ke Excel. |

---

## Penjelasan Fitur Secara Mendetail

### 1. Halaman Publik (Untuk Pembeli)

- **Landing Page (`/`)**
  Halaman utama yang memperkenalkan 99Foods, sajian andalan, promo, dan tombol langsung menuju halaman pemesanan Pre-Order.
- **Halaman Pre-Order (`/preorder`)**
  Halaman khusus bagi pelanggan untuk memesan makanan sesuai kloter PO yang sedang dibuka. Di sini pelanggan bisa melihat:
  - Status kloter PO (sedang buka atau tutup), jadwal hari pengantaran/ready, serta batas waktu tutup order.
  - Daftar menu khusus PO lengkap dengan kategori, foto, deskripsi singkat, dan harga.
  - Pilihan pengambilan: **Diantar (Delivery)** — diantar serentak mulai dari rumah terdekat, dilengkapi tombol **Bagikan Lokasi GPS** atau tempel link Google Maps + patokan rumah — atau **Pickup Sendiri**.
  - Pilihan pembayaran: **QRIS (`99 FOODS QR`)** yang bisa langsung di-scan lalu unggah screenshot bukti bayar di halaman pesanan, atau **COD** bayar tunai saat makanan diterima.
  - Tombol **Pesanan Saya** & halaman **Status Pesanan (`/preorder/status/:token`)** agar pembeli bisa mengecek progres pesanannya (diterima, dimasak, siap antar/ambil, sampai selesai) kapan saja.
- **Chatbot Asisten "Mimin 99Foods"**
  Widget chat di pojok bawah pada Landing Page dan halaman Pre-Order. Pelanggan bisa klik pertanyaan cepat atau mengetik bebas soal cara pesan, jadwal PO berikutnya, promo yang sedang jalan, syarat free ongkir, hingga kontak Instagram dan WhatsApp admin. Jawabannya dibuat santai layaknya chat dengan penjual asli, dan otomatis menolak halus kalau ditanya hal di luar topik 99Foods.

### 2. Dashboard Internal (Untuk Owner / Kasir)

Seluruh halaman internal dilindungi login khusus owner (`/login`) menggunakan session dan proteksi CSRF Laravel.

- **Dashboard Ringkasan (`/app`)**
  Menampilkan gambaran singkat performa bisnis: **Omset Kasir Langsung** dan **Omset Pre-Order (PO)** yang ditampilkan terpisah supaya mudah dipantau, laba bersih kas, grafik penjualan harian (bisa difilter *Semua / Kasir / Pre-Order*), transaksi terbaru, dan pengingat stok.
- **Kasir & Kelola Menu (`/menu`)**
  Tempat mencatat penjualan langsung di tempat (tunai atau QRIS), mengurangi stok otomatis saat checkout, mencetak struk thermal 58 mm via Bluetooth atau print browser, sekaligus menambah/mengubah daftar menu harian dan fotonya.
- **Kelola Pre-Order (`/preorder-admin`) & Riwayat Kloter (`/preorder-history`)**
  Pusat kendali seluruh aktivitas PO dalam satu halaman dengan beberapa tab:
  - **Pesanan Masuk:** Melihat semua pesanan di kloter aktif, membuka foto bukti transfer QRIS untuk diverifikasi, menandai pesanan COD lunas (otomatis masuk ke laporan keuangan), klik langsung rute Google Maps ke rumah pembeli (bisa diurutkan dari jarak terdekat), dan tombol chat WhatsApp ke pembeli.
  - **Rekap Masak:** Menghitung otomatis total porsi per menu yang harus dimasak di dapur (memisahkan jumlah Delivery dan Pickup) plus tombol salin rekap untuk dibagikan ke tim dapur.
  - **Menu PO:** Katalog menu khusus untuk Pre-Order yang terpisah dari menu kasir harian — bisa buat menu baru khusus PO atau impor 1 klik dari `/menu`.
  - **Kelola Batch:** Membuka kloter PO baru, mengatur tanggal & jam ready, batas tutup order, menyalin link `/preorder`, dan mengarsipkan kloter yang sudah selesai ke halaman **Riwayat Kloter (`/preorder-history`)**.
  - **Chatbot & Promo:** Mengatur batas jarak free ongkir, promo saat PO dibuka, daftar promo umum 99Foods, nomor WhatsApp admin, dan akun Instagram resmi 99Foods yang dibaca otomatis oleh chatbot.
- **Pesanan Dapur (`/dapur`)**
  Tampilan antrean pesanan untuk tim dapur agar lebih mudah memantau pesanan mana yang baru masuk, sedang dimasak, dan sudah selesai.
- **Stok & HPP (`/stok`) serta Pembelian Bahan (`/pembelian`)**
  Mencatat ketersediaan stok, harga pokok produksi (HPP) tiap menu, serta pengeluaran belanja bahan baku sehingga perhitungan modal dan keuntungan lebih jelas.
- **Riwayat Penjualan (`/penjualan`)**
  Daftar seluruh transaksi yang masuk, lengkap dengan fitur konfirmasi pembayaran QRIS tertunda, pembatalan, dan refund.
- **Laporan Keuangan (`/laporan`)**
  Laporan menyeluruh berdasarkan rentang tanggal: perbandingan omset kasir langsung vs omset Pre-Order, **Laporan Penjualan Porsi khusus PO**, performa menu terlaris, dan tombol **Export Excel** untuk rekap pembukuan.

---

## Alur Pemakaian Sehari-hari

### Untuk Pembeli
1. **Buka website 99Foods** (`https://99foods.my.id`) lewat HP atau laptop. Kalau masih bingung soal jadwal PO, promo, atau ongkir, tinggal klik **Tanya 99Foods** di pojok bawah untuk ngobrol sama Mimin.
2. **Masuk ke halaman Pre-Order** (`/preorder`) saat kloter sedang dibuka, lalu lihat jadwal hari pengantaran dan pilih menu beserta jumlah porsinya.
3. **Isi data pesanan** dengan klik **Lanjut Pre-Order**: pilih mau **Diantar** (klik tombol lokasi GPS atau tempel link Google Maps + tulis patokan rumah) atau **Pickup Sendiri**, isi nama & nomor WhatsApp aktif, lalu pilih bayar **QRIS** atau **COD**.
4. **Selesaikan pembayaran & pantau status**: kalau pilih QRIS, tinggal scan gambar `99 FOODS QR` lalu unggah screenshot bukti bayarnya di halaman itu juga. Kalau pilih COD, tinggal siapkan uang tunai saat makanan sampai. Progres masak sampai siap antar bisa dicek lagi lewat tombol **Pesanan Saya**.

### Untuk Penjual / Owner
1. **Login ke dashboard** lewat `/login` untuk masuk ke ruang kerja internal 99Foods.
2. **Saat mau buka kloter PO**, masuk ke **Pre-Order (PO)** (`/preorder-admin`): cek daftar menu di tab **Menu PO**, pastikan promo/ongkir/IG/WA di tab **Chatbot & Promo** sudah sesuai, lalu buat kloter baru di tab **Kelola Batch** dan bagikan link `/preorder` ke pelanggan.
3. **Saat pesanan PO masuk**, cek bukti transfer QRIS di tab **Pesanan Masuk** lalu klik konfirmasi lunas. Menjelang waktu masak, buka tab **Rekap Masak** untuk tahu persis berapa porsi tiap menu yang harus disiapkan.
4. **Saat pengantaran serentak**, urutkan daftar pesanan dari jarak terdekat, lalu klik link Maps di tiap pesanan untuk langsung membuka rute navigasi di aplikasi Google Maps HP. Setelah pesanan COD diterima dan dibayar, tandai lunas agar omsetnya langsung tercatat.
5. **Untuk penjualan harian di luar PO**, gunakan menu **Kasir & Menu** (`/menu`), pantau antrean di **Dapur** (`/dapur`), catat belanja bahan di **Pembelian Bahan** (`/pembelian`), dan cek total pemasukan serta unduh rekap Excel kapan saja di halaman **Laporan** (`/laporan`).

---

## Cara Menjalankan di Komputer Lokal

Pastikan sudah terpasang **Node.js (v18+)**, **PHP 8.3+**, dan **Composer**.

### 1. Jalankan Backend (Laravel)
```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8000
```

> Untuk mengaktifkan chatbot AI Gemini di lokal, tambahkan `AI_PROVIDER=gemini` dan `GEMINI_API_KEY=...` di file `backend/.env` (file `.env` sudah masuk `.gitignore` sehingga tidak ikut ter-push ke GitHub).

### 2. Jalankan Frontend (React + Vite)
Buka terminal baru di folder utama proyek:
```bash
npm ci
npm run dev
```

Setelah keduanya berjalan, buka browser ke `http://localhost:5173`.

### 3. Menjalankan Pengujian & Build Produksi
```bash
# Tes & build frontend
npm test
npm run build

# Tes backend Laravel
cd backend && php artisan test
```

---

## Catatan Keamanan & Deployment

- File `.env` dan seluruh API key/password database tidak pernah disimpan di repository GitHub dan hanya dikonfigurasi langsung di server hosting.
- Panduan teknis pemasangan di hosting produksi tersedia di [`docs/arenhost-deployment.md`](docs/arenhost-deployment.md).
