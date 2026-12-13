<?php

namespace App\Http\Controllers;

use App\Services\ImageUploadService;
use App\Services\PreorderService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class PreorderController extends Controller
{
    private function iso(?string $value): ?string
    {
        if (!$value) return null;
        return Carbon::parse($value, config('app.timezone'))->toIso8601String();
    }

    private function serializeBatch(?object $batch, ?PreorderService $service = null): ?array
    {
        if (!$batch) return null;
        $svc = $service ?? app(PreorderService::class);
        return [
            'id' => $batch->id,
            'judul' => $batch->judul,
            'ready_mulai' => $this->iso($batch->ready_mulai),
            'ready_selesai' => $this->iso($batch->ready_selesai),
            'tutup_order_at' => $this->iso($batch->tutup_order_at),
            'auto_purge_at' => $svc->batchAutoPurgeAt($batch)?->toIso8601String(),
            'catatan' => $batch->catatan,
            'aktif' => (bool) $batch->aktif,
            'is_open' => $svc->isBatchOpen($batch),
            'created_at' => $this->iso($batch->created_at),
        ];
    }

    private function serializePublicOrder(array $bundle): array
    {
        $o = $bundle['order'];
        return [
            'id' => $o->id,
            'batch_id' => $o->batch_id,
            'batch' => $this->serializeBatch($bundle['batch']),
            'kode' => $o->kode,
            'kode_singkat' => $o->kode_singkat,
            'tracking_token' => $o->tracking_token,
            'nama_customer' => $o->nama_customer,
            'no_whatsapp' => $o->no_whatsapp,
            'metode_pengambilan' => $o->metode_pengambilan,
            'lokasi_lat' => $o->lokasi_lat !== null ? (float) $o->lokasi_lat : null,
            'lokasi_lng' => $o->lokasi_lng !== null ? (float) $o->lokasi_lng : null,
            'lokasi_maps_url' => $o->lokasi_maps_url ?? null,
            'lokasi_patokan' => $o->lokasi_patokan ?? null,
            'metode_pembayaran' => $o->metode_pembayaran,
            'catatan' => $o->catatan,
            'total_omset' => (float) $o->total_omset,
            'payment_status' => $o->payment_status,
            'order_status' => $o->order_status,
            'bukti_bayar_url' => $o->bukti_bayar_url,
            'bukti_uploaded_at' => $this->iso($o->bukti_uploaded_at),
            'payment_confirmed_at' => $this->iso($o->payment_confirmed_at),
            'cancel_reason' => $o->cancel_reason,
            'created_at' => $this->iso($o->created_at),
            'items' => collect($bundle['items'])->map(fn ($item) => [
                'id' => $item->id,
                'menu_id' => $item->menu_id,
                'nama_menu' => $item->nama_menu,
                'jumlah_porsi' => (int) $item->jumlah_porsi,
                'harga_jual' => (float) $item->harga_jual,
                'subtotal_omset' => (float) $item->subtotal_omset,
            ])->values()->all(),
        ];
    }

    private function serializeAdminOrder(object $o, array $itemsMap, array $batchesMap): array
    {
        $items = $itemsMap[$o->id] ?? [];
        $batch = $batchesMap[$o->batch_id] ?? null;
        return [
            'id' => $o->id,
            'batch_id' => $o->batch_id,
            'batch_judul' => $batch?->judul,
            'kode' => $o->kode,
            'kode_singkat' => $o->kode_singkat,
            'tracking_token' => $o->tracking_token,
            'nama_customer' => $o->nama_customer,
            'no_whatsapp' => $o->no_whatsapp,
            'metode_pengambilan' => $o->metode_pengambilan,
            'lokasi_lat' => $o->lokasi_lat !== null ? (float) $o->lokasi_lat : null,
            'lokasi_lng' => $o->lokasi_lng !== null ? (float) $o->lokasi_lng : null,
            'lokasi_maps_url' => $o->lokasi_maps_url ?? null,
            'lokasi_patokan' => $o->lokasi_patokan ?? null,
            'metode_pembayaran' => $o->metode_pembayaran,
            'catatan' => $o->catatan,
            'total_omset' => (float) $o->total_omset,
            'total_modal' => (float) $o->total_modal,
            'total_untung' => (float) $o->total_untung,
            'payment_status' => $o->payment_status,
            'order_status' => $o->order_status,
            'bukti_bayar_url' => $o->bukti_bayar_url,
            'bukti_uploaded_at' => $this->iso($o->bukti_uploaded_at),
            'payment_reference' => $o->payment_reference,
            'payment_confirmed_at' => $this->iso($o->payment_confirmed_at),
            'cancel_reason' => $o->cancel_reason,
            'transaksi_id' => $o->transaksi_id,
            'created_at' => $this->iso($o->created_at),
            'items' => collect($items)->map(fn ($item) => [
                'id' => $item->id,
                'menu_id' => $item->menu_id,
                'nama_menu' => $item->nama_menu,
                'jumlah_porsi' => (int) $item->jumlah_porsi,
                'harga_jual' => (float) $item->harga_jual,
                'subtotal_omset' => (float) $item->subtotal_omset,
            ])->values()->all(),
        ];
    }

    private function isValidUploadImageUrl(string $url): bool
    {
        if (str_contains($url, '..')) return false;
        return (bool) preg_match('~^(?:https://99foods\.my\.id)?/storage/uploads/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)$~', $url);
    }

    private function deletePoMenuImage(?string $url): void
    {
        if (!$url) return;
        $path = parse_url($url, PHP_URL_PATH);
        if (!is_string($path) || !str_starts_with($path, '/storage/uploads/preorder-menus/') || str_contains($path, '..')) {
            return;
        }
        Storage::disk('public')->delete(substr($path, strlen('/storage/')));
    }

    private function serializePoMenu(object $m, bool $includeHpp = false): array
    {
        $row = [
            'id' => $m->id,
            'source_menu_id' => $m->source_menu_id ?? null,
            'nama' => $m->nama,
            'kategori' => $m->kategori,
            'harga_jual' => (float) $m->harga_jual,
            'deskripsi' => $m->deskripsi ?? null,
            'gambar_url' => $m->gambar_url ?? null,
            'aktif' => (bool) $m->aktif,
        ];
        if ($includeHpp) {
            $row['hpp'] = (float) ($m->hpp ?? 0);
            $row['created_at'] = $this->iso($m->created_at ?? null);
        }
        return $row;
    }

    // ==================== PUBLIC ENDPOINTS ====================

    public function active(PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $batch = DB::table('preorder_batches')
            ->where('aktif', true)
            ->orderByDesc('created_at')
            ->first();

        $menus = DB::table('preorder_menus')
            ->where('aktif', true)
            ->orderBy('kategori')
            ->orderBy('nama')
            ->get(['id', 'source_menu_id', 'nama', 'kategori', 'harga_jual', 'deskripsi', 'gambar_url', 'aktif'])
            ->map(fn ($m) => $this->serializePoMenu($m, false))
            ->values()
            ->all();

        return response()->json([
            'batch' => $this->serializeBatch($batch, $service),
            'has_any_batch' => DB::table('preorder_batches')->exists(),
            'is_open' => $service->isBatchOpen($batch),
            'menus' => $menus,
            'csrf_token' => csrf_token(),
        ]);
    }

    public function storePublicOrder(Request $request, PreorderService $service)
    {
        $validated = $request->validate([
            'request_id' => 'required|uuid',
            'batch_id' => 'nullable|uuid',
            'nama_customer' => 'required|string|max:100',
            'no_whatsapp' => 'required|string|max:30',
            'metode_pengambilan' => 'required|in:delivery,pickup',
            'lokasi_lat' => 'nullable|numeric|between:-90,90',
            'lokasi_lng' => 'nullable|numeric|between:-180,180',
            'lokasi_maps_url' => 'nullable|string|max:1000',
            'lokasi_patokan' => 'nullable|string|max:255',
            'metode_pembayaran' => 'required|in:COD,QRIS',
            'catatan' => 'nullable|string|max:500',
            'items' => 'required|array|min:1|max:50',
            'items.*.menu_id' => 'required|uuid',
            'items.*.qty' => 'required|integer|min:1|max:99',
        ]);

        $bundle = $service->createPublicOrder($validated);

        return response()->json([
            'data' => $this->serializePublicOrder($bundle),
        ], 201);
    }

    public function showPublicOrder(string $trackingToken, PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $order = DB::table('preorder_orders')->where('tracking_token', trim($trackingToken))->first();
        if (!$order) {
            return response()->json(['message' => 'Pesanan Pre-Order tidak ditemukan.'], 404);
        }

        $bundle = $service->getOrderWithRelations($order->id);
        return response()->json(['data' => $this->serializePublicOrder($bundle)]);
    }

    public function uploadProof(string $trackingToken, Request $request, PreorderService $service, ImageUploadService $uploads)
    {
        $service->purgeExpiredBatches();

        $request->validate([
            'file' => 'required|file|max:2048',
        ]);

        $order = DB::table('preorder_orders')->where('tracking_token', trim($trackingToken))->first();
        if (!$order) {
            return response()->json(['message' => 'Pesanan Pre-Order tidak ditemukan.'], 404);
        }

        $stored = $uploads->storePublicImage($request->file('file'), 'uploads/preorder-proofs');
        $path = $stored['path'];
        $url = $stored['url'];

        try {
            $bundle = $service->attachPaymentProof(trim($trackingToken), $url);
        } catch (\Throwable $e) {
            Storage::disk('public')->delete($path);
            throw $e;
        }

        return response()->json(['data' => $this->serializePublicOrder($bundle)]);
    }

    public function deleteProof(string $trackingToken, PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $order = DB::table('preorder_orders')->where('tracking_token', trim($trackingToken))->first();
        if (!$order) {
            return response()->json(['message' => 'Pesanan Pre-Order tidak ditemukan.'], 404);
        }

        $bundle = $service->removePaymentProof(trim($trackingToken));

        return response()->json(['data' => $this->serializePublicOrder($bundle)]);
    }

    // ==================== ADMIN / OWNER ENDPOINTS ====================

    public function listBatches(PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $batches = DB::table('preorder_batches')->orderByDesc('aktif')->orderByDesc('ready_mulai')->get();
        $counts = DB::table('preorder_orders')
            ->select('batch_id', DB::raw('COUNT(*) as total_orders'))
            ->where('order_status', '!=', 'dibatalkan')
            ->groupBy('batch_id')
            ->pluck('total_orders', 'batch_id');

        $data = $batches->map(function ($batch) use ($service, $counts) {
            $row = $this->serializeBatch($batch, $service);
            $row['total_orders'] = (int) ($counts[$batch->id] ?? 0);
            return $row;
        })->values()->all();

        return response()->json(['data' => $data]);
    }

    public function createBatch(Request $request, PreorderService $service)
    {
        $data = $request->validate([
            'judul' => 'required|string|max:120',
            'ready_mulai' => 'required|date',
            'ready_selesai' => 'required|date|after:ready_mulai',
            'tutup_order_at' => 'nullable|date',
            'catatan' => 'nullable|string|max:500',
            'aktif' => 'sometimes|boolean',
        ]);

        $aktif = array_key_exists('aktif', $data) ? (bool) $data['aktif'] : true;
        $id = (string) Str::uuid();

        DB::transaction(function () use ($id, $data, $aktif) {
            if ($aktif) {
                DB::table('preorder_batches')->where('aktif', true)->update(['aktif' => false, 'updated_at' => now()]);
            }
            DB::table('preorder_batches')->insert([
                'id' => $id,
                'judul' => trim($data['judul']),
                'ready_mulai' => Carbon::parse($data['ready_mulai'], config('app.timezone'))->format('Y-m-d H:i:s'),
                'ready_selesai' => Carbon::parse($data['ready_selesai'], config('app.timezone'))->format('Y-m-d H:i:s'),
                'tutup_order_at' => !empty($data['tutup_order_at'])
                    ? Carbon::parse($data['tutup_order_at'], config('app.timezone'))->format('Y-m-d H:i:s')
                    : null,
                'catatan' => isset($data['catatan']) && trim($data['catatan']) !== '' ? trim($data['catatan']) : null,
                'aktif' => $aktif,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        $batch = DB::table('preorder_batches')->where('id', $id)->first();
        return response()->json(['data' => $this->serializeBatch($batch, $service)], 201);
    }

    public function updateBatch(string $id, Request $request, PreorderService $service)
    {
        $existing = DB::table('preorder_batches')->where('id', $id)->first();
        if (!$existing) return response()->json(['message' => 'Batch Pre-Order tidak ditemukan.'], 404);

        $data = $request->validate([
            'judul' => 'sometimes|required|string|max:120',
            'ready_mulai' => 'sometimes|required|date',
            'ready_selesai' => 'sometimes|required|date',
            'tutup_order_at' => 'nullable|date',
            'catatan' => 'nullable|string|max:500',
            'aktif' => 'sometimes|boolean',
        ]);

        $readyMulai = array_key_exists('ready_mulai', $data)
            ? Carbon::parse($data['ready_mulai'], config('app.timezone'))
            : Carbon::parse($existing->ready_mulai, config('app.timezone'));
        $readySelesai = array_key_exists('ready_selesai', $data)
            ? Carbon::parse($data['ready_selesai'], config('app.timezone'))
            : Carbon::parse($existing->ready_selesai, config('app.timezone'));

        if ($readySelesai->lessThanOrEqualTo($readyMulai)) {
            return response()->json(['message' => 'Waktu ready selesai harus setelah waktu ready mulai.'], 422);
        }

        DB::transaction(function () use ($id, $data, $readyMulai, $readySelesai) {
            if (!empty($data['aktif'])) {
                DB::table('preorder_batches')->where('id', '!=', $id)->where('aktif', true)->update(['aktif' => false, 'updated_at' => now()]);
            }
            $updates = [
                'ready_mulai' => $readyMulai->format('Y-m-d H:i:s'),
                'ready_selesai' => $readySelesai->format('Y-m-d H:i:s'),
                'updated_at' => now(),
            ];
            if (array_key_exists('judul', $data)) $updates['judul'] = trim($data['judul']);
            if (array_key_exists('tutup_order_at', $data)) {
                $updates['tutup_order_at'] = !empty($data['tutup_order_at'])
                    ? Carbon::parse($data['tutup_order_at'], config('app.timezone'))->format('Y-m-d H:i:s')
                    : null;
            }
            if (array_key_exists('catatan', $data)) {
                $updates['catatan'] = isset($data['catatan']) && trim((string) $data['catatan']) !== '' ? trim((string) $data['catatan']) : null;
            }
            if (array_key_exists('aktif', $data)) $updates['aktif'] = (bool) $data['aktif'];

            DB::table('preorder_batches')->where('id', $id)->update($updates);
        });

        $batch = DB::table('preorder_batches')->where('id', $id)->first();
        return response()->json(['data' => $this->serializeBatch($batch, $service)]);
    }

    public function deleteBatch(string $id)
    {
        $existing = DB::table('preorder_batches')->where('id', $id)->first();
        if (!$existing) return response()->json(['message' => 'Batch Pre-Order tidak ditemukan.'], 404);

        $hasOrders = DB::table('preorder_orders')->where('batch_id', $id)->exists();
        if ($hasOrders) {
            return response()->json([
                'message' => 'Batch yang sudah memiliki pesanan tidak bisa dihapus. Nonaktifkan saja agar riwayat tetap tersimpan.',
            ], 422);
        }

        DB::table('preorder_batches')->where('id', $id)->delete();
        return response()->json(['ok' => true]);
    }

    public function listOrders(Request $request, PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $batchId = $request->query('batch_id');
        $query = DB::table('preorder_orders')->orderByDesc('created_at');
        if ($batchId && $batchId !== 'semua') {
            $query->where('batch_id', $batchId);
        }

        $orders = $query->limit(200)->get();
        $orderIds = $orders->pluck('id')->all();
        $itemsMap = [];
        if ($orderIds !== []) {
            foreach (DB::table('preorder_order_items')->whereIn('order_id', $orderIds)->get() as $item) {
                $itemsMap[$item->order_id][] = $item;
            }
        }
        $batchesMap = DB::table('preorder_batches')->get()->keyBy('id')->all();

        $serialized = $orders->map(fn ($o) => $this->serializeAdminOrder($o, $itemsMap, $batchesMap))->values()->all();

        $recap = ($batchId && $batchId !== 'semua') ? $service->batchCookingRecap($batchId) : null;

        return response()->json([
            'data' => $serialized,
            'recap' => $recap,
        ]);
    }

    public function confirmPayment(string $id, Request $request, PreorderService $service)
    {
        $data = $request->validate(['reference' => 'nullable|string|max:255']);
        $bundle = $service->confirmPayment($id, $data['reference'] ?? null, (string) $request->user()->id);
        $batchesMap = $bundle['batch'] ? [$bundle['batch']->id => $bundle['batch']] : [];
        return response()->json([
            'data' => $this->serializeAdminOrder($bundle['order'], [$bundle['order']->id => $bundle['items']], $batchesMap),
        ]);
    }

    public function updateStatus(string $id, Request $request, PreorderService $service)
    {
        $data = $request->validate(['next_status' => 'required|in:diproses,siap,selesai']);
        $bundle = $service->advanceStatus($id, $data['next_status']);
        $batchesMap = $bundle['batch'] ? [$bundle['batch']->id => $bundle['batch']] : [];
        return response()->json([
            'data' => $this->serializeAdminOrder($bundle['order'], [$bundle['order']->id => $bundle['items']], $batchesMap),
        ]);
    }

    public function cancelOrder(string $id, Request $request, PreorderService $service)
    {
        $data = $request->validate(['reason' => 'required|string|min:3|max:500']);
        $bundle = $service->cancelOrder($id, $data['reason']);
        $batchesMap = $bundle['batch'] ? [$bundle['batch']->id => $bundle['batch']] : [];
        return response()->json([
            'data' => $this->serializeAdminOrder($bundle['order'], [$bundle['order']->id => $bundle['items']], $batchesMap),
        ]);
    }

    private function serializeHistory(object $h): array
    {
        $breakdown = is_string($h->menu_breakdown)
            ? json_decode($h->menu_breakdown, true)
            : $h->menu_breakdown;
        if (!is_array($breakdown)) $breakdown = [];

        return [
            'id' => $h->id,
            'batch_id' => $h->batch_id,
            'judul' => $h->judul,
            'ready_mulai' => $this->iso($h->ready_mulai),
            'ready_selesai' => $this->iso($h->ready_selesai),
            'completed_at' => $this->iso($h->completed_at),
            'expires_at' => $this->iso($h->expires_at),
            'total_orders' => (int) $h->total_orders,
            'total_porsi' => (int) $h->total_porsi,
            'total_omset' => (float) $h->total_omset,
            'menu_breakdown' => array_values(array_map(fn ($row) => [
                'nama_menu' => (string) ($row['nama_menu'] ?? ''),
                'kategori' => (string) ($row['kategori'] ?? 'Lainnya'),
                'total_porsi' => (int) ($row['total_porsi'] ?? 0),
                'total_omset' => (float) ($row['total_omset'] ?? 0),
            ], $breakdown)),
        ];
    }

    public function listHistories(PreorderService $service)
    {
        $service->purgeExpiredBatches();

        $rows = DB::table('preorder_batch_histories')
            ->orderByDesc('completed_at')
            ->get()
            ->map(fn ($h) => $this->serializeHistory($h))
            ->values()
            ->all();

        return response()->json(['data' => $rows]);
    }

    public function archiveBatch(string $id, PreorderService $service)
    {
        $history = $service->archiveBatchNow($id);
        return response()->json(['data' => $this->serializeHistory($history)]);
    }

    public function deleteHistory(string $id)
    {
        $existing = DB::table('preorder_batch_histories')->where('id', $id)->first();
        if (!$existing) return response()->json(['message' => 'History PO tidak ditemukan.'], 404);
        DB::table('preorder_batch_histories')->where('id', $id)->delete();
        return response()->json(['ok' => true]);
    }

    // ==================== ADMIN MENU KHUSUS PO ====================

    public function listMenus()
    {
        $poMenus = DB::table('preorder_menus')
            ->orderByDesc('aktif')
            ->orderBy('kategori')
            ->orderBy('nama')
            ->get()
            ->map(fn ($m) => $this->serializePoMenu($m, true))
            ->values()
            ->all();

        $posMenus = DB::table('menu')
            ->where('aktif', true)
            ->orderBy('kategori')
            ->orderBy('nama')
            ->get(['id', 'nama', 'kategori', 'harga_jual', 'hpp', 'gambar_url'])
            ->map(fn ($m) => [
                'id' => $m->id,
                'nama' => $m->nama,
                'kategori' => $m->kategori,
                'harga_jual' => (float) $m->harga_jual,
                'hpp' => (float) $m->hpp,
                'gambar_url' => $m->gambar_url,
            ])
            ->values()
            ->all();

        return response()->json([
            'data' => $poMenus,
            'pos_menus' => $posMenus,
        ]);
    }

    public function uploadMenuImage(Request $request, ImageUploadService $uploads)
    {
        $request->validate(['file' => 'required|file|max:2048']);
        $stored = $uploads->storePublicImage($request->file('file'), 'uploads/preorder-menus');
        return response()->json($stored);
    }

    public function createMenu(Request $request)
    {
        $data = $request->validate([
            'nama' => 'required|string|max:160',
            'kategori' => 'required|string|max:80',
            'harga_jual' => 'required|numeric|min:0',
            'hpp' => 'nullable|numeric|min:0',
            'deskripsi' => 'nullable|string|max:300',
            'gambar_url' => 'nullable|string|max:2048',
            'aktif' => 'sometimes|boolean',
        ]);

        if (!empty($data['gambar_url']) && !$this->isValidUploadImageUrl($data['gambar_url'])) {
            abort(422, 'URL gambar tidak valid');
        }

        $id = (string) Str::uuid();
        DB::table('preorder_menus')->insert([
            'id' => $id,
            'source_menu_id' => null,
            'nama' => trim($data['nama']),
            'kategori' => trim($data['kategori']),
            'harga_jual' => (float) $data['harga_jual'],
            'hpp' => (float) ($data['hpp'] ?? 0),
            'deskripsi' => isset($data['deskripsi']) && trim($data['deskripsi']) !== '' ? trim($data['deskripsi']) : null,
            'gambar_url' => $data['gambar_url'] ?? null,
            'aktif' => array_key_exists('aktif', $data) ? (bool) $data['aktif'] : true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $created = DB::table('preorder_menus')->where('id', $id)->first();
        return response()->json(['data' => $this->serializePoMenu($created, true)], 201);
    }

    public function updateMenu(string $id, Request $request)
    {
        $existing = DB::table('preorder_menus')->where('id', $id)->first();
        if (!$existing) return response()->json(['message' => 'Menu Pre-Order tidak ditemukan.'], 404);

        $data = $request->validate([
            'nama' => 'sometimes|required|string|max:160',
            'kategori' => 'sometimes|required|string|max:80',
            'harga_jual' => 'sometimes|required|numeric|min:0',
            'hpp' => 'nullable|numeric|min:0',
            'deskripsi' => 'nullable|string|max:300',
            'gambar_url' => 'nullable|string|max:2048',
            'aktif' => 'sometimes|boolean',
        ]);

        if (array_key_exists('gambar_url', $data) && !empty($data['gambar_url']) && !$this->isValidUploadImageUrl($data['gambar_url'])) {
            abort(422, 'URL gambar tidak valid');
        }

        $updates = ['updated_at' => now()];
        if (array_key_exists('nama', $data)) $updates['nama'] = trim($data['nama']);
        if (array_key_exists('kategori', $data)) $updates['kategori'] = trim($data['kategori']);
        if (array_key_exists('harga_jual', $data)) $updates['harga_jual'] = (float) $data['harga_jual'];
        if (array_key_exists('hpp', $data)) $updates['hpp'] = (float) ($data['hpp'] ?? 0);
        if (array_key_exists('deskripsi', $data)) {
            $updates['deskripsi'] = isset($data['deskripsi']) && trim((string) $data['deskripsi']) !== '' ? trim((string) $data['deskripsi']) : null;
        }
        if (array_key_exists('gambar_url', $data)) $updates['gambar_url'] = $data['gambar_url'] ?: null;
        if (array_key_exists('aktif', $data)) $updates['aktif'] = (bool) $data['aktif'];

        DB::table('preorder_menus')->where('id', $id)->update($updates);
        if (array_key_exists('gambar_url', $updates) && $existing->gambar_url && $existing->gambar_url !== $updates['gambar_url']) {
            $this->deletePoMenuImage($existing->gambar_url);
        }

        $updated = DB::table('preorder_menus')->where('id', $id)->first();
        return response()->json(['data' => $this->serializePoMenu($updated, true)]);
    }

    public function deleteMenu(string $id)
    {
        $existing = DB::table('preorder_menus')->where('id', $id)->first();
        if (!$existing) return response()->json(['message' => 'Menu Pre-Order tidak ditemukan.'], 404);

        DB::table('preorder_menus')->where('id', $id)->delete();
        $this->deletePoMenuImage($existing->gambar_url);

        return response()->json(['ok' => true]);
    }

    public function importFromPosMenu(Request $request)
    {
        $data = $request->validate([
            'menu_ids' => 'required|array|min:1|max:100',
            'menu_ids.*' => 'required|uuid',
        ]);

        $imported = [];
        DB::transaction(function () use ($data, &$imported) {
            $existingSources = DB::table('preorder_menus')
                ->whereNotNull('source_menu_id')
                ->pluck('source_menu_id')
                ->all();
            $existingMap = array_flip($existingSources);

            $posMenus = DB::table('menu')->whereIn('id', $data['menu_ids'])->get();
            foreach ($posMenus as $menu) {
                if (isset($existingMap[$menu->id])) continue;
                $id = (string) Str::uuid();
                DB::table('preorder_menus')->insert([
                    'id' => $id,
                    'source_menu_id' => $menu->id,
                    'nama' => $menu->nama,
                    'kategori' => $menu->kategori,
                    'harga_jual' => (float) $menu->harga_jual,
                    'hpp' => (float) $menu->hpp,
                    'deskripsi' => null,
                    'gambar_url' => $menu->gambar_url,
                    'aktif' => true,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
                $imported[] = $this->serializePoMenu(DB::table('preorder_menus')->where('id', $id)->first(), true);
            }
        });

        return response()->json(['data' => $imported, 'imported_count' => count($imported)], 201);
    }
}
