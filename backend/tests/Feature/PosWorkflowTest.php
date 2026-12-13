<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PosWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::factory()->create(['email' => config('pos.owner_email')]);
    }
    private function menu(int $stock = 3): string
    {
        $id = (string) Str::uuid();
        DB::table('menu')->insert(['id' => $id, 'nama' => 'Dimsum', 'kategori' => 'Dimsum',
            'harga_jual' => 25000, 'hpp' => 9000, 'stok_menu' => $stock, 'aktif' => true,
            'created_at' => now(), 'updated_at' => now()]);
        return $id;
    }
    private function order(string $menu, string $request): array
    {
        return ['args' => ['p_request_id' => $request, 'p_tanggal' => '2026-11-14', 'p_channel' => 'Tunai',
            'p_items' => [['menu_id' => $menu, 'qty' => 2]]]];
    }

    public function test_owner_checkout_is_atomic_idempotent_and_refundable(): void
    {
        $this->actingAs($this->owner()); $menu = $this->menu(); $request = (string) Str::uuid();
        $first = $this->postJson('/api/rpc/simpan_transaksi', $this->order($menu, $request))->assertOk()->json('data.transaksi');
        $this->assertSame('lunas', $first['payment_status']);
        $this->assertEquals(1, DB::table('menu')->where('id', $menu)->value('stok_menu'));
        $repeat = $this->postJson('/api/rpc/simpan_transaksi', $this->order($menu, $request))->assertOk()->json('data.transaksi');
        $this->assertSame($first['id'], $repeat['id']);
        $this->assertEquals(1, DB::table('menu')->where('id', $menu)->value('stok_menu'));
        $this->postJson('/api/rpc/simpan_transaksi', $this->order($menu, (string) Str::uuid()))->assertUnprocessable();
        $this->assertEquals(1, DB::table('menu')->where('id', $menu)->value('stok_menu'));
        $this->postJson('/api/rpc/refund_transaksi', ['args' => ['p_transaksi_id' => $first['id'], 'p_reason' => 'Salah pesan', 'p_restore_stock' => true]])->assertOk();
        $this->assertEquals(3, DB::table('menu')->where('id', $menu)->value('stok_menu'));
        $this->postJson('/api/rpc/refund_transaksi', ['args' => ['p_transaksi_id' => $first['id'], 'p_reason' => 'Ulang', 'p_restore_stock' => true]])->assertUnprocessable();
        $this->assertEquals(3, DB::table('menu')->where('id', $menu)->value('stok_menu'));
    }

    public function test_qris_waits_for_confirmation_and_checks_stock(): void
    {
        $this->actingAs($this->owner()); $menu = $this->menu(1);
        $args = $this->order($menu, (string) Str::uuid());
        $pending = $this->postJson('/api/rpc/buat_pesanan_qris', $args)->assertOk()->json('data.transaksi');
        $this->assertSame('menunggu', $pending['payment_status']);
        $this->assertEquals(1, DB::table('menu')->where('id', $menu)->value('stok_menu'));
        $this->postJson('/api/rpc/konfirmasi_pembayaran_qris', ['args' => ['p_transaksi_id' => $pending['id']]])->assertUnprocessable();
        $this->assertSame('menunggu', DB::table('transaksi')->where('id', $pending['id'])->value('payment_status'));
        $this->postJson('/api/rpc/batalkan_pesanan_qris', ['args' => ['p_transaksi_id' => $pending['id'], 'p_reason' => 'Stok habis']])->assertOk();
    }

    public function test_non_owner_and_guest_cannot_read_or_write_pos(): void
    {
        $this->postJson('/api/query', ['table' => 'menu'])->assertUnauthorized();
        $this->actingAs(User::factory()->create(['email' => 'other@example.test']))
            ->postJson('/api/query', ['table' => 'menu'])->assertForbidden();
    }

    public function test_owner_can_query_menu_and_cannot_mutate_transaction_directly(): void
    {
        $this->actingAs($this->owner()); $menu = $this->menu();
        $this->postJson('/api/query', ['table' => 'menu', 'action' => 'select', 'filters' => [['type' => 'eq', 'key' => 'id', 'value' => $menu]], 'single' => true])
            ->assertOk()->assertJsonPath('data.nama', 'Dimsum');
        $this->postJson('/api/query', ['table' => 'transaksi', 'action' => 'insert', 'payload' => ['payment_status' => 'lunas']])->assertForbidden();
        $this->postJson('/api/query', ['table' => 'menu', 'action' => 'select', 'filters' => [['type' => 'eq', 'key' => 'password', 'value' => 'x']]])->assertUnprocessable();
    }

    public function test_login_returns_current_csrf_token_and_avatar_uses_local_storage(): void
    {
        Storage::fake('public');
        $this->owner();
        $login = $this->postJson('/api/login', ['email' => config('pos.owner_email'), 'password' => 'password'])
            ->assertOk()->json();
        $this->assertSame(config('pos.owner_email'), $login['user']['email']);
        $this->assertSame(csrf_token(), $login['csrf_token']);
        $path = $this->post('/api/upload', ['file' => UploadedFile::fake()->image('avatar.jpg')])
            ->assertOk()->json('path');
        Storage::disk('public')->assertExists($path);
        $this->postJson('/api/avatar', ['avatar_url' => '/storage/'.$path.'?t=123'])->assertOk();
        $this->postJson('/api/avatar', ['avatar_url' => null])->assertOk();
        Storage::disk('public')->assertMissing($path);
    }

    public function test_refund_can_be_filtered_by_jakarta_day_using_utc_bounds(): void
    {
        $this->actingAs($this->owner());
        $menu = $this->menu();
        $trx = $this->postJson('/api/rpc/simpan_transaksi', $this->order($menu, (string) Str::uuid()))
            ->assertOk()->json('data.transaksi');
        $this->postJson('/api/rpc/refund_transaksi', ['args' => [
            'p_transaksi_id' => $trx['id'], 'p_reason' => 'Salah harga', 'p_restore_stock' => false,
        ]])->assertOk();
        $localDate = substr(DB::table('transaksi')->where('id', $trx['id'])->value('refunded_at'), 0, 10);
        $from = Carbon::parse($localDate.' 00:00:00', 'Asia/Jakarta');
        $response = $this->postJson('/api/query', [
            'table' => 'transaksi', 'action' => 'select',
            'filters' => [
                ['type' => 'gte', 'key' => 'refunded_at', 'value' => $from->copy()->utc()->toISOString()],
                ['type' => 'lt', 'key' => 'refunded_at', 'value' => $from->copy()->addDay()->utc()->toISOString()],
            ],
        ])->assertOk();
        $this->assertSame($trx['id'], $response->json('data.0.id'));
    }

    public function test_menu_insert_and_update_accept_updated_at_and_reject_unknown_fields(): void
    {
        $this->actingAs($this->owner());
        $this->postJson('/api/query', [
            'table' => 'menu', 'action' => 'insert',
            'payload' => ['nama' => 'Cireng Isi', 'kategori' => 'Cireng', 'harga_jual' => 15000, 'stok_menu' => 10, 'aktif' => true, 'updated_at' => now()->toISOString()],
        ])->assertOk();
        $id = DB::table('menu')->where('nama', 'Cireng Isi')->value('id');
        $this->assertNotNull($id);

        $this->postJson('/api/query', [
            'table' => 'menu', 'action' => 'update',
            'filters' => [['type' => 'eq', 'key' => 'id', 'value' => $id]],
            'payload' => ['harga_jual' => 17000, 'updated_at' => now()->toISOString()],
        ])->assertOk();
        $this->assertEquals(17000, (float) DB::table('menu')->where('id', $id)->value('harga_jual'));

        $this->postJson('/api/query', [
            'table' => 'menu', 'action' => 'update',
            'filters' => [['type' => 'eq', 'key' => 'id', 'value' => $id]],
            'payload' => ['harga_jual' => 18000, 'unknown_col' => 'bad'],
        ])->assertUnprocessable();
    }

    public function test_unauthenticated_api_request_without_json_accept_returns_401_not_500(): void
    {
        $this->post('/api/query', ['table' => 'menu'], ['Accept' => '*/*'])
            ->assertUnauthorized()
            ->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_checkout_rejects_impossible_calendar_date_and_avatar_replacement_cleans_old_file(): void
    {
        Storage::fake('public');
        $this->actingAs($this->owner());
        $menu = $this->menu();
        $this->postJson('/api/rpc/simpan_transaksi', [
            'args' => ['p_request_id' => (string) Str::uuid(), 'p_tanggal' => '2026-02-31', 'p_channel' => 'Tunai',
                'p_items' => [['menu_id' => $menu, 'qty' => 1]]],
        ])->assertUnprocessable();

        $firstPath = $this->post('/api/upload', ['file' => UploadedFile::fake()->image('a.jpg')])->assertOk()->json('path');
        $secondPath = $this->post('/api/upload', ['file' => UploadedFile::fake()->image('b.jpg')])->assertOk()->json('path');
        $this->postJson('/api/avatar', ['avatar_url' => '/storage/'.$firstPath.'?t=1'])->assertOk();
        $this->postJson('/api/avatar', ['avatar_url' => '/storage/'.$secondPath.'?t=2'])->assertOk();
        Storage::disk('public')->assertMissing($firstPath);
        Storage::disk('public')->assertExists($secondPath);

        // File palsu berkedok .jpg yang bukan gambar valid harus ditolak 422
        $fakeImg = UploadedFile::fake()->createWithContent('evil.jpg', '<?php echo 1; ?>');
        $this->post('/api/upload', ['file' => $fakeImg], ['Accept' => 'application/json'])
            ->assertUnprocessable();

        // Path traversal pada gambar_url menu harus ditolak 422
        $this->postJson('/api/query', [
            'table' => 'menu',
            'action' => 'insert',
            'payload' => ['nama' => 'Uji', 'harga_jual' => 10000, 'gambar_url' => '/storage/uploads/../../.env'],
        ])->assertUnprocessable();
    }
}
