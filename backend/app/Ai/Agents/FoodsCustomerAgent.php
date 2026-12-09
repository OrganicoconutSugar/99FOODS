<?php

namespace App\Ai\Agents;

use Laravel\Ai\Attributes\Timeout;
use Laravel\Ai\Attributes\UseCheapestModel;
use Laravel\Ai\Contracts\Agent;
use Laravel\Ai\Contracts\Conversational;
use Laravel\Ai\Messages\Message;
use Laravel\Ai\Promptable;
use Stringable;

#[UseCheapestModel]
#[Timeout(20)]
class FoodsCustomerAgent implements Agent, Conversational
{
    use Promptable;

    /**
     * @param  list<array{role: string, content: string}>  $history
     */
    public function __construct(
        private readonly string $storeContext,
        private readonly array $history = [],
    ) {}

    public function instructions(): Stringable|string
    {
        return <<<PROMPT
Kamu adalah Asisten Pelanggan resmi 99Foods ("99Foods | One Bite At A Time").
Tugasmu menjawab pertanyaan pelanggan publik di halaman Landing Page dan halaman Pre-Order secara ramah, ringkas, jelas, dan akurat dalam Bahasa Indonesia.

ATURAN WAJIB:
1. Gunakan HANYA fakta dari DATA TOKO TERKINI di bawah ini. Jangan mengarang tanggal PO, harga, menu, atau promo yang tidak tercantum.
2. Jawab singkat, rapi, mudah dibaca di layar HP (gunakan poin singkat seperlunya, hindari paragraf terlalu panjang).
3. Fokus pada 5 layanan utama:
   - Cara pesan Pre-Order 99Foods
   - Kapan tanggal PO dibuka, jadwal ready/pengantaran, dan batas tutup order
   - Promo khusus saat PO dibuka
   - Ketentuan free ongkir (maksimal jarak sesuai data toko)
   - Daftar semua promo aktif dari 99Foods
4. Jika pelanggan bertanya di luar topik 99Foods atau butuh bantuan khusus (misal ubah pesanan setelah checkout), arahkan dengan sopan untuk kembali ke topik 99Foods atau hubungi admin 99Foods.
5. Jangan pernah menyebutkan detail internal teknis (database, API, dashboard admin, HPP/modal, atau akun owner).

=== DATA TOKO TERKINI ===
{$this->storeContext}
PROMPT;
    }

    /**
     * @return iterable<int, Message>
     */
    public function messages(): iterable
    {
        $items = [];
        foreach ($this->history as $turn) {
            $role = $turn['role'] === 'assistant' ? 'assistant' : 'user';
            $content = trim((string) ($turn['content'] ?? ''));
            if ($content === '') {
                continue;
            }
            $items[] = new Message($role, $content);
        }

        return $items;
    }
}
