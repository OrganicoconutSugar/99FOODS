# Kelayakan ArenHost Cheap Hosting Expert untuk 99Foods

**Tanggal verifikasi:** 2026-11-02 (Asia/Jakarta)  
**Ruang lingkup sumber:** halaman produk, kebijakan, status, dan dokumentasi resmi ArenHost/ArenPedia; dokumentasi resmi Vite, React Router, Supabase, n8n, Chrome, dan MDN. Tidak memakai ulasan atau situs pembanding.  
**Kesimpulan singkat:** paket **Expert cocok secara teknis untuk melayani hasil build statis frontend 99Foods**, dengan syarat rewrite SPA dan HTTPS berfungsi. Paket ini **tidak dapat menggantikan backend Supabase saat ini** dan belum terbukti cocok untuk menjalankan n8n. Untuk POS produksi, pembelian sebaiknya menunggu jawaban tertulis support tentang rewrite, batas resource, backup, uptime/SLA, dan ketentuan perpanjangan.

## Keputusan per komponen

| Komponen 99Foods | Expert | Alasan |
|---|---:|---|
| React/Vite `dist/` | **Cocok bersyarat** | Output Vite adalah file statis; ArenHost mendokumentasikan cPanel, `public_html`, upload ZIP, LiteSpeed, SSL, dan `.htaccess`. Deep link tetap memerlukan rewrite ke `index.html`. |
| Build Vite di server | **Mungkin, tidak perlu, belum terjamin** | Expert mengiklankan Node.js, Git, SSH/Terminal, 1,25 core, dan RAM 1,5 GB, tetapi versi Node, batas proses, npm, dan durasi build tidak dipublikasikan. Lebih aman build lokal/CI lalu upload `dist/`. |
| PostgreSQL/Data API/RPC Supabase | **Tidak bisa diganti as-is** | Expert mengiklankan MySQL; repo memakai PostgreSQL serta function/RPC PostgreSQL dan RLS melalui Supabase. MySQL bukan pengganti drop-in. |
| Supabase Auth, Storage, Realtime | **Tetap eksternal** | Ketiganya adalah layanan Supabase, bukan fitur cPanel/MySQL. Realtime memakai koneksi WebSocket langsung dari browser ke `wss://<project>.supabase.co`. |
| Supabase Edge Function chatbot | **Tetap eksternal** | Frontend memanggil fungsi `chatbot` di Supabase; fungsi tersebut memvalidasi user/owner lalu memanggil webhook n8n. |
| n8n | **Jangan diasumsikan didukung** | n8n memerlukan aplikasi Node yang terus hidup, URL webhook publik, state/database, dan pengelolaan proses. Dokumentasi ArenHost hanya mencantumkan “NodeJS” sebagai developer tool, tanpa menjamin daemon persisten, process manager, Docker, inbound port, atau versi Node yang disyaratkan n8n. |
| Web Serial / Web Bluetooth | **Bisa jika HTTPS dan browser/perangkat mendukung** | Hosting hanya perlu menyajikan situs lewat HTTPS. Akses printer terjadi dari browser pengguna ke perangkat lokal, bukan dari server ArenHost. API ini tidak tersedia merata di semua browser. |

## Paket Expert yang dipublikasikan saat ini

Sumber utama: [ArenHost Cheap Hosting](https://arenhost.id/cheap-hosting) dan [keranjang resmi Hosting Murah](https://arenhost.id/client/cart.php).

| Item | Klaim Expert |
|---|---|
| Harga 1 bulan | **Rp10.000** (efektif Rp10.000/bulan; checkout menandai tidak mendapat domain gratis) |
| Harga 6 bulan | **Rp60.000** (efektif Rp10.000/bulan) |
| Harga 1 tahun | **Rp99.000** (efektif Rp8.250/bulan; checkout menandai free domain/hemat 18%) |
| Harga 2 tahun | **Rp198.000** (efektif Rp8.250/bulan) |
| Domain | 2 domain |
| Storage | 5 GB; kartu paket menulis **SSD**, tabel perbandingan menulis **NVMe** |
| Bandwidth | Unlimited |
| CPU | 1,25 core (125%) |
| RAM | 1,5 GB |
| Inode | Unlimited |
| Email | Unlimited |
| Database | Unlimited MySQL database |
| SSL | Free SSL |
| Akses/developer tools | SSH & Terminal; NodeJS, Ruby, Python, Git |
| Control panel/server | cPanel; halaman fitur menyebut LiteSpeed web accelerator |
| Installer | Softaculous |
| DDoS | “Up to 1 TBps” |
| Domain gratis bila membeli setahun | `.my.id` atau `.biz.id` |
| Uptime yang dipromosikan | 99% |

Catatan ketidakkonsistenan/klaim pemasaran:

- Halaman yang sama menyebut storage Expert sebagai SSD pada kartu paket, tetapi NVMe pada tabel. Minta konfirmasi media storage yang benar.
- “Unlimited” tidak berarti kapasitas fisik tanpa batas. Halaman/kebijakan tidak memublikasikan batas bandwidth, inode, jumlah file, koneksi, entry process, I/O, IOPS, NPROC, atau penggunaan wajar yang khusus untuk Cheap Hosting Expert.
- “DDoS up to 1 TBps” tidak menjelaskan apakah angka itu kapasitas jaringan upstream atau proteksi per akun, jenis serangan yang dicakup, ambang null-route, maupun SLA.
- Klaim uptime 99% tidak disertai metode pengukuran, maintenance exclusion, atau service credit. Secara matematis, 99% masih mengizinkan sekitar **7 jam 18 menit downtime per rata-rata 730 jam/bulan**.
- [Halaman uptime publik ArenHost](https://arenhost.id/uptime) menunjukkan 16 server berstatus operasional ketika diperiksa, dengan uptime 90 hari sekitar **99,22% (Anoa) sampai 99,96% (Garuda)**. Namun checkout Expert tidak memublikasikan server mana yang akan dipakai, sehingga angka tersebut tidak membuktikan uptime node Expert yang akan diterima. Halaman `client/serverstatus.php` yang lain meminta login.
- Halaman produk menyebut “Free SSL … masa aktif selamanya”, tetapi dokumentasi resminya juga menunjukkan SSL mungkin perlu diterbitkan dari cPanel/Let’s Encrypt dan redirect HTTPS perlu diaktifkan terpisah. Konfirmasi auto-renewal untuk semua domain/subdomain.
- Domain gratis hanya disebut untuk pembelian minimal satu tahun; biaya perpanjangan domain gratis, kepemilikan, transfer-out, pajak/biaya checkout, dan apakah harga Rp99.000 adalah harga renewal tidak dijelaskan pada kartu paket.

## Ketentuan pembayaran, refund, dan backup

Menurut [Kebijakan Layanan ArenHost](https://arenhost.id/kebijakan-layanan):

- [Checkout resmi Expert, product ID 58](https://arenhost.id/client/cart.php?a=add&pid=58) menampilkan siklus 1 bulan, 6 bulan, 1 tahun, dan 2 tahun seperti tabel di atas. Pada pemeriksaan checkout tahunan, setup fee Rp0 dan total awal Rp99.000; belum termasuk kemungkinan pajak/fee gateway atau perubahan yang bergantung akun.
- Pembayaran yang belum diterima **5 hari setelah tanggal perpanjangan** dianggap terlambat dan layanan disuspend; pemulihan memerlukan pembayaran renewal dan **late fee 30%**.
- Setelah terlambat **30 hari**, layanan diterminasi dan dinyatakan tidak dapat dipulihkan.
- ArenHost dapat menyesuaikan harga dengan pemberitahuan minimal 7 hari, dan dapat menambah/mengurangi resource paket tanpa pemberitahuan sebelumnya.
- Jaminan 30 hari berlaku jika layanan bermasalah dan tidak dapat digunakan; bagian refund mempersempitnya menjadi masalah dari pihak ArenHost yang tidak dapat diselesaikan. Refund diutamakan ke saldo; refund keluar dikenakan fee 5% dan tambahan Rp2.500 bila bukan Bank BCA.
- Backup otomatis disebut berjalan tiap 3 hari dan bulanan, maksimal tiga salinan, tetapi bersifat **best effort**.
- Yang paling penting untuk Expert 5 GB: **backup otomatis standar hanya berlaku jika total pemakaian akun maksimal 1 GB**. Di atas 1 GB perlu add-on Unlimited Backup, dan pengguna tetap wajib menyimpan backup terpisah.

Checkout juga menampilkan opsi tambahan yang tidak diperlukan untuk deploy statis ini: pilihan server berkemampuan IPv6 (opsinya tampil tidak lazim: random Rp0, “Ya” +Rp2.000, “Tidak” +Rp1.000), offshore +Rp3.000, dan jasa upload script Rp49.989 sekali bayar. Konfirmasi nominal final sebelum membayar.

Untuk frontend statis, `dist/` dapat dibangun ulang dari source sehingga backup server bukan satu-satunya pemulihan. Namun `.htaccess`, konfigurasi domain/DNS, email, dan file yang diunggah ke cPanel tetap harus dicadangkan sendiri. Data operasional POS saat ini berada di Supabase dan membutuhkan kebijakan backup terpisah dari hosting frontend.

## Pemetaan kebutuhan repo

Pemeriksaan lokal terhadap repo menunjukkan:

- `package.json`: React 18, Vite 5, React Router 6, `@supabase/supabase-js`, Recharts, dan `xlsx`; build produksi adalah `vite build` ke `dist/`.
- `src/App.jsx`: memakai `BrowserRouter` dengan route `/login`, `/menu`, `/stok`, `/pembelian`, `/penjualan`, `/dapur`, dan `/laporan`. Karena itu refresh/akses langsung ke route tersebut harus kembali ke `index.html`, bukan 404.
- `src/lib/supabase.js`: hanya membutuhkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`; Supabase client membuka Data API/Auth/Storage dan Realtime dari browser.
- Repo memakai Supabase RPC untuk checkout atomik, QRIS, refund, dan status dapur; Storage untuk gambar/avatar; Realtime untuk stok/dashboard/dapur; dan Supabase Edge Function untuk proxy chatbot ke n8n.
- `src/lib/printerService.js`: Web Serial (Bluetooth Classic/SPP) dan Web Bluetooth (BLE) memeriksa secure context; fallback cetak browser tetap tersedia.
- Build lokal pada tanggal verifikasi berhasil: **3.294 modul**, **35,44 detik**, `dist/` sekitar **2,2 MB** dan **28 file**. Ukuran ini sangat kecil dibanding storage 5 GB. Chunk terbesar tidak terkompresi sekitar 466 KB, 431 KB, dan 429 KB.

Dokumentasi resmi Vite menyatakan build produksi menghasilkan bundle yang cocok untuk static hosting. `VITE_*` diganti saat build dan ikut terbuka di client bundle; jangan pernah memasukkan service-role key, token n8n, atau rahasia lain. Supabase anon/publishable key memang ditujukan untuk client jika RLS benar. Sumber: [Vite production build](https://vite.dev/guide/build), [Vite env variables](https://vite.dev/guide/env-and-mode), [Supabase JavaScript client](https://supabase.com/docs/reference/javascript/introduction), dan [Supabase Auth/RLS](https://supabase.com/docs/guides/auth).

## Cara deploy yang disarankan

### 1. Build di lokal atau CI

Gunakan Node yang kompatibel dengan Vite 5 (Node 18/20+ menurut [dokumentasi Vite 5](https://v5.vite.dev/guide/)):

```bash
npm ci
npm test
npm run build
```

Sebelum build, isi nilai produksi:

```dotenv
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=ANON_OR_PUBLISHABLE_KEY
```

Variabel ini dibundel pada waktu build; mengganti nilai di cPanel setelah build tidak mengubah bundle. Jangan upload source project, `.env`, `node_modules`, SQL, atau credential n8n ke `public_html`. Upload **isi `dist/` saja**.

### 2. Upload hasil build

[Panduan resmi ArenPedia](https://arenpedia.com/docs/cara-upload-website-localhost-ke-cpanel/) mengarahkan upload ZIP lewat cPanel File Manager, ekstrak di `public_html`, dan memastikan `index.html` berada langsung di `public_html`. FTP juga dapat dipakai bila disediakan.

### 3. Tambahkan rewrite SPA

Tanpa fallback ini, navigasi dari halaman utama dapat terlihat normal, tetapi refresh pada `/dapur` atau `/laporan` akan 404. Konfigurasi yang perlu dikonfirmasi/dipasang di `public_html/.htaccess`:

```apache
RewriteEngine On

# Paksa HTTPS
RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# Sajikan file/folder yang benar-benar ada; route lain kembali ke SPA
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ index.html [L]
```

ArenPedia mendokumentasikan penggunaan `.htaccess`/`RewriteEngine` untuk [redirect HTTP ke HTTPS](https://arenpedia.com/docs/cara-redirect-http-ke-https-otomatis/), tetapi tidak memiliki panduan khusus fallback React Router. Karena itu uji langsung semua deep link setelah deploy.

### 4. Domain dan SSL

- Arahkan nameserver/DNS domain ke akun hosting, tambahkan apex dan `www` sesuai kebutuhan.
- Terbitkan SSL dari cPanel/Let’s Encrypt seperti [panduan resmi ArenPedia](https://arenpedia.com/docs/install-ssl/) dan aktifkan redirect HTTPS.
- Pastikan sertifikat mencakup domain yang benar dan auto-renew berhasil.
- Jika kelak memakai email magic-link/OAuth, tambahkan domain produksi ke URL/redirect allow-list Supabase Auth. Login saat ini memakai email + password, tetapi URL produksi tetap perlu diuji.

### 5. Uji jaringan dan fitur

- Buka langsung dan refresh `/login`, `/menu`, `/dapur`, dan `/laporan`.
- Uji login/logout, CRUD, checkout RPC, QRIS pending/konfirmasi, refund, upload gambar, dan Edge Function chatbot.
- Di DevTools, pastikan Supabase Realtime mendapat koneksi `101 Switching Protocols` ke `wss://<PROJECT_REF>.supabase.co/realtime/v1/websocket`; lihat [protokol resmi Supabase Realtime](https://supabase.com/docs/guides/realtime/protocol).
- Karena arsitekturnya statis, request HTTPS/WebSocket Supabase berasal langsung dari browser. Batas outbound server ArenHost tidak memengaruhinya kecuali aplikasi kemudian dipindah ke server-side proxy.
- CORS dikendalikan endpoint Supabase/Edge Function, bukan file host. Edge Function repo saat ini mengembalikan `Access-Control-Allow-Origin: *`; tetap uji dari domain produksi.
- Uji Web Serial dan Web Bluetooth pada Chrome/Edge serta printer fisik. [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API) dan [Web Bluetooth](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) memerlukan secure context dan dukungannya terbatas; HTTPS adalah syarat perlu, bukan jaminan kompatibilitas printer/browser.

## Mengapa Expert tidak dapat menjadi backend 99Foods saat ini

Database cPanel yang diiklankan adalah MySQL, sedangkan schema 99Foods memakai PostgreSQL-specific SQL, trigger/function, RLS, dan RPC Supabase. Selain database, aplikasi bergantung pada layanan terpisah Auth, Storage, Realtime, dan Edge Functions. Dokumentasi Supabase menjelaskan bahwa `supabase-js` menangani database, perubahan realtime, Edge Functions, login/user management, dan file; semua itu bukan otomatis tersedia hanya karena hosting menyediakan MySQL: [Supabase JS](https://supabase.com/docs/reference/javascript/introduction) dan [arsitektur Auth/Supabase](https://supabase.com/docs/guides/auth/architecture).

Memindahkan backend ke Expert berarti proyek rewrite: membuat API server baru, migrasi PostgreSQL ke MySQL, mengganti RPC/RLS/Auth/Storage/Realtime/Edge Function, mengubah frontend, lalu menguji ulang transaksi dan concurrency. Resource/fitur Expert yang dipublikasikan tidak cukup untuk menyatakan self-host Supabase didukung.

n8n juga sebaiknya tetap pada host eksternal/n8n Cloud. Dokumentasi n8n saat ini menyebut instalasi npm memerlukan Node **20.19–24.x**, menjalankan proses `n8n start`, dan webhook harus dapat dijangkau publik; metode npm bahkan ditandai deprecated mulai n8n 3.0: [n8n install with npm](https://docs.n8n.io/deploy/host-n8n/install-options/install-with-npm/). ArenHost tidak memublikasikan jaminan versi tersebut atau proses persisten untuk Expert.

## Kapasitas dan risiko operasional

- **Storage:** build 2,2 MB hanya sekitar 0,04% dari 5 GB; sangat cukup untuk frontend. Jangan gunakan cPanel sebagai Storage foto karena aplikasi sudah memakai Supabase Storage.
- **CPU/RAM:** untuk melayani file statis, 1,25 core/1,5 GB cukup secara konsep. Build di server belum teruji dan tidak memberi keuntungan dibanding upload `dist/`.
- **Bandwidth/inode:** beban awal frontend kecil, tetapi kata “unlimited” tanpa angka FUP tidak dapat dipakai untuk capacity planning. Traffic API, upload, dan Realtime dibebankan ke Supabase, bukan ArenHost.
- **Ketersediaan:** 99% lebih rendah dari target umum aplikasi POS yang bergantung pada konektivitas, dan tidak ada SLA/service credit yang ditemukan. Frontend down berarti kasir tidak dapat membuka aplikasi walaupun Supabase sehat.
- **Backup:** jika akun tumbuh melewati 1 GB, backup otomatis standar ArenHost tidak berlaku. Source Git/artefak CI dan salinan konfigurasi deployment tetap wajib.
- **Bottleneck nyata:** kuota dan availability Supabase/n8n, kualitas jaringan toko, serta kompatibilitas browser/printer lebih mungkin menjadi batas daripada storage Expert.

## Pertanyaan wajib ke support sebelum membeli

Kirim pertanyaan ini dan simpan jawabannya secara tertulis:

1. Apakah Expert sekarang benar **Rp10.000/bulan atau Rp99.000/tahun**, dan berapa harga **renewal**, pajak, serta biaya perpanjangan domain gratis `.my.id`/`.biz.id`?
2. Apakah 5 GB Expert benar SSD atau NVMe? Apakah “2 domain” berarti dua website/addon domain penuh, dan apakah subdomain dihitung?
3. Apakah LiteSpeed pada Expert mengizinkan `.htaccess`, `mod_rewrite`, dan fallback semua route yang bukan file/folder ke `/index.html` untuk React `BrowserRouter`?
4. Apakah SSL mencakup apex, `www`, addon domain, dan subdomain; apakah penerbitan serta renewal otomatis; dan apakah HTTP→HTTPS dapat dipaksa?
5. Berapa hard limit CloudLinux/cPanel: CPU, RAM, I/O, IOPS, entry process, NPROC, concurrent connection, inode/file, ukuran file, timeout, cron, dan kapan akun ditrottle/suspend?
6. Apa definisi/FUP angka “unlimited bandwidth” dan “unlimited inode/database”? Apakah ada batas traffic bulanan atau koneksi yang tidak ditulis di halaman produk?
7. Apakah tersedia Node 18/20+, npm, Git deployment, dan kemampuan menjalankan `npm ci && npm run build`; berapa batas durasi proses/build? (Walau deployment yang disarankan tidak bergantung pada ini.)
8. Apakah paket mengizinkan proses Node persisten/Passenger, process manager, webhook publik, WebSocket, dan Node 20.19–24.x? Jika tidak, tegaskan bahwa n8n tidak akan ditempatkan di Expert.
9. Apakah ada firewall/proxy yang memodifikasi header static site atau memblokir browser menuju `https://*.supabase.co` dan `wss://*.supabase.co`? Minta contoh pelanggan SPA + Supabase bila ada.
10. Apa server/location untuk produk ini, status page publik, metode pengukuran 99% uptime, maintenance exclusion, SLA/service credit, dan cakupan nyata DDoS “up to 1 TBps”?
11. Konfirmasi bahwa backup otomatis berhenti berlaku jika pemakaian akun di atas 1 GB, harga add-on backup, retensi/restorenya, dan biaya restore.
12. Jika rewrite SPA, SSL, atau akses Supabase ternyata tidak bekerja, apakah kasus tersebut memenuhi refund 30 hari menurut kebijakan?

## Rekomendasi akhir

**Layak dibeli untuk frontend saja, secara bersyarat.** Untuk harga rendah, Expert memiliki kapasitas jauh di atas kebutuhan `dist/` 99Foods dan menyediakan komponen dasar yang tepat: cPanel, LiteSpeed, domain, SSL, SSH, dan upload static files. Arsitektur yang direkomendasikan:

```text
Browser
  -> ArenHost Expert (hanya React/Vite dist + HTTPS + SPA rewrite)
  -> Supabase (Auth + Postgres/Data API/RPC + Storage + Realtime + Edge Function)
       -> n8n eksternal
```

Jangan memilih Expert dengan asumsi ia menggantikan Supabase atau dapat menjalankan n8n. Untuk **uji coba/pilot atau deployment hemat biaya**, paket ini masuk akal setelah support mengonfirmasi rewrite dan SSL. Untuk **POS yang dianggap mission-critical**, target 99% tanpa pemetaan node Expert/SLA, backup standar hanya sampai 1 GB, serta limit resource yang tidak transparan adalah alasan kuat memilih static hosting dengan deployment atomik/rollback dan SLA yang lebih jelas—atau setidaknya menyiapkan fallback host dan prosedur redeploy cepat.

