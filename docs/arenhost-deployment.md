# Deploy 99Foods di ArenHost Expert

## Arsitektur produksi

- `https://99foods.my.id` melayani aset React statis dari `/home/foodsmyi/public_html`.
- Permintaan `/api/*` diteruskan oleh `.htaccess` ke Laravel 12 di `/home/foodsmyi/99foods-api`, di luar document root.
- Laravel menyimpan akun, menu, transaksi, laporan, dan sesi di MariaDB/file lokal ArenHost. Foto menu dan avatar disimpan di `storage/app/public/uploads` pada hosting yang sama.
- QRIS tetap menggunakan gambar statis dan konfirmasi manual oleh owner. Ini bukan integrasi otomatis dengan penyedia pembayaran.
- Akun demo hanya memakai penyimpanan browser dan tidak menulis ke database produksi.

## Prasyarat yang telah diaudit

Akun `foodsmyi` memiliki PHP 8.2.35, Composer 2.10.3, MariaDB 11.4.13, Terminal/SSH, dan ekstensi PHP Laravel yang diperlukan. Domain primer memakai document root `/home/foodsmyi/public_html`. Pada verifikasi 14 November 2026, DNS, HTTPS, landing page, health check Laravel, dan endpoint CSRF produksi telah aktif.

## Urutan pemasangan

1. Di cPanel, buat database MariaDB kosong dan user database, lalu beri `ALL PRIVILEGES` hanya pada database tersebut. Nama lengkap akan memakai prefix akun `foodsmyi_`.
2. Periksa isi `public_html` sebelum memasang. Simpan cadangan file lama jika ada. Ekstrak paket rilis di `/home/foodsmyi`, sehingga terbentuk `99foods-api` dan aset baru di `public_html`.
3. Melalui Terminal cPanel, jalankan dari `/home/foodsmyi/99foods-api`:

   ```bash
   composer install --no-dev --optimize-autoloader --no-interaction
   bash scripts/arenhost-setup.sh
   ```

   Wizard mengisi `.env` pada server melalui prompt password tersembunyi, membuat `APP_KEY`, menjalankan migrasi, meminta password owner, dan membuat symlink foto. Jangan menaruh `.env` di `public_html` dan jangan memasukkan kata sandi ke chat. Password owner minimal 12 karakter; email owner dikunci ke `fairuzharits@gmail.com`.

4. Jalankan AutoSSL untuk `99foods.my.id` setelah DNS aktif, lalu verifikasi HTTPS tanpa peringatan sertifikat.

## Pemeriksaan setelah pemasangan

- `/api/csrf` mengembalikan JSON dan cookie sesi.
- Login owner berhasil; menu, stok, pembelian, transaksi tunai, QRIS tertunda/konfirmasi, refund, dan laporan bekerja di browser.
- Upload gambar menu/avatar menghasilkan URL `/storage/uploads/...` yang dapat dibuka.
- Data demo tetap terpisah dari database owner.
- Jika pemasangan gagal sebelum data baru dibuat, pulihkan berkas `public_html` sebelumnya. Setelah data produksi dibuat, cadangkan database dan `storage/app/public` sebelum rollback.

## Data lama

Sesuai pilihan owner, database ArenHost dimulai kosong. Tidak ada ekspor atau impor data Supabase, termasuk akun dan foto lama. Akun owner dibuat baru di ArenHost.
