<?php

namespace App\Services;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PreorderService
{
    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['preorder' => $message]);
    }

    private function deleteProofFile(?string $url): void
    {
        if (!$url) return;
        $path = parse_url($url, PHP_URL_PATH);
        if (!is_string($path) || !str_starts_with($path, '/storage/uploads/preorder-proofs/') || str_contains($path, '..')) {
            return;
        }
        Storage::disk('public')->delete(substr($path, strlen('/storage/')));
    }

    private function sanitizeGoogleMapsUrl(?string $raw): ?string
    {
        $url = trim((string) ($raw ?? ''));
        if ($url === '') return null;
        $parts = parse_url($url);
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));
        $allowedHosts = [
            'maps.google.com',
            'www.google.com',
            'google.com',
            'maps.app.goo.gl',
            'goo.gl',
            'www.google.co.id',
            'google.co.id',
        ];
        if (!in_array($scheme, ['https', 'http'], true) || !in_array($host, $allowedHosts, true)) {
            $this->fail('Link lokasi harus berupa tautan resmi Google Maps (google.com/maps atau maps.app.goo.gl)');
        }
        return $url;
    }

    private function extractCoordsFromMapsUrl(?string $url): ?array
    {
        if (!$url) return null;
        if (preg_match('/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/', $url, $m)
            || preg_match('/[?&](?:q|query|destination|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/', $url, $m)) {
            $lat = (float) $m[1];
            $lng = (float) $m[2];
            if ($lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180) {
                return ['lat' => round($lat, 7), 'lng' => round($lng, 7)];
            }
        }
        return null;
    }

    public function batchAutoPurgeAt(?object $batch): ?Carbon
    {
        if (!$batch) return null;
        $tz = config('app.timezone', 'Asia/Jakarta');
        $candidates = [];
        if (!empty($batch->ready_selesai)) {
            $candidates[] = Carbon::parse($batch->ready_selesai, $tz)->setTimezone($tz);
        }
        if (!empty($batch->tutup_order_at)) {
            $candidates[] = Carbon::parse($batch->tutup_order_at, $tz)->setTimezone($tz);
        }
        if ($candidates === []) return null;
        $latest = $candidates[0];
        foreach ($candidates as $dt) {
            if ($dt->greaterThan($latest)) $latest = $dt;
        }
        return $latest->copy()->setTime(23, 59, 0);
    }

    public function isBatchExpired(?object $batch, ?Carbon $now = null): bool
    {
        $purgeAt = $this->batchAutoPurgeAt($batch);
        if (!$purgeAt) return false;
        $current = ($now ?? Carbon::now(config('app.timezone', 'Asia/Jakarta')))
            ->copy()
            ->setTimezone(config('app.timezone', 'Asia/Jakarta'));
        return $current->greaterThanOrEqualTo($purgeAt);
    }

    public function isBatchOpen(?object $batch): bool
    {
        if (!$batch || !$batch->aktif) return false;
        if ($this->isBatchExpired($batch)) return false;
        if ($batch->tutup_order_at && Carbon::parse($batch->tutup_order_at, config('app.timezone', 'Asia/Jakarta'))->isPast()) return false;
        return true;
    }

    /**
     * Simpan snapshot rekap per kloter PO (hanya omset & rincian menu terlaris,
     * tanpa modal/keuntungan) yang otomatis terhapus setelah 1 bulan.
     */
    private function buildHistorySnapshot(object $batch, Carbon $completedAt): array
    {
        $orders = DB::table('preorder_orders')->where('batch_id', $batch->id)->get();
        $validOrderIds = [];
        $totalOmset = 0.0;

        foreach ($orders as $order) {
            if ($order->order_status === 'dibatalkan') continue;
            $isCounted = $order->payment_status === 'lunas' || $order->metode_pembayaran === 'COD';
            if (!$isCounted) continue;
            $validOrderIds[] = $order->id;
            $totalOmset += (float) $order->total_omset;
        }

        $breakdown = [];
        $totalPorsi = 0;

        if ($validOrderIds !== []) {
            $poCategories = DB::table('preorder_menus')->pluck('kategori', 'id')->all();
            $posCategories = DB::table('menu')->pluck('kategori', 'id')->all();
            $items = DB::table('preorder_order_items')
                ->whereIn('order_id', $validOrderIds)
                ->get(['menu_id', 'nama_menu', 'jumlah_porsi', 'subtotal_omset']);

            $grouped = [];
            foreach ($items as $item) {
                $kategori = ($item->menu_id && isset($poCategories[$item->menu_id]))
                    ? $poCategories[$item->menu_id]
                    : (($item->menu_id && isset($posCategories[$item->menu_id])) ? $posCategories[$item->menu_id] : 'Lainnya');
                $key = mb_strtolower($item->nama_menu).'|'.mb_strtolower($kategori);
                if (!isset($grouped[$key])) {
                    $grouped[$key] = [
                        'nama_menu' => $item->nama_menu,
                        'kategori' => $kategori,
                        'total_porsi' => 0,
                        'total_omset' => 0.0,
                    ];
                }
                $qty = (int) $item->jumlah_porsi;
                $grouped[$key]['total_porsi'] += $qty;
                $grouped[$key]['total_omset'] += (float) $item->subtotal_omset;
                $totalPorsi += $qty;
            }

            $breakdown = array_values($grouped);
            usort($breakdown, function ($a, $b) {
                if ($b['total_porsi'] !== $a['total_porsi']) {
                    return $b['total_porsi'] <=> $a['total_porsi'];
                }
                return $b['total_omset'] <=> $a['total_omset'];
            });
        }

        $expiresAt = $completedAt->copy()->addMonth();

        return [
            'id' => (string) Str::uuid(),
            'batch_id' => $batch->id,
            'judul' => $batch->judul,
            'ready_mulai' => $batch->ready_mulai,
            'ready_selesai' => $batch->ready_selesai,
            'completed_at' => $completedAt->format('Y-m-d H:i:s'),
            'expires_at' => $expiresAt->format('Y-m-d H:i:s'),
            'total_orders' => count($validOrderIds),
            'total_porsi' => $totalPorsi,
            'total_omset' => round($totalOmset, 2),
            'menu_breakdown' => json_encode($breakdown, JSON_UNESCAPED_UNICODE),
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    /**
     * Arsipkan satu kloter PO sekarang (simpan ringkasan omset & menu ke history 1 bulan,
     * hapus antrean pesanan + bukti transfer QRIS, nonaktifkan kloter).
     */
    public function archiveBatchNow(string $batchId): object
    {
        $batch = DB::table('preorder_batches')->where('id', $batchId)->first();
        if (!$batch) $this->fail('Batch Pre-Order tidak ditemukan');

        $tz = config('app.timezone', 'Asia/Jakarta');
        $completedAt = Carbon::now($tz);
        $proofUrls = [];
        $historyId = null;

        DB::transaction(function () use ($batch, $completedAt, &$proofUrls, &$historyId) {
            $orders = DB::table('preorder_orders')
                ->where('batch_id', $batch->id)
                ->get(['id', 'bukti_bayar_url']);

            $existingHistory = DB::table('preorder_batch_histories')->where('batch_id', $batch->id)->first();
            $snapshot = $this->buildHistorySnapshot($batch, $completedAt);

            if ($existingHistory) {
                $historyId = $existingHistory->id;
                DB::table('preorder_batch_histories')->where('id', $existingHistory->id)->update([
                    'judul' => $snapshot['judul'],
                    'ready_mulai' => $snapshot['ready_mulai'],
                    'ready_selesai' => $snapshot['ready_selesai'],
                    'completed_at' => $snapshot['completed_at'],
                    'expires_at' => $snapshot['expires_at'],
                    'total_orders' => $snapshot['total_orders'],
                    'total_porsi' => $snapshot['total_porsi'],
                    'total_omset' => $snapshot['total_omset'],
                    'menu_breakdown' => $snapshot['menu_breakdown'],
                    'updated_at' => now(),
                ]);
            } else {
                $historyId = $snapshot['id'];
                DB::table('preorder_batch_histories')->insert($snapshot);
            }

            if ($orders->isNotEmpty()) {
                foreach ($orders as $order) {
                    if ($order->bukti_bayar_url) $proofUrls[] = $order->bukti_bayar_url;
                }
                DB::table('preorder_orders')->where('batch_id', $batch->id)->delete();
            }

            if ($batch->aktif) {
                DB::table('preorder_batches')
                    ->where('id', $batch->id)
                    ->update(['aktif' => false, 'updated_at' => now()]);
            }
        }, 3);

        foreach ($proofUrls as $url) {
            $this->deleteProofFile($url);
        }

        return DB::table('preorder_batch_histories')->where('id', $historyId)->first();
    }

    /**
     * Hapus otomatis pesanan Pre-Order & file bukti QRIS untuk kloter yang sudah melewati
     * jam 23:59 WIB pada tanggal akhir kloter (ready_selesai), sambil menyimpan ringkasan
     * omset & menu terlaris ke `preorder_batch_histories` (berlaku 1 bulan lalu terhapus otomatis).
     * Transaksi yang sudah dilunasi di tabel `transaksi` tetap tersimpan permanen untuk laporan.
     */
    public function purgeExpiredBatches(bool $force = false): array
    {
        if (!$force && !app()->runningUnitTests() && !Cache::add('preorder:auto-purge-lock', 1, 60)) {
            return ['batches' => 0, 'orders' => 0, 'proofs' => 0, 'histories_purged' => 0];
        }

        $tz = config('app.timezone', 'Asia/Jakarta');
        $now = Carbon::now($tz);
        $batches = DB::table('preorder_batches')->get();
        $purgedBatches = 0;
        $purgedOrders = 0;
        $proofUrls = [];

        foreach ($batches as $batch) {
            if (!$this->isBatchExpired($batch, $now)) continue;

            $orders = DB::table('preorder_orders')
                ->where('batch_id', $batch->id)
                ->get(['id', 'bukti_bayar_url']);

            $hasHistory = DB::table('preorder_batch_histories')->where('batch_id', $batch->id)->exists();
            if ($orders->isEmpty() && !$batch->aktif && $hasHistory) continue;

            $completedAt = $this->batchAutoPurgeAt($batch) ?? $now;
            $shouldRecordHistory = !$hasHistory && $completedAt->copy()->addMonth()->greaterThan($now);

            DB::transaction(function () use ($batch, $orders, $completedAt, $shouldRecordHistory, &$purgedOrders, &$proofUrls) {
                if ($shouldRecordHistory) {
                    $snapshot = $this->buildHistorySnapshot($batch, $completedAt);
                    if ($snapshot['total_orders'] > 0 || $orders->isNotEmpty()) {
                        DB::table('preorder_batch_histories')->insert($snapshot);
                    }
                }

                if ($orders->isNotEmpty()) {
                    foreach ($orders as $order) {
                        if ($order->bukti_bayar_url) {
                            $proofUrls[] = $order->bukti_bayar_url;
                        }
                    }
                    $purgedOrders += DB::table('preorder_orders')
                        ->where('batch_id', $batch->id)
                        ->delete();
                }
                if ($batch->aktif) {
                    DB::table('preorder_batches')
                        ->where('id', $batch->id)
                        ->update(['aktif' => false, 'updated_at' => now()]);
                }
            }, 3);

            $purgedBatches++;
        }

        $purgedProofs = 0;
        foreach ($proofUrls as $url) {
            $this->deleteProofFile($url);
            $purgedProofs++;
        }

        // Hapus otomatis arsip history PO yang sudah melewati masa simpan 1 bulan
        $historiesPurged = DB::table('preorder_batch_histories')
            ->where('expires_at', '<=', $now->format('Y-m-d H:i:s'))
            ->delete();

        return [
            'batches' => $purgedBatches,
            'orders' => $purgedOrders,
            'proofs' => $purgedProofs,
            'histories_purged' => $historiesPurged,
        ];
    }

    public function getOrderWithRelations(string $orderId): ?array
    {
        $order = DB::table('preorder_orders')->where('id', $orderId)->first();
        if (!$order) return null;
        $batch = DB::table('preorder_batches')->where('id', $order->batch_id)->first();
        $items = DB::table('preorder_order_items')->where('order_id', $orderId)->orderBy('nama_menu')->get();
        return ['order' => $order, 'batch' => $batch, 'items' => $items];
    }

    public function createPublicOrder(array $data): array
    {
        try {
            return DB::transaction(function () use ($data) {
                $requestId = (string) ($data['request_id'] ?? '');
                if (!Str::isUuid($requestId)) $this->fail('ID permintaan tidak valid');

                $existing = DB::table('preorder_orders')->where('request_id', $requestId)->first();
                if ($existing) return $this->getOrderWithRelations($existing->id);

                $batchQuery = DB::table('preorder_batches')->where('aktif', true);
                if (!empty($data['batch_id'])) {
                    $batchQuery->where('id', $data['batch_id']);
                }
                $batch = $batchQuery->orderByDesc('created_at')->lockForUpdate()->first();
                if (!$this->isBatchOpen($batch)) {
                    $this->fail('Sesi Pre-Order sedang ditutup atau sudah melewati batas pemesanan');
                }

                $nama = trim((string) ($data['nama_customer'] ?? ''));
                if ($nama === '' || mb_strlen($nama) > 100) {
                    $this->fail('Nama pemesan wajib diisi (maksimal 100 karakter)');
                }

                $waRaw = preg_replace('/[^\d+]/', '', (string) ($data['no_whatsapp'] ?? ''));
                $waDigits = ltrim($waRaw, '+');
                if (strlen($waDigits) < 8 || strlen($waDigits) > 16) {
                    $this->fail('Nomor WhatsApp tidak valid (minimal 8 digit)');
                }

                $pengambilan = (string) ($data['metode_pengambilan'] ?? 'delivery');
                if (!in_array($pengambilan, ['delivery', 'pickup'], true)) {
                    $this->fail('Metode pengambilan tidak valid');
                }

                $pembayaran = (string) ($data['metode_pembayaran'] ?? '');
                if (!in_array($pembayaran, ['COD', 'QRIS'], true)) {
                    $this->fail('Metode pembayaran harus COD atau QRIS');
                }

                $catatan = isset($data['catatan']) ? trim((string) $data['catatan']) : null;
                $catatan = $catatan === '' ? null : $catatan;
                if ($catatan !== null && mb_strlen($catatan) > 500) {
                    $this->fail('Catatan maksimal 500 karakter');
                }

                $lat = array_key_exists('lokasi_lat', $data) && $data['lokasi_lat'] !== null && $data['lokasi_lat'] !== ''
                    ? round((float) $data['lokasi_lat'], 7)
                    : null;
                $lng = array_key_exists('lokasi_lng', $data) && $data['lokasi_lng'] !== null && $data['lokasi_lng'] !== ''
                    ? round((float) $data['lokasi_lng'], 7)
                    : null;
                if (($lat !== null && ($lat < -90 || $lat > 90)) || ($lng !== null && ($lng < -180 || $lng > 180))) {
                    $this->fail('Koordinat lokasi tidak valid');
                }
                if (($lat === null) !== ($lng === null)) {
                    $lat = null;
                    $lng = null;
                }

                $mapsUrl = $this->sanitizeGoogleMapsUrl($data['lokasi_maps_url'] ?? null);
                if ($lat === null && $mapsUrl !== null) {
                    $parsedCoords = $this->extractCoordsFromMapsUrl($mapsUrl);
                    if ($parsedCoords) {
                        $lat = $parsedCoords['lat'];
                        $lng = $parsedCoords['lng'];
                    }
                }
                if ($mapsUrl === null && $lat !== null && $lng !== null) {
                    $mapsUrl = "https://www.google.com/maps/dir/?api=1&destination={$lat},{$lng}";
                }

                $patokan = isset($data['lokasi_patokan']) ? trim((string) $data['lokasi_patokan']) : null;
                $patokan = $patokan === '' ? null : $patokan;
                if ($patokan !== null && mb_strlen($patokan) > 255) {
                    $this->fail('Patokan lokasi maksimal 255 karakter');
                }

                $itemsInput = $data['items'] ?? [];
                if (!is_array($itemsInput) || count($itemsInput) < 1 || count($itemsInput) > 50) {
                    $this->fail('Pilih minimal 1 menu');
                }

                $qtyMap = [];
                foreach ($itemsInput as $row) {
                    $menuId = $row['menu_id'] ?? null;
                    $qty = $row['qty'] ?? null;
                    if (!Str::isUuid((string) $menuId) || filter_var($qty, FILTER_VALIDATE_INT) === false || (int) $qty < 1 || (int) $qty > 99 || isset($qtyMap[$menuId])) {
                        $this->fail('Jumlah porsi tidak valid atau menu ganda');
                    }
                    $qtyMap[$menuId] = (int) $qty;
                }

                ksort($qtyMap);
                $items = [];
                $gross = 0;
                $cost = 0;
                foreach ($qtyMap as $menuId => $qty) {
                    $menu = DB::table('preorder_menus')->where('id', $menuId)->where('aktif', true)->first();
                    if (!$menu) $this->fail('Salah satu menu Pre-Order tidak tersedia');
                    $subOmset = (float) $menu->harga_jual * $qty;
                    $subModal = (float) $menu->hpp * $qty;
                    $items[] = [
                        'id' => (string) Str::uuid(),
                        'menu_id' => $menu->id,
                        'nama_menu' => $menu->nama,
                        'jumlah_porsi' => $qty,
                        'harga_jual' => $menu->harga_jual,
                        'hpp' => $menu->hpp,
                        'subtotal_omset' => $subOmset,
                        'subtotal_modal' => $subModal,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                    $gross += $subOmset;
                    $cost += $subModal;
                }

                $seq = DB::table('preorder_orders')->where('batch_id', $batch->id)->count() + 1;
                $shortCode = 'PO-'.str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
                while (DB::table('preorder_orders')->where('batch_id', $batch->id)->where('kode_singkat', $shortCode)->exists()) {
                    $seq++;
                    $shortCode = 'PO-'.str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
                }

                $id = (string) Str::uuid();
                $dateStr = Carbon::now('Asia/Jakarta')->format('Ymd');
                $trackingToken = Str::random(32);

                DB::table('preorder_orders')->insert([
                    'id' => $id,
                    'request_id' => $requestId,
                    'batch_id' => $batch->id,
                    'kode' => 'PO-'.$dateStr.'-'.strtoupper(substr(str_replace('-', '', $id), 0, 6)),
                    'kode_singkat' => $shortCode,
                    'tracking_token' => $trackingToken,
                    'nama_customer' => $nama,
                    'no_whatsapp' => $waRaw,
                    'metode_pengambilan' => $pengambilan,
                    'lokasi_lat' => $pengambilan === 'delivery' ? $lat : null,
                    'lokasi_lng' => $pengambilan === 'delivery' ? $lng : null,
                    'lokasi_maps_url' => $pengambilan === 'delivery' ? $mapsUrl : null,
                    'lokasi_patokan' => $pengambilan === 'delivery' ? $patokan : null,
                    'metode_pembayaran' => $pembayaran,
                    'catatan' => $catatan,
                    'total_omset' => $gross,
                    'total_modal' => $cost,
                    'total_untung' => $gross - $cost,
                    'payment_status' => 'belum_bayar',
                    'order_status' => $pembayaran === 'COD' ? 'terkonfirmasi' : 'menunggu_pembayaran',
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                foreach ($items as &$item) $item['order_id'] = $id;
                DB::table('preorder_order_items')->insert($items);

                return $this->getOrderWithRelations($id);
            }, 3);
        } catch (UniqueConstraintViolationException $e) {
            $existing = DB::table('preorder_orders')->where('request_id', $data['request_id'] ?? null)->first();
            if ($existing) return $this->getOrderWithRelations($existing->id);
            throw $e;
        }
    }

    public function attachPaymentProof(string $trackingToken, string $url): array
    {
        return DB::transaction(function () use ($trackingToken, $url) {
            $order = DB::table('preorder_orders')->where('tracking_token', $trackingToken)->lockForUpdate()->first();
            if (!$order) $this->fail('Pesanan Pre-Order tidak ditemukan');
            if ($order->metode_pembayaran !== 'QRIS') $this->fail('Upload bukti hanya untuk pembayaran QRIS');
            if ($order->payment_status === 'lunas') $this->fail('Pesanan ini sudah dikonfirmasi lunas');
            if ($order->order_status === 'dibatalkan') $this->fail('Pesanan sudah dibatalkan');

            $oldProof = $order->bukti_bayar_url;
            DB::table('preorder_orders')->where('id', $order->id)->update([
                'bukti_bayar_url' => $url,
                'bukti_uploaded_at' => now(),
                'payment_status' => 'menunggu_verifikasi',
                'updated_at' => now(),
            ]);

            if ($oldProof && $oldProof !== $url) {
                $this->deleteProofFile($oldProof);
            }

            return $this->getOrderWithRelations($order->id);
        }, 3);
    }

    public function removePaymentProof(string $trackingToken): array
    {
        return DB::transaction(function () use ($trackingToken) {
            $order = DB::table('preorder_orders')->where('tracking_token', $trackingToken)->lockForUpdate()->first();
            if (!$order) $this->fail('Pesanan Pre-Order tidak ditemukan');
            if ($order->metode_pembayaran !== 'QRIS') $this->fail('Hapus bukti hanya untuk pembayaran QRIS');
            if ($order->payment_status === 'lunas') $this->fail('Pesanan yang sudah lunas tidak dapat menghapus bukti bayar');
            if ($order->order_status === 'dibatalkan') $this->fail('Pesanan sudah dibatalkan');

            $oldProof = $order->bukti_bayar_url;
            DB::table('preorder_orders')->where('id', $order->id)->update([
                'bukti_bayar_url' => null,
                'bukti_uploaded_at' => null,
                'payment_status' => 'belum_bayar',
                'updated_at' => now(),
            ]);

            if ($oldProof) {
                $this->deleteProofFile($oldProof);
            }

            return $this->getOrderWithRelations($order->id);
        }, 3);
    }

    public function confirmPayment(string $orderId, ?string $reference, string $actorId): array
    {
        return DB::transaction(function () use ($orderId, $reference, $actorId) {
            $order = DB::table('preorder_orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) $this->fail('Pesanan Pre-Order tidak ditemukan');
            if ($order->order_status === 'dibatalkan') $this->fail('Pesanan yang sudah dibatalkan tidak dapat dilunasi');
            if ($order->payment_status === 'lunas') return $this->getOrderWithRelations($order->id);

            $ref = trim((string) ($reference ?? '')) ?: null;
            if ($ref !== null && mb_strlen($ref) > 255) $this->fail('Referensi pembayaran maksimal 255 karakter');

            $batch = DB::table('preorder_batches')->where('id', $order->batch_id)->first();
            $items = DB::table('preorder_order_items')->where('order_id', $order->id)->get();

            $transaksiId = $order->transaksi_id;
            if (!$transaksiId) {
                $transaksiId = (string) Str::uuid();
                $today = Carbon::now('Asia/Jakarta')->format('Y-m-d');
                $channel = $order->metode_pembayaran === 'QRIS' ? 'QRIS' : 'Tunai';
                $pickupLabel = $order->metode_pengambilan === 'pickup' ? 'Pickup Sendiri' : 'Delivery/COD';
                $batchTitle = $batch?->judul ?? 'Pre-Order';
                $notePrefix = "[PO {$order->kode_singkat} · {$batchTitle} · {$pickupLabel}]";
                $fullNote = $order->catatan ? "{$notePrefix} {$order->catatan}" : $notePrefix;

                DB::table('transaksi')->insert([
                    'id' => $transaksiId,
                    'request_id' => (string) Str::uuid(),
                    'kode' => 'TRX-PO-'.str_replace('-', '', $today).'-'.strtoupper(substr(str_replace('-', '', $transaksiId), 0, 6)),
                    'tanggal' => $today,
                    'channel' => $channel,
                    'nama_customer' => $order->nama_customer,
                    'catatan' => $fullNote,
                    'total_omset' => $order->total_omset,
                    'total_modal' => $order->total_modal,
                    'total_untung' => $order->total_untung,
                    'payment_status' => 'lunas',
                    'order_status' => 'diserahkan',
                    'payment_confirmed_at' => now(),
                    'payment_reference' => $ref ?: "PO-{$order->kode_singkat}",
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);

                $detailRows = [];
                foreach ($items as $item) {
                    $detailRows[] = [
                        'id' => (string) Str::uuid(),
                        'transaksi_id' => $transaksiId,
                        'menu_id' => $item->menu_id,
                        'nama_menu' => $item->nama_menu,
                        'jumlah_porsi' => $item->jumlah_porsi,
                        'harga_jual' => $item->harga_jual,
                        'hpp' => $item->hpp,
                        'subtotal_omset' => $item->subtotal_omset,
                        'subtotal_modal' => $item->subtotal_modal,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                }
                if ($detailRows !== []) {
                    DB::table('transaksi_detail')->insert($detailRows);
                }

                DB::table('transaksi_events')->insert([
                    'id' => (string) Str::uuid(),
                    'transaksi_id' => $transaksiId,
                    'event_type' => 'pembayaran',
                    'from_status' => null,
                    'to_status' => 'lunas',
                    'reason' => "Pelunasan Pre-Order {$order->kode_singkat} ({$order->metode_pembayaran})",
                    'actor_id' => $actorId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $nextOrderStatus = $order->metode_pembayaran === 'COD'
                ? 'selesai'
                : ($order->order_status === 'menunggu_pembayaran' ? 'terkonfirmasi' : $order->order_status);

            DB::table('preorder_orders')->where('id', $order->id)->update([
                'payment_status' => 'lunas',
                'order_status' => $nextOrderStatus,
                'payment_confirmed_at' => now(),
                'payment_reference' => $ref ?: "PO-{$order->kode_singkat}",
                'transaksi_id' => $transaksiId,
                'updated_at' => now(),
            ]);

            return $this->getOrderWithRelations($order->id);
        }, 3);
    }

    public function advanceStatus(string $orderId, string $nextStatus): array
    {
        return DB::transaction(function () use ($orderId, $nextStatus) {
            $order = DB::table('preorder_orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) $this->fail('Pesanan Pre-Order tidak ditemukan');
            if ($order->order_status === 'dibatalkan') $this->fail('Pesanan sudah dibatalkan');

            $allowedNext = [
                'terkonfirmasi' => 'diproses',
                'diproses' => 'siap',
                'siap' => 'selesai',
            ][$order->order_status] ?? null;

            if (!$allowedNext || $allowedNext !== $nextStatus) {
                $this->fail('Perubahan status pesanan Pre-Order tidak valid');
            }
            if ($nextStatus === 'selesai' && $order->payment_status !== 'lunas') {
                $this->fail('Konfirmasi pembayaran lunas terlebih dahulu sebelum menandai pesanan selesai');
            }

            DB::table('preorder_orders')->where('id', $order->id)->update([
                'order_status' => $nextStatus,
                'updated_at' => now(),
            ]);

            return $this->getOrderWithRelations($order->id);
        }, 3);
    }

    public function cancelOrder(string $orderId, string $reason): array
    {
        return DB::transaction(function () use ($orderId, $reason) {
            $order = DB::table('preorder_orders')->where('id', $orderId)->lockForUpdate()->first();
            if (!$order) $this->fail('Pesanan Pre-Order tidak ditemukan');
            if ($order->order_status === 'dibatalkan') $this->fail('Pesanan sudah dibatalkan');
            if ($order->payment_status === 'lunas') {
                $this->fail('Pesanan yang sudah lunas dan masuk laporan tidak bisa dibatalkan langsung; lakukan refund dari Transaksi Penjualan');
            }

            $cleanReason = trim($reason);
            if (mb_strlen($cleanReason) < 3) $this->fail('Alasan pembatalan minimal 3 karakter');

            DB::table('preorder_orders')->where('id', $order->id)->update([
                'payment_status' => 'dibatalkan',
                'order_status' => 'dibatalkan',
                'cancel_reason' => $cleanReason,
                'canceled_at' => now(),
                'updated_at' => now(),
            ]);

            return $this->getOrderWithRelations($order->id);
        }, 3);
    }

    public function batchCookingRecap(string $batchId): array
    {
        $orders = DB::table('preorder_orders')->where('batch_id', $batchId)->get();
        $validOrderIds = [];
        $deliveryCount = 0;
        $pickupCount = 0;
        $codCount = 0;
        $qrisPaidCount = 0;
        $pendingQrisCount = 0;
        $estimatedOmset = 0.0;

        foreach ($orders as $order) {
            if ($order->order_status === 'dibatalkan') continue;
            $isCountedForCooking = $order->metode_pembayaran === 'COD' || $order->payment_status === 'lunas';
            if (!$isCountedForCooking) {
                $pendingQrisCount++;
                continue;
            }
            $validOrderIds[] = $order->id;
            if ($order->metode_pengambilan === 'pickup') $pickupCount++;
            else $deliveryCount++;
            if ($order->metode_pembayaran === 'COD') $codCount++;
            else $qrisPaidCount++;
            $estimatedOmset += (float) $order->total_omset;
        }

        $menus = [];
        $totalPortions = 0;
        if ($validOrderIds !== []) {
            $rows = DB::table('preorder_order_items')
                ->whereIn('order_id', $validOrderIds)
                ->select('menu_id', 'nama_menu', DB::raw('SUM(jumlah_porsi) as total_porsi'), DB::raw('SUM(subtotal_omset) as total_omset'))
                ->groupBy('menu_id', 'nama_menu')
                ->orderByDesc('total_porsi')
                ->orderBy('nama_menu')
                ->get();

            foreach ($rows as $row) {
                $porsi = (int) $row->total_porsi;
                $totalPortions += $porsi;
                $menus[] = [
                    'menu_id' => $row->menu_id,
                    'nama_menu' => $row->nama_menu,
                    'total_porsi' => $porsi,
                    'total_omset' => (float) $row->total_omset,
                ];
            }
        }

        return [
            'batch_id' => $batchId,
            'valid_orders' => count($validOrderIds),
            'total_portions' => $totalPortions,
            'delivery_count' => $deliveryCount,
            'pickup_count' => $pickupCount,
            'cod_count' => $codCount,
            'qris_paid_count' => $qrisPaidCount,
            'pending_qris_count' => $pendingQrisCount,
            'estimated_omset' => $estimatedOmset,
            'menus' => $menus,
        ];
    }
}
