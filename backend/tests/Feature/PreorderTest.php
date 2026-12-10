<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class PreorderTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::where('email', config('pos.owner_email'))->first()
            ?? User::factory()->create(['email' => config('pos.owner_email')]);
    }

    private function createPosMenu(string $nama = 'Menu Kasir Harian', ?int $stock = 5, float $harga = 20000, float $hpp = 8000): string
    {
        $id = (string) Str::uuid();
        DB::table('menu')->insert([
            'id' => $id,
            'nama' => $nama,
            'kategori' => 'Dimsum',
            'harga_jual' => $harga,
            'hpp' => $hpp,
            'stok_menu' => $stock,
            'aktif' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        return $id;
    }

    private function createPoMenu(string $nama = 'Paket Dimsum PO', float $harga = 25000, float $hpp = 9000, bool $aktif = true): string
    {
        $id = (string) Str::uuid();
        DB::table('preorder_menus')->insert([
            'id' => $id,
            'source_menu_id' => null,
            'nama' => $nama,
            'kategori' => 'Paket PO',
            'harga_jual' => $harga,
            'hpp' => $hpp,
            'deskripsi' => 'Isi 8 pcs khusus Pre-Order',
            'gambar_url' => null,
            'aktif' => $aktif,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        return $id;
    }

    private function createActiveBatch(bool $closed = false): array
    {
        $this->actingAs($this->owner());
        return $this->postJson('/api/preorder/batches', [
            'judul' => 'PO Kloter Sabtu',
            'ready_mulai' => now()->addDays(2)->setTime(10, 0)->toIso8601String(),
            'ready_selesai' => now()->addDays(2)->setTime(15, 0)->toIso8601String(),
            'tutup_order_at' => ($closed ? now()->subHour() : now()->addDay())->toIso8601String(),
            'catatan' => 'Pickup di dapur 99Foods atau koordinasi via WA',
            'aktif' => true,
        ])->assertCreated()->json('data');
    }

    public function test_preorder_menus_are_isolated_from_pos_menu_and_support_import_and_image_upload(): void
    {
        Storage::fake('public');
        $posMenuId = $this->createPosMenu('Menu Hanya Di Kasir', 10, 15000, 5000);
        $this->createActiveBatch();

        // /preorder must NOT show unimported POS menu
        $emptyActive = $this->getJson('/api/public/preorder/active')->assertOk()->json();
        $this->assertCount(0, $emptyActive['menus']);

        // Owner uploads a PO menu image and creates a dedicated PO-only menu
        $this->actingAs($this->owner());
        $uploaded = $this->post('/api/preorder/menus/upload', [
            'file' => UploadedFile::fake()->image('po-box.jpg'),
        ])->assertOk()->json();
        $this->assertStringStartsWith('/storage/uploads/preorder-menus/', $uploaded['url']);

        $poOnly = $this->postJson('/api/preorder/menus', [
            'nama' => 'Hampers Dimsum 20pcs',
            'kategori' => 'Paket PO',
            'harga_jual' => 65000,
            'hpp' => 25000,
            'deskripsi' => 'Lengkap saus mentai & chili oil',
            'gambar_url' => $uploaded['url'],
            'aktif' => true,
        ])->assertCreated()->json('data');

        // Owner imports 1 menu from /menu
        $imported = $this->postJson('/api/preorder/menus/import', [
            'menu_ids' => [$posMenuId],
        ])->assertCreated()->json();
        $this->assertEquals(1, $imported['imported_count']);

        // Public /preorder now lists both active PO menus without exposing hpp
        $active = $this->getJson('/api/public/preorder/active')->assertOk()->json();
        $this->assertCount(2, $active['menus']);
        $this->assertArrayNotHasKey('hpp', $active['menus'][0]);

        // Deleting PO-only menu removes its uploaded file
        $this->deleteJson("/api/preorder/menus/{$poOnly['id']}")->assertOk();
        Storage::disk('public')->assertMissing($uploaded['path']);
    }

    public function test_cod_preorder_counts_in_cooking_recap_and_syncs_to_transaksi(): void
    {
        $poMenuId = $this->createPoMenu('Dimsum Mentai PO', 25000, 9000);
        $batch = $this->createActiveBatch();

        $created = $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'Rina',
            'no_whatsapp' => '081234567890',
            'metode_pengambilan' => 'delivery',
            'metode_pembayaran' => 'COD',
            'catatan' => 'Sambal pisah',
            'items' => [['menu_id' => $poMenuId, 'qty' => 3]],
        ])->assertCreated()->json('data');

        $this->assertSame('PO-001', $created['kode_singkat']);
        $this->assertSame('terkonfirmasi', $created['order_status']);
        $this->assertSame('belum_bayar', $created['payment_status']);
        $this->assertEquals(0, DB::table('transaksi')->count());

        // Admin checks cooking recap -> COD order already counted
        $this->actingAs($this->owner());
        $list = $this->getJson("/api/preorder/orders?batch_id={$batch['id']}")
            ->assertOk()
            ->json();
        $this->assertEquals(1, $list['recap']['valid_orders']);
        $this->assertEquals(3, $list['recap']['total_portions']);
        $this->assertEquals(1, $list['recap']['delivery_count']);

        // Admin marks COD paid -> synced to transaksi (Tunai)
        $paid = $this->postJson("/api/preorder/orders/{$created['id']}/confirm-payment", [
            'reference' => 'COD-RINA',
        ])->assertOk()->json('data');

        $this->assertSame('lunas', $paid['payment_status']);
        $this->assertSame('selesai', $paid['order_status']);
        $this->assertNotNull($paid['transaksi_id']);
        $this->assertEquals(1, DB::table('transaksi')->where('id', $paid['transaksi_id'])->where('channel', 'Tunai')->where('payment_status', 'lunas')->count());
    }

    public function test_qris_preorder_supports_proof_upload_verification_and_transaksi_sync(): void
    {
        Storage::fake('public');
        $poMenuId = $this->createPoMenu('Es Kopi Susu Literan', 48000, 16000);
        $batch = $this->createActiveBatch();

        $created = $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'Dika',
            'no_whatsapp' => '085612345678',
            'metode_pengambilan' => 'pickup',
            'metode_pembayaran' => 'QRIS',
            'items' => [['menu_id' => $poMenuId, 'qty' => 2]],
        ])->assertCreated()->json('data');

        $this->assertSame('menunggu_pembayaran', $created['order_status']);
        $this->assertSame('belum_bayar', $created['payment_status']);

        $uploadedFirst = $this->post("/api/public/preorder/orders/{$created['tracking_token']}/proof", [
            'file' => UploadedFile::fake()->image('salah-foto.jpg'),
        ])->assertOk()->json('data');

        $this->assertSame('menunggu_verifikasi', $uploadedFirst['payment_status']);
        $firstRelPath = ltrim(substr($uploadedFirst['bukti_bayar_url'], strlen('/storage/')), '/');
        Storage::disk('public')->assertExists($firstRelPath);

        // Pelanggan menghapus foto yang salah -> file dihapus & status kembali belum_bayar
        $deleted = $this->deleteJson("/api/public/preorder/orders/{$created['tracking_token']}/proof")
            ->assertOk()
            ->json('data');
        $this->assertNull($deleted['bukti_bayar_url']);
        $this->assertSame('belum_bayar', $deleted['payment_status']);
        Storage::disk('public')->assertMissing($firstRelPath);

        // Unggah ulang bukti pembayaran yang benar
        $uploaded = $this->post("/api/public/preorder/orders/{$created['tracking_token']}/proof", [
            'file' => UploadedFile::fake()->image('bukti-qris.jpg'),
        ])->assertOk()->json('data');

        $this->assertSame('menunggu_verifikasi', $uploaded['payment_status']);
        $this->assertStringStartsWith('/storage/uploads/preorder-proofs/', $uploaded['bukti_bayar_url']);

        $this->actingAs($this->owner());
        $beforeRecap = $this->getJson("/api/preorder/orders?batch_id={$batch['id']}")->assertOk()->json('recap');
        $this->assertEquals(0, $beforeRecap['valid_orders']);
        $this->assertEquals(1, $beforeRecap['pending_qris_count']);

        $confirmed = $this->postJson("/api/preorder/orders/{$created['id']}/confirm-payment", [
            'reference' => 'BNI-778899',
        ])->assertOk()->json('data');

        $this->assertSame('lunas', $confirmed['payment_status']);
        $this->assertSame('terkonfirmasi', $confirmed['order_status']);
        $this->assertEquals(1, DB::table('transaksi')->where('id', $confirmed['transaksi_id'])->where('channel', 'QRIS')->where('payment_status', 'lunas')->count());

        // Setelah lunas, bukti bayar tidak bisa dihapus lagi
        $this->deleteJson("/api/public/preorder/orders/{$created['tracking_token']}/proof")->assertUnprocessable();

        $afterRecap = $this->getJson("/api/preorder/orders?batch_id={$batch['id']}")->assertOk()->json('recap');
        $this->assertEquals(1, $afterRecap['valid_orders']);
        $this->assertEquals(2, $afterRecap['total_portions']);
        $this->assertEquals(1, $afterRecap['pickup_count']);

        $this->postJson("/api/preorder/orders/{$created['id']}/status", ['next_status' => 'diproses'])->assertOk();
        $this->postJson("/api/preorder/orders/{$created['id']}/status", ['next_status' => 'siap'])->assertOk();
        $this->postJson("/api/preorder/orders/{$created['id']}/status", ['next_status' => 'selesai'])->assertOk()
            ->assertJsonPath('data.order_status', 'selesai');
    }

    public function test_closed_batch_rejects_new_public_orders(): void
    {
        $poMenuId = $this->createPoMenu();
        $batch = $this->createActiveBatch(closed: true);

        $this->getJson('/api/public/preorder/active')
            ->assertOk()
            ->assertJsonPath('is_open', false);

        $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'Budi',
            'no_whatsapp' => '081234567890',
            'metode_pengambilan' => 'pickup',
            'metode_pembayaran' => 'COD',
            'items' => [['menu_id' => $poMenuId, 'qty' => 1]],
        ])->assertUnprocessable();
    }

    public function test_multiple_customers_get_strictly_unique_sequential_po_codes(): void
    {
        $poMenuId = $this->createPoMenu();
        $batch = $this->createActiveBatch();

        $codes = [];
        $tokens = [];
        for ($i = 1; $i <= 3; $i++) {
            $order = $this->postJson('/api/public/preorder/orders', [
                'request_id' => (string) Str::uuid(),
                'batch_id' => $batch['id'],
                'nama_customer' => "Pelanggan {$i}",
                'no_whatsapp' => "08123456780{$i}",
                'metode_pengambilan' => 'delivery',
                'metode_pembayaran' => 'COD',
                'items' => [['menu_id' => $poMenuId, 'qty' => 1]],
            ])->assertCreated()->json('data');
            $codes[] = $order['kode_singkat'];
            $tokens[] = $order['tracking_token'];
        }

        $this->assertSame(['PO-001', 'PO-002', 'PO-003'], $codes);
        $this->assertCount(3, array_unique($tokens));
    }

    public function test_delivery_location_saves_gps_maps_link_and_rejects_non_google_maps_url(): void
    {
        $poMenuId = $this->createPoMenu();
        $batch = $this->createActiveBatch();

        // 1. GPS coordinates auto-build Google Maps directions URL
        $gpsOrder = $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'Lina',
            'no_whatsapp' => '081234567891',
            'metode_pengambilan' => 'delivery',
            'lokasi_lat' => -2.976074,
            'lokasi_lng' => 104.775431,
            'lokasi_patokan' => 'Rumah pagar hitam sebelah masjid',
            'metode_pembayaran' => 'COD',
            'items' => [['menu_id' => $poMenuId, 'qty' => 1]],
        ])->assertCreated()->json('data');

        $this->assertEquals(-2.976074, $gpsOrder['lokasi_lat']);
        $this->assertEquals(104.775431, $gpsOrder['lokasi_lng']);
        $this->assertSame('https://www.google.com/maps/dir/?api=1&destination=-2.976074,104.775431', $gpsOrder['lokasi_maps_url']);
        $this->assertSame('Rumah pagar hitam sebelah masjid', $gpsOrder['lokasi_patokan']);

        // 2. Pasted Google Maps URL auto-extracts coordinates
        $linkOrder = $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'Tono',
            'no_whatsapp' => '081234567892',
            'metode_pengambilan' => 'delivery',
            'lokasi_maps_url' => 'https://www.google.com/maps/@-2.981234,104.765432,17z',
            'metode_pembayaran' => 'COD',
            'items' => [['menu_id' => $poMenuId, 'qty' => 1]],
        ])->assertCreated()->json('data');

        $this->assertEquals(-2.981234, $linkOrder['lokasi_lat']);
        $this->assertEquals(104.765432, $linkOrder['lokasi_lng']);

        // 3. Rejects non-Google-Maps URL
        $this->postJson('/api/public/preorder/orders', [
            'request_id' => (string) Str::uuid(),
            'batch_id' => $batch['id'],
            'nama_customer' => 'BadUrl',
            'no_whatsapp' => '081234567893',
            'metode_pengambilan' => 'delivery',
            'lokasi_maps_url' => 'https://evil.example.com/phish',
            'metode_pembayaran' => 'COD',
            'items' => [['menu_id' => $poMenuId, 'qty' => 1]],
        ])->assertUnprocessable();
    }

    public function test_expired_preorder_orders_and_proof_images_auto_purge_at_2359_wib_while_keeping_transaksi(): void
    {
        Storage::fake('public');
        Carbon::setTestNow(Carbon::create(2026, 12, 8, 10, 0, 0, 'Asia/Jakarta'));

        try {
            $poMenuId = $this->createPoMenu('Dimsum Auto Purge', 30000, 12000);
            $this->actingAs($this->owner());
            $batch = $this->postJson('/api/preorder/batches', [
                'judul' => 'PO 1–8 Des',
                'ready_mulai' => '2026-12-08T10:00:00+07:00',
                'ready_selesai' => '2026-12-08T18:00:00+07:00',
                'tutup_order_at' => '2026-12-08T17:00:00+07:00',
                'aktif' => true,
            ])->assertCreated()->json('data');

            $this->assertSame('2026-12-08T23:59:00+07:00', $batch['auto_purge_at']);

            $order = $this->postJson('/api/public/preorder/orders', [
                'request_id' => (string) Str::uuid(),
                'batch_id' => $batch['id'],
                'nama_customer' => 'Ayu',
                'no_whatsapp' => '081234567899',
                'metode_pengambilan' => 'pickup',
                'metode_pembayaran' => 'QRIS',
                'items' => [['menu_id' => $poMenuId, 'qty' => 2]],
            ])->assertCreated()->json('data');

            $proofRes = $this->post("/api/public/preorder/orders/{$order['tracking_token']}/proof", [
                'file' => UploadedFile::fake()->image('bukti-qris.jpg'),
            ])->assertOk()->json('data');
            $proofPath = ltrim(substr(parse_url($proofRes['bukti_bayar_url'], PHP_URL_PATH), strlen('/storage/')), '/');
            Storage::disk('public')->assertExists($proofPath);

            // Owner confirms payment -> copied to transaksi permanently
            $this->actingAs($this->owner());
            $this->postJson("/api/preorder/orders/{$order['id']}/confirm-payment", ['reference' => 'QRIS-88'])->assertOk();
            $this->assertEquals(1, DB::table('transaksi')->count());

            // 1 second before 23:59 WIB -> still exists!
            Carbon::setTestNow(Carbon::create(2026, 12, 8, 23, 58, 59, 'Asia/Jakarta'));
            $this->getJson("/api/public/preorder/orders/{$order['tracking_token']}")->assertOk();
            $this->assertEquals(1, DB::table('preorder_orders')->count());
            Storage::disk('public')->assertExists($proofPath);

            // Exactly 23:59:00 WIB -> auto-purged AND archived into 1-month PO history!
            Carbon::setTestNow(Carbon::create(2026, 12, 8, 23, 59, 0, 'Asia/Jakarta'));
            $this->getJson("/api/public/preorder/orders/{$order['tracking_token']}")->assertNotFound();
            $this->assertEquals(0, DB::table('preorder_orders')->count());
            $this->assertEquals(0, DB::table('preorder_order_items')->count());
            Storage::disk('public')->assertMissing($proofPath);
            $this->assertEquals(0, (int) DB::table('preorder_batches')->where('id', $batch['id'])->value('aktif'));

            // Confirmed transaction & financial report stay 100% preserved
            $this->assertEquals(1, DB::table('transaksi')->count());
            $this->assertEquals(1, DB::table('transaksi_detail')->count());

            // History PO snapshot exists with omset-only & menu breakdown (no modal/untung)
            $this->actingAs($this->owner());
            $histories = $this->getJson('/api/preorder/histories')->assertOk()->json('data');
            $this->assertCount(1, $histories);
            $this->assertSame('PO 1–8 Des', $histories[0]['judul']);
            $this->assertEquals(60000, $histories[0]['total_omset']);
            $this->assertArrayNotHasKey('total_modal', $histories[0]);
            $this->assertArrayNotHasKey('total_untung', $histories[0]);
            $this->assertSame('Dimsum Auto Purge', $histories[0]['menu_breakdown'][0]['nama_menu']);
            $this->assertSame('Paket PO', $histories[0]['menu_breakdown'][0]['kategori']);
            $this->assertEquals(2, $histories[0]['menu_breakdown'][0]['total_porsi']);

            // 1 day before 1-month expiry -> history still available
            Carbon::setTestNow(Carbon::create(2027, 1, 7, 23, 59, 0, 'Asia/Jakarta'));
            $this->assertCount(1, $this->getJson('/api/preorder/histories')->assertOk()->json('data'));

            // Exactly 1 month after completion (2027-01-08 23:59:00 WIB) -> history auto-deleted!
            Carbon::setTestNow(Carbon::create(2027, 1, 8, 23, 59, 0, 'Asia/Jakarta'));
            $this->assertCount(0, $this->getJson('/api/preorder/histories')->assertOk()->json('data'));
            $this->assertEquals(0, DB::table('preorder_batch_histories')->count());
        } finally {
            Carbon::setTestNow();
        }
    }
}
