<?php

namespace App\Services;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PosWorkflow
{
    private function fail(string $message): never { throw ValidationException::withMessages(['pos' => $message]); }

    private function event(string $id, string $type, ?string $from, string $to, ?string $reason, string $actor): void
    {
        DB::table('transaksi_events')->insert(['id' => (string) Str::uuid(), 'transaksi_id' => $id, 'event_type' => $type,
            'from_status' => $from, 'to_status' => $to, 'reason' => $reason, 'actor_id' => $actor,
            'created_at' => now(), 'updated_at' => now()]);
    }

    private function result(string $id): array
    {
        return ['transaksi' => DB::table('transaksi')->where('id', $id)->first(),
            'detail' => DB::table('transaksi_detail')->where('transaksi_id', $id)->get()];
    }

    public function run(string $name, array $args, string $actor): array
    {
        try {
            return DB::transaction(function () use ($name, $args, $actor) {
            if (in_array($name, ['simpan_transaksi', 'buat_pesanan_qris'], true)) return $this->create($name, $args, $actor);
            $id = $args['p_transaksi_id'] ?? null;
            $trx = DB::table('transaksi')->where('id', $id)->lockForUpdate()->first();
            if (!$trx) $this->fail('Transaksi tidak ditemukan');
            $updates = ['updated_at' => now()];
            $eventType = 'pembayaran'; $old = $trx->payment_status; $next = null; $reason = null;
            if ($name === 'konfirmasi_pembayaran_qris') {
                if ($trx->channel !== 'QRIS' || $old !== 'menunggu') $this->fail('Pesanan tidak menunggu pembayaran QRIS');
                foreach (DB::table('transaksi_detail')->where('transaksi_id', $id)->orderBy('menu_id')->get() as $item) {
                    $menu = DB::table('menu')->where('id', $item->menu_id)->lockForUpdate()->first();
                    if (!$menu || !$menu->aktif || ($menu->stok_menu !== null && $menu->stok_menu < $item->jumlah_porsi)) $this->fail("Stok {$item->nama_menu} tidak cukup");
                    if ($menu->stok_menu !== null) DB::table('menu')->where('id', $menu->id)->decrement('stok_menu', $item->jumlah_porsi);
                }
                $reference = trim((string) ($args['p_reference'] ?? '')) ?: null;
                if ($reference !== null && mb_strlen($reference) > 255) $this->fail('Referensi pembayaran maksimal 255 karakter');
                $updates += ['payment_status' => 'lunas', 'order_status' => 'baru', 'payment_confirmed_at' => now(),
                    'payment_reference' => $reference]; $next = 'lunas';
            } elseif ($name === 'batalkan_pesanan_qris') {
                if ($trx->channel !== 'QRIS' || $old !== 'menunggu') $this->fail('Hanya QRIS menunggu yang dapat dibatalkan');
                $reason = trim((string) ($args['p_reason'] ?? '')); if (!$reason) $this->fail('Alasan wajib diisi');
                if (mb_strlen($reason) > 5000) $this->fail('Alasan terlalu panjang');
                $updates += ['payment_status' => 'dibatalkan', 'order_status' => 'dibatalkan', 'canceled_at' => now(), 'cancel_reason' => $reason]; $next = 'dibatalkan';
            } elseif ($name === 'refund_transaksi') {
                if ($old !== 'lunas') $this->fail('Hanya transaksi lunas yang dapat direfund');
                $reason = trim((string) ($args['p_reason'] ?? '')); if (!$reason) $this->fail('Alasan wajib diisi');
                if (mb_strlen($reason) > 5000) $this->fail('Alasan terlalu panjang');
                $restore = (bool) ($args['p_restore_stock'] ?? false);
                if ($restore) foreach (DB::table('transaksi_detail')->where('transaksi_id', $id)->orderBy('menu_id')->get() as $item) {
                    if ($item->menu_id) DB::table('menu')->where('id', $item->menu_id)->whereNotNull('stok_menu')->increment('stok_menu', $item->jumlah_porsi);
                }
                $updates += ['payment_status' => 'refund', 'refunded_at' => now(), 'refund_reason' => $reason,
                    'stock_restore_requested' => $restore]; $next = 'refund';
            } elseif ($name === 'ubah_status_pesanan') {
                $eventType = 'pesanan'; $old = $trx->order_status;
                $next = ['baru' => 'diproses', 'diproses' => 'siap', 'siap' => 'diserahkan'][$old] ?? null;
                if ($trx->payment_status !== 'lunas' || !$next || $next !== ($args['p_next_status'] ?? null)) $this->fail('Perubahan status pesanan tidak valid');
                $updates['order_status'] = $next;
            } else $this->fail('Aksi tidak dikenal');
            DB::table('transaksi')->where('id', $id)->update($updates);
            $this->event($id, $eventType, $old, $next, $reason, $actor);
            return $this->result($id);
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (in_array($name, ['simpan_transaksi', 'buat_pesanan_qris'], true)) {
                $existing = DB::table('transaksi')->where('request_id', $args['p_request_id'] ?? null)->first();
                if ($existing) return $this->result($existing->id);
            }
            throw $exception;
        }
    }

    private function create(string $name, array $args, string $actor): array
    {
        $requestId = $args['p_request_id'] ?? null;
        if (!Str::isUuid((string) $requestId)) $this->fail('ID permintaan tidak valid');
        $existing = DB::table('transaksi')->where('request_id', $requestId)->first();
        if ($existing) return $this->result($existing->id);
        $items = $args['p_items'] ?? [];
        if (!is_array($items) || count($items) < 1 || count($items) > 100) $this->fail('Pesanan harus berisi 1 sampai 100 item');
        $qty = [];
        foreach ($items as $item) {
            $menuId = $item['menu_id'] ?? null; $amount = $item['qty'] ?? null;
            if (!Str::isUuid((string) $menuId) || filter_var($amount, FILTER_VALIDATE_INT) === false || (int) $amount < 1 || isset($qty[$menuId])) $this->fail('Jumlah porsi tidak valid atau menu ganda');
            $qty[$menuId] = (int) $amount;
        }
        $pending = $name === 'buat_pesanan_qris';
        $channel = $pending ? 'QRIS' : ($args['p_channel'] ?? '');
        if (!in_array($channel, ['Tunai', 'QRIS', 'Ojek Online'], true) || (!$pending && $channel === 'QRIS')) $this->fail('QRIS harus melalui konfirmasi pembayaran');
        $date = $args['p_tanggal'] ?? null;
        if (!is_string($date) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $this->fail('Tanggal tidak valid');
        $parsedDate = Carbon::createFromFormat('!Y-m-d', $date);
        if (!$parsedDate || $parsedDate->format('Y-m-d') !== $date) $this->fail('Tanggal tidak valid');
        $customer = isset($args['p_nama_customer']) ? trim((string) $args['p_nama_customer']) : null;
        $customer = $customer === '' ? null : $customer;
        if ($customer !== null && mb_strlen($customer) > 255) $this->fail('Nama customer maksimal 255 karakter');
        $note = isset($args['p_catatan']) ? trim((string) $args['p_catatan']) : null;
        $note = $note === '' ? null : $note;
        if ($note !== null && mb_strlen($note) > 5000) $this->fail('Catatan terlalu panjang');
        ksort($qty);
        $details = []; $gross = 0; $cost = 0;
        foreach (array_keys($qty) as $menuId) {
            $menu = DB::table('menu')->where('id', $menuId)->lockForUpdate()->first();
            if (!$menu || !$menu->aktif) $this->fail('Menu tidak tersedia');
            if (!$pending && $menu->stok_menu !== null && $menu->stok_menu < $qty[$menuId]) $this->fail("Stok {$menu->nama} tidak cukup");
            $line = ['id' => (string) Str::uuid(), 'menu_id' => $menuId, 'nama_menu' => $menu->nama,
                'jumlah_porsi' => $qty[$menuId], 'harga_jual' => $menu->harga_jual, 'hpp' => $menu->hpp,
                'subtotal_omset' => $menu->harga_jual * $qty[$menuId], 'subtotal_modal' => $menu->hpp * $qty[$menuId],
                'created_at' => now(), 'updated_at' => now()];
            $gross += $line['subtotal_omset']; $cost += $line['subtotal_modal']; $details[] = $line;
            if (!$pending && $menu->stok_menu !== null) DB::table('menu')->where('id', $menuId)->decrement('stok_menu', $qty[$menuId]);
        }
        $id = (string) Str::uuid();
        DB::table('transaksi')->insert(['id' => $id, 'request_id' => $requestId,
            'kode' => 'TRX-'.str_replace('-', '', $date).'-'.strtoupper(substr(str_replace('-', '', $id), 0, 8)),
            'tanggal' => $date, 'channel' => $channel, 'nama_customer' => $customer,
            'catatan' => $note, 'total_omset' => $gross, 'total_modal' => $cost,
            'total_untung' => $gross - $cost, 'payment_status' => $pending ? 'menunggu' : 'lunas',
            'order_status' => $pending ? 'menunggu_pembayaran' : 'baru', 'payment_confirmed_at' => $pending ? null : now(),
            'created_at' => now(), 'updated_at' => now()]);
        foreach ($details as &$detail) $detail['transaksi_id'] = $id;
        DB::table('transaksi_detail')->insert($details);
        $this->event($id, 'pembayaran', null, $pending ? 'menunggu' : 'lunas', null, $actor);
        return $this->result($id);
    }
}
