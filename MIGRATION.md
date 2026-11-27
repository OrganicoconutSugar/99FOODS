# Migrasi dan pemeliharaan database 99Foods

Produksi 99Foods memakai Laravel 12 dan MariaDB pada ArenHost. Dokumen ini menggantikan prosedur Supabase lama.

## Sebelum migrasi

1. Cadangkan database MariaDB dan `storage/app/public`.
2. Pastikan `.env` menunjuk ke database `foodsmyi_99foods`.
3. Jangan menjalankan migrasi dengan credential database dari frontend.
4. Hentikan checkout sementara untuk perubahan schema yang menyentuh transaksi atau stok.

## Menjalankan migrasi

```bash
cd /home/foodsmyi/99foods-api
php artisan migrate --force
php artisan optimize
```

Periksa status:

```bash
php artisan migrate:status
```

## Aturan transaksi POS

- Checkout harus atomik dan idempotent.
- Stok dikunci dan diperiksa di server sebelum dikurangi.
- QRIS pending tidak mengurangi stok sebelum dikonfirmasi.
- Refund tidak boleh diproses dua kali.
- Semua endpoint produksi hanya dapat dipakai owner yang terautentikasi.

## Rollback

Jangan menjalankan `migrate:rollback` pada produksi tanpa cadangan dan pemeriksaan dampak. Untuk perubahan berisiko, pulihkan database dari backup yang konsisten dengan folder upload.

## Cache setelah deployment

```bash
php artisan optimize:clear
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

Pembersihan cache tidak menghapus transaksi, akun, foto, atau tabel MariaDB.
