<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Mengisi data awal toko 99Foods yang realistis ke database produksi/lokal
 * secara idempoten (hanya mengisi tabel yang masih kosong sehingga aman
 * dijalankan berulang kali tanpa menimpa atau menduplikasi data toko asli).
 */
class RealStoreSeeder extends Seeder
{
    public function run(): void
    {
        $tz = config('app.timezone', 'Asia/Jakarta');
        $now = Carbon::now($tz);
        $nowStr = $now->format('Y-m-d H:i:s');

        // 1. Menu Kasir (POS)
        $menuByName = [];
        if (DB::table('menu')->count() === 0) {
            $menuSpecs = [
                ['Dimsum Mentai', 'Dimsum', 25000, 9000, 24],
                ['Dimsum Original', 'Dimsum', 20000, 7000, 18],
                ['Cireng Isi Ayam', 'Camilan', 15000, 5500, 12],
                ['Kentang Keju', 'Camilan', 20000, 8000, 8],
                ['Es Teh Lemon', 'Minuman', 10000, 3000, 30],
                ['Es Kopi Susu', 'Minuman', 18000, 6000, 3],
            ];

            $menuRows = [];
            foreach ($menuSpecs as [$nama, $kategori, $hargaJual, $hpp, $stok]) {
                $id = (string) Str::uuid();
                $row = [
                    'id' => $id,
                    'nama' => $nama,
                    'kategori' => $kategori,
                    'harga_jual' => $hargaJual,
                    'hpp' => $hpp,
                    'stok_menu' => $stok,
                    'aktif' => true,
                    'gambar_url' => null,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ];
                $menuRows[] = $row;
                $menuByName[$nama] = $row;
            }
            DB::table('menu')->insert($menuRows);
        } else {
            foreach (DB::table('menu')->get() as $m) {
                $menuByName[$m->nama] = (array) $m;
            }
        }

        // 2. Bahan Baku
        $bahanIds = [];
        if (DB::table('bahan_baku')->count() === 0) {
            $bahanSpecs = [
                ['Kemasan Mika & Sumpit', 'pcs', 14, 20, 1500],
                ['Kulit Dimsum', 'pack', 8, 5, 14000],
                ['Ayam Giling Segar', 'kg', 4, 2, 42000],
            ];
            $rows = [];
            foreach ($bahanSpecs as [$nama, $satuan, $stok, $min, $harga]) {
                $id = (string) Str::uuid();
                $bahanIds[$nama] = $id;
                $rows[] = [
                    'id' => $id,
                    'nama' => $nama,
                    'satuan' => $satuan,
                    'stok' => $stok,
                    'stok_minimum' => $min,
                    'harga_per_satuan' => $harga,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ];
            }
            DB::table('bahan_baku')->insert($rows);
        }

        // 3. Pembelian Bahan (7 hari terakhir)
        if (DB::table('pembelian_bahan')->count() === 0) {
            DB::table('pembelian_bahan')->insert([
                [
                    'id' => (string) Str::uuid(),
                    'bahan_id' => null,
                    'nama_bahan' => 'Tepung Tapioka',
                    'jumlah' => 2,
                    'satuan' => 'kg',
                    'harga_per_satuan' => 18000,
                    'total' => 36000,
                    'tanggal' => $now->copy()->subDay()->toDateString(),
                    'catatan' => 'Stok mingguan dapur',
                    'created_at' => $now->copy()->subDay()->format('Y-m-d H:i:s'),
                    'updated_at' => $now->copy()->subDay()->format('Y-m-d H:i:s'),
                ],
                [
                    'id' => (string) Str::uuid(),
                    'bahan_id' => $bahanIds['Ayam Giling Segar'] ?? null,
                    'nama_bahan' => 'Ayam Giling Segar',
                    'jumlah' => 3,
                    'satuan' => 'kg',
                    'harga_per_satuan' => 42000,
                    'total' => 126000,
                    'tanggal' => $now->copy()->subDays(2)->toDateString(),
                    'catatan' => 'Bahan utama dimsum & cireng',
                    'created_at' => $now->copy()->subDays(2)->format('Y-m-d H:i:s'),
                    'updated_at' => $now->copy()->subDays(2)->format('Y-m-d H:i:s'),
                ],
            ]);
        }

        // 4. Pengeluaran Operasional
        if (DB::table('pengeluaran_operasional')->count() === 0) {
            DB::table('pengeluaran_operasional')->insert([
                [
                    'id' => (string) Str::uuid(),
                    'keterangan' => 'Gas dapur 3kg',
                    'kategori' => 'Gas',
                    'jumlah' => 30000,
                    'tanggal' => $now->copy()->subDay()->toDateString(),
                    'catatan' => null,
                    'created_at' => $now->copy()->subDay()->format('Y-m-d H:i:s'),
                    'updated_at' => $now->copy()->subDay()->format('Y-m-d H:i:s'),
                ],
                [
                    'id' => (string) Str::uuid(),
                    'keterangan' => 'Kemasan mika & sumpit',
                    'kategori' => 'Kemasan',
                    'jumlah' => 45000,
                    'tanggal' => $now->copy()->subDays(3)->toDateString(),
                    'catatan' => 'Restok 30 set kemasan',
                    'created_at' => $now->copy()->subDays(3)->format('Y-m-d H:i:s'),
                    'updated_at' => $now->copy()->subDays(3)->format('Y-m-d H:i:s'),
                ],
            ]);
        }

        // 5. Transaksi Penjualan (12 transaksi tersebar 6 hari terakhir)
        $menusList = array_values($menuByName);
        if (DB::table('transaksi')->count() === 0 && count($menusList) >= 3) {
            $channels = ['Tunai', 'QRIS', 'Ojek Online'];
            $customers = ['Rina', 'Budi', 'Siti', 'Andi', 'Dewi', 'Fajar'];
            $trxRows = [];
            $detailRows = [];
            $eventRows = [];
            $menuCount = count($menusList);

            for ($i = 0; $i < 12; $i++) {
                $a = $menusList[$i % $menuCount];
                $b = $menusList[($i + 2) % $menuCount];
                $dayOffset = intdiv($i, 2);
                $trxTime = $now->copy()->subDays($dayOffset)->subMinutes(($i + 1) * 18);
                $trxTimeStr = $trxTime->format('Y-m-d H:i:s');
                $tanggal = $trxTime->toDateString();
                $id = (string) Str::uuid();
                $channel = $channels[$i % 3];
                $orderStatus = match ($i) {
                    0 => 'baru',
                    1 => 'diproses',
                    2 => 'siap',
                    default => 'diserahkan',
                };

                $aHarga = (float) $a['harga_jual'];
                $aHpp = (float) $a['hpp'];
                $bHarga = (float) $b['harga_jual'];
                $bHpp = (float) $b['hpp'];

                $totalOmset = $aHarga * 2 + $bHarga;
                $totalModal = $aHpp * 2 + $bHpp;

                $trxRows[] = [
                    'id' => $id,
                    'request_id' => (string) Str::uuid(),
                    'kode' => sprintf('99F-%s-%03d', $trxTime->format('ymd'), $i + 1),
                    'tanggal' => $tanggal,
                    'channel' => $channel,
                    'nama_customer' => $i % 2 === 0 ? $customers[($i / 2) % count($customers)] : null,
                    'catatan' => null,
                    'total_omset' => $totalOmset,
                    'total_modal' => $totalModal,
                    'total_untung' => $totalOmset - $totalModal,
                    'payment_status' => 'lunas',
                    'order_status' => $orderStatus,
                    'payment_confirmed_at' => $trxTimeStr,
                    'payment_reference' => $channel === 'QRIS' ? sprintf('QRIS-%04d', 1001 + $i) : null,
                    'canceled_at' => null,
                    'cancel_reason' => null,
                    'refunded_at' => null,
                    'refund_reason' => null,
                    'stock_restore_requested' => false,
                    'created_at' => $trxTimeStr,
                    'updated_at' => $trxTimeStr,
                ];

                $detailRows[] = [
                    'id' => (string) Str::uuid(),
                    'transaksi_id' => $id,
                    'menu_id' => $a['id'],
                    'nama_menu' => $a['nama'],
                    'jumlah_porsi' => 2,
                    'harga_jual' => $aHarga,
                    'hpp' => $aHpp,
                    'subtotal_omset' => $aHarga * 2,
                    'subtotal_modal' => $aHpp * 2,
                    'created_at' => $trxTimeStr,
                    'updated_at' => $trxTimeStr,
                ];

                $detailRows[] = [
                    'id' => (string) Str::uuid(),
                    'transaksi_id' => $id,
                    'menu_id' => $b['id'],
                    'nama_menu' => $b['nama'],
                    'jumlah_porsi' => 1,
                    'harga_jual' => $bHarga,
                    'hpp' => $bHpp,
                    'subtotal_omset' => $bHarga,
                    'subtotal_modal' => $bHpp,
                    'created_at' => $trxTimeStr,
                    'updated_at' => $trxTimeStr,
                ];

                $eventRows[] = [
                    'id' => (string) Str::uuid(),
                    'transaksi_id' => $id,
                    'event_type' => 'pembayaran',
                    'from_status' => null,
                    'to_status' => 'lunas',
                    'reason' => null,
                    'actor_id' => null,
                    'created_at' => $trxTimeStr,
                    'updated_at' => $trxTimeStr,
                ];
            }

            DB::table('transaksi')->insert($trxRows);
            DB::table('transaksi_detail')->insert($detailRows);
            DB::table('transaksi_events')->insert($eventRows);
        }

        // 6. Menu Khusus Pre-Order (PO)
        if (DB::table('preorder_menus')->count() === 0) {
            DB::table('preorder_menus')->insert([
                [
                    'id' => (string) Str::uuid(),
                    'source_menu_id' => null,
                    'nama' => 'Paket Dimsum PO Box (12 pcs)',
                    'kategori' => 'Paket PO',
                    'harga_jual' => 45000,
                    'hpp' => 18000,
                    'deskripsi' => 'Khusus PO: 12 pcs dimsum mix + saus mentai & chili oil',
                    'gambar_url' => null,
                    'aktif' => true,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ],
                [
                    'id' => (string) Str::uuid(),
                    'source_menu_id' => $menuByName['Dimsum Mentai']['id'] ?? null,
                    'nama' => 'Dimsum Mentai',
                    'kategori' => 'Dimsum',
                    'harga_jual' => 25000,
                    'hpp' => 9000,
                    'deskripsi' => 'Isi 4 pcs dengan saus mentai torch hangat',
                    'gambar_url' => null,
                    'aktif' => true,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ],
                [
                    'id' => (string) Str::uuid(),
                    'source_menu_id' => $menuByName['Cireng Isi Ayam']['id'] ?? null,
                    'nama' => 'Cireng Isi Ayam',
                    'kategori' => 'Camilan',
                    'harga_jual' => 15000,
                    'hpp' => 5500,
                    'deskripsi' => 'Isi 5 pcs cireng suwir ayam pedas gurih',
                    'gambar_url' => null,
                    'aktif' => true,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ],
                [
                    'id' => (string) Str::uuid(),
                    'source_menu_id' => $menuByName['Es Kopi Susu']['id'] ?? null,
                    'nama' => 'Es Kopi Susu',
                    'kategori' => 'Minuman',
                    'harga_jual' => 18000,
                    'hpp' => 6000,
                    'deskripsi' => 'Kopi susu gula aren dingin siap santap',
                    'gambar_url' => null,
                    'aktif' => true,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ],
                [
                    'id' => (string) Str::uuid(),
                    'source_menu_id' => $menuByName['Es Teh Lemon']['id'] ?? null,
                    'nama' => 'Es Teh Lemon',
                    'kategori' => 'Minuman',
                    'harga_jual' => 10000,
                    'hpp' => 3000,
                    'deskripsi' => 'Teh segar dengan perasan lemon asli',
                    'gambar_url' => null,
                    'aktif' => true,
                    'created_at' => $nowStr,
                    'updated_at' => $nowStr,
                ],
            ]);
        }

        // 7. Batch Pre-Order Aktif
        if (DB::table('preorder_batches')->count() === 0) {
            $readyMulai = $now->copy()->addDays(2)->setTime(10, 0, 0);
            $readySelesai = $readyMulai->copy()->addHours(5);
            $tutupOrder = $readyMulai->copy()->subHours(12);

            DB::table('preorder_batches')->insert([
                'id' => (string) Str::uuid(),
                'judul' => 'PO Kloter Spesial Akhir Pekan',
                'ready_mulai' => $readyMulai->format('Y-m-d H:i:s'),
                'ready_selesai' => $readySelesai->format('Y-m-d H:i:s'),
                'tutup_order_at' => $tutupOrder->format('Y-m-d H:i:s'),
                'catatan' => 'Pickup di Dapur 99Foods atau koordinasi pengantaran via WhatsApp.',
                'aktif' => true,
                'created_at' => $nowStr,
                'updated_at' => $nowStr,
            ]);
        }

        // 8. History & Rekap PO (retensi otomatis 1 bulan, hanya omset)
        if (DB::table('preorder_batch_histories')->count() === 0) {
            $po2Day = $now->copy()->subDays(4);
            $po2Completed = $po2Day->copy()->setTime(23, 59, 0);
            $po1Day = $now->copy()->subDays(12);
            $po1Completed = $po1Day->copy()->setTime(23, 59, 0);

            DB::table('preorder_batch_histories')->insert([
                [
                    'id' => (string) Str::uuid(),
                    'batch_id' => (string) Str::uuid(),
                    'judul' => 'PO 2 — Kloter Akhir Pekan',
                    'ready_mulai' => $po2Day->copy()->setTime(10, 0, 0)->format('Y-m-d H:i:s'),
                    'ready_selesai' => $po2Day->copy()->setTime(16, 0, 0)->format('Y-m-d H:i:s'),
                    'completed_at' => $po2Completed->format('Y-m-d H:i:s'),
                    'expires_at' => $po2Completed->copy()->addMonth()->format('Y-m-d H:i:s'),
                    'total_orders' => 14,
                    'total_porsi' => 35,
                    'total_omset' => 675000,
                    'menu_breakdown' => json_encode([
                        ['nama_menu' => 'Dimsum Mentai', 'kategori' => 'Dimsum', 'total_porsi' => 14, 'total_omset' => 350000],
                        ['nama_menu' => 'Es Kopi Susu', 'kategori' => 'Minuman', 'total_porsi' => 10, 'total_omset' => 180000],
                        ['nama_menu' => 'Cireng Isi Ayam', 'kategori' => 'Camilan', 'total_porsi' => 7, 'total_omset' => 105000],
                        ['nama_menu' => 'Es Teh Lemon', 'kategori' => 'Minuman', 'total_porsi' => 4, 'total_omset' => 40000],
                    ], JSON_UNESCAPED_UNICODE),
                    'created_at' => $po2Completed->format('Y-m-d H:i:s'),
                    'updated_at' => $po2Completed->format('Y-m-d H:i:s'),
                ],
                [
                    'id' => (string) Str::uuid(),
                    'batch_id' => (string) Str::uuid(),
                    'judul' => 'PO 1 — Kloter Awal Bulan',
                    'ready_mulai' => $po1Day->copy()->setTime(10, 0, 0)->format('Y-m-d H:i:s'),
                    'ready_selesai' => $po1Day->copy()->setTime(15, 0, 0)->format('Y-m-d H:i:s'),
                    'completed_at' => $po1Completed->format('Y-m-d H:i:s'),
                    'expires_at' => $po1Completed->copy()->addMonth()->format('Y-m-d H:i:s'),
                    'total_orders' => 10,
                    'total_porsi' => 29,
                    'total_omset' => 495000,
                    'menu_breakdown' => json_encode([
                        ['nama_menu' => 'Cireng Isi Ayam', 'kategori' => 'Camilan', 'total_porsi' => 11, 'total_omset' => 165000],
                        ['nama_menu' => 'Dimsum Original', 'kategori' => 'Dimsum', 'total_porsi' => 9, 'total_omset' => 180000],
                        ['nama_menu' => 'Dimsum Mentai', 'kategori' => 'Dimsum', 'total_porsi' => 4, 'total_omset' => 100000],
                        ['nama_menu' => 'Es Teh Lemon', 'kategori' => 'Minuman', 'total_porsi' => 5, 'total_omset' => 50000],
                    ], JSON_UNESCAPED_UNICODE),
                    'created_at' => $po1Completed->format('Y-m-d H:i:s'),
                    'updated_at' => $po1Completed->format('Y-m-d H:i:s'),
                ],
            ]);
        }
    }
}
