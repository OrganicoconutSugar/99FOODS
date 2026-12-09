<?php

namespace Tests\Feature;

use App\Ai\Agents\FoodsCustomerAgent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ChatbotTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::where('email', config('pos.owner_email'))->first()
            ?? User::factory()->create(['email' => config('pos.owner_email')]);
    }

    private function seedOpenBatch(): void
    {
        DB::table('preorder_batches')->insert([
            'id' => (string) Str::uuid(),
            'judul' => 'PO Kloter Spesial Sabtu',
            'ready_mulai' => now()->addDays(2)->setTime(10, 0)->format('Y-m-d H:i:s'),
            'ready_selesai' => now()->addDays(2)->setTime(15, 0)->format('Y-m-d H:i:s'),
            'tutup_order_at' => now()->addDay()->setTime(22, 0)->format('Y-m-d H:i:s'),
            'catatan' => 'Diantar serentak mulai dari terdekat',
            'aktif' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('preorder_menus')->insert([
            'id' => (string) Str::uuid(),
            'nama' => 'Dimsum Mentai',
            'kategori' => 'Dimsum',
            'harga_jual' => 25000,
            'hpp' => 9000,
            'deskripsi' => 'Isi 4 pcs',
            'aktif' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_public_chatbot_meta_returns_live_po_status_and_five_quick_topics(): void
    {
        $this->seedOpenBatch();

        $res = $this->getJson('/api/public/chatbot/meta')->assertOk()->json();

        $this->assertTrue($res['is_open']);
        $this->assertSame('PO Kloter Spesial Sabtu', $res['batch_judul']);
        $this->assertEquals(1.5, $res['free_ongkir_max_km']);
        $this->assertCount(5, $res['quick_topics']);
        $this->assertNotEmpty($res['csrf_token']);
    }

    public function test_public_chatbot_fallback_answers_all_five_core_topics_using_live_db(): void
    {
        config(['ai.providers.gemini.key' => null, 'ai.providers.openai.key' => null, 'ai.providers.groq.key' => null, 'ai.providers.anthropic.key' => null]);
        $this->seedOpenBatch();

        // 1. Cara pesan
        $cara = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Bagaimana cara pesan di 99Foods?',
        ])->assertOk()->json();
        $this->assertSame('laravel-fallback', $cara['engine']);
        $this->assertStringContainsString('QRIS', $cara['reply']);
        $this->assertStringContainsString('COD', $cara['reply']);

        // 2. Kapan tanggal PO dibuka
        $jadwal = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Kapan tanggal PO dibuka?',
        ])->assertOk()->json();
        $this->assertStringContainsString('PO Kloter Spesial Sabtu', $jadwal['reply']);
        $this->assertStringContainsString('WIB', $jadwal['reply']);

        // 3. Promo pas PO dibuka
        $promoPo = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Ada promo apa pas PO dibuka?',
        ])->assertOk()->json();
        $this->assertStringContainsString('Promo Pembukaan PO', $promoPo['reply']);

        // 4. Free ongkir max 1.5 km
        $ongkir = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Free ongkir maksimal jarak berapa km?',
        ])->assertOk()->json();
        $this->assertStringContainsString('1,5 km', $ongkir['reply']);

        // 5. Semua promo 99Foods
        $allPromo = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Ada promo apa saja dari 99Foods?',
        ])->assertOk()->json();
        $this->assertStringContainsString('Daftar Promo 99Foods', $allPromo['reply']);
    }

    public function test_public_chatbot_uses_laravel_ai_sdk_agent_when_provider_key_is_configured(): void
    {
        config([
            'ai.default' => 'gemini',
            'ai.providers.gemini.key' => 'test-gemini-key',
        ]);
        $this->seedOpenBatch();

        FoodsCustomerAgent::fake([
            'Halo! PO Kloter Spesial Sabtu sedang dibuka dan ada free ongkir maksimal 1,5 km.',
        ]);

        $res = $this->postJson('/api/public/chatbot/message', [
            'message' => 'PO lagi buka nggak? Free ongkir berapa km?',
            'history' => [
                ['role' => 'user', 'content' => 'Halo'],
                ['role' => 'assistant', 'content' => 'Halo! Ada yang bisa dibantu?'],
            ],
        ])->assertOk()->json();

        $this->assertSame('laravel-ai-sdk', $res['engine']);
        $this->assertSame('gemini', $res['provider']);
        $this->assertStringContainsString('PO Kloter Spesial Sabtu', $res['reply']);
        FoodsCustomerAgent::assertPrompted('PO lagi buka nggak? Free ongkir berapa km?');
    }

    public function test_owner_can_update_promo_and_free_ongkir_settings_and_guests_are_blocked(): void
    {
        $this->getJson('/api/preorder/chatbot-settings')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['email' => 'intruder@example.test']))
            ->getJson('/api/preorder/chatbot-settings')->assertForbidden();

        config(['ai.providers.gemini.key' => null, 'ai.providers.openai.key' => null, 'ai.providers.groq.key' => null, 'ai.providers.anthropic.key' => null]);

        $this->actingAs($this->owner())
            ->postJson('/api/preorder/chatbot-settings', [
                'free_ongkir_max_km' => 1.5,
                'free_ongkir_note' => 'Gratis ongkir area maksimal 1,5 km khusus pelanggan 99Foods.',
                'po_open_promo' => 'Diskon 10% untuk 15 pemesan pertama saat PO dibuka!',
                'whatsapp_admin' => '081234567890',
                'general_promos' => [
                    ['title' => 'Diskon Early Bird PO', 'badge' => 'BARU', 'detail' => 'Potongan 10% di hari pertama PO buka.'],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('data.po_open_promo', 'Diskon 10% untuk 15 pemesan pertama saat PO dibuka!');

        $promoReply = $this->postJson('/api/public/chatbot/message', [
            'message' => 'Promo pas PO dibuka apa?',
        ])->assertOk()->json();
        $this->assertStringContainsString('Diskon 10% untuk 15 pemesan pertama', $promoReply['reply']);
    }
}
