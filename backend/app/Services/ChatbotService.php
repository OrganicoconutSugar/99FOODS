<?php

namespace App\Services;

use App\Ai\Agents\FoodsCustomerAgent;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Throwable;

class ChatbotService
{
    public const SETTINGS_ID = 'default';

    public function __construct(private readonly PreorderService $preorderService) {}

    /**
     * Default pengaturan promo & ongkir chatbot jika owner belum menyimpannya di database.
     */
    public function defaultSettings(): array
    {
        return [
            'free_ongkir_max_km' => 1.5,
            'free_ongkir_note' => 'Gratis ongkir untuk pengantaran Pre-Order dengan jarak maksimal 1,5 km dari Dapur 99Foods. Bagikan titik lokasi GPS atau link Google Maps saat checkout agar jarak otomatis terhitung.',
            'po_open_promo' => 'Promo Pembukaan PO: Gratis 1 Es Teh Lemon untuk setiap pesanan Pre-Order minimal Rp50.000 selama kloter dibuka, plus harga spesial Paket Dimsum PO Box (12 pcs) hanya Rp45.000.',
            'general_promos' => [
                [
                    'title' => 'Free Ongkir Maks. 1,5 km',
                    'badge' => 'ONGKIR',
                    'detail' => 'Pengantaran gratis untuk alamat dengan jarak maksimal 1,5 km dari Dapur 99Foods. Pengantaran dilakukan serentak mulai dari lokasi terdekat.',
                ],
                [
                    'title' => 'Promo Pembukaan PO',
                    'badge' => 'PO BUKA',
                    'detail' => 'Gratis 1 Es Teh Lemon untuk transaksi Pre-Order minimal Rp50.000 selama kloter PO dibuka.',
                ],
                [
                    'title' => 'Paket Hemat Dimsum PO Box (12 pcs)',
                    'badge' => 'PAKET',
                    'detail' => '12 pcs dimsum mix lengkap saus mentai & chili oil hanya Rp45.000 khusus pemesanan kloter PO.',
                ],
                [
                    'title' => 'Order Praktis QRIS & COD',
                    'badge' => 'FLEXIBLE',
                    'detail' => 'Bisa bayar lewat QRIS (99 FOODS QR) atau COD tunai saat pesanan diterima tanpa biaya tambahan.',
                ],
            ],
            'whatsapp_admin' => '',
        ];
    }

    public function getSettings(): array
    {
        $defaults = $this->defaultSettings();
        if (!Schema::hasTable('chatbot_settings')) {
            return $defaults;
        }

        $row = DB::table('chatbot_settings')->where('id', self::SETTINGS_ID)->first();
        if (!$row) {
            return $defaults;
        }

        $decodedPromos = is_string($row->general_promos)
            ? json_decode($row->general_promos, true)
            : (is_array($row->general_promos) ? $row->general_promos : null);

        $promos = is_array($decodedPromos) && $decodedPromos !== []
            ? array_values(array_map(fn ($p) => [
                'title' => trim((string) ($p['title'] ?? '')),
                'badge' => trim((string) ($p['badge'] ?? 'PROMO')),
                'detail' => trim((string) ($p['detail'] ?? '')),
            ], array_filter($decodedPromos, fn ($p) => is_array($p) && trim((string) ($p['title'] ?? '')) !== '')))
            : $defaults['general_promos'];

        return [
            'free_ongkir_max_km' => round((float) ($row->free_ongkir_max_km ?? $defaults['free_ongkir_max_km']), 2),
            'free_ongkir_note' => trim((string) ($row->free_ongkir_note ?? '')) ?: $defaults['free_ongkir_note'],
            'po_open_promo' => trim((string) ($row->po_open_promo ?? '')) ?: $defaults['po_open_promo'],
            'general_promos' => $promos,
            'whatsapp_admin' => trim((string) ($row->whatsapp_admin ?? '')),
        ];
    }

    public function saveSettings(array $data): array
    {
        $defaults = $this->defaultSettings();
        $maxKm = isset($data['free_ongkir_max_km'])
            ? max(0.1, min(50.0, round((float) $data['free_ongkir_max_km'], 2)))
            : $defaults['free_ongkir_max_km'];

        $promosInput = is_array($data['general_promos'] ?? null) ? $data['general_promos'] : $defaults['general_promos'];
        $cleanPromos = [];
        foreach ($promosInput as $item) {
            if (!is_array($item)) {
                continue;
            }
            $title = trim((string) ($item['title'] ?? ''));
            $detail = trim((string) ($item['detail'] ?? ''));
            $badge = strtoupper(trim((string) ($item['badge'] ?? 'PROMO')));
            if ($title === '' && $detail === '') {
                continue;
            }
            $cleanPromos[] = [
                'title' => mb_substr($title ?: 'Promo 99Foods', 0, 80),
                'badge' => mb_substr($badge ?: 'PROMO', 0, 20),
                'detail' => mb_substr($detail, 0, 300),
            ];
            if (count($cleanPromos) >= 10) {
                break;
            }
        }

        $payload = [
            'free_ongkir_max_km' => $maxKm,
            'free_ongkir_note' => trim((string) ($data['free_ongkir_note'] ?? '')) ?: $defaults['free_ongkir_note'],
            'po_open_promo' => trim((string) ($data['po_open_promo'] ?? '')) ?: $defaults['po_open_promo'],
            'general_promos' => json_encode($cleanPromos !== [] ? $cleanPromos : $defaults['general_promos'], JSON_UNESCAPED_UNICODE),
            'whatsapp_admin' => trim((string) ($data['whatsapp_admin'] ?? '')) ?: null,
            'updated_at' => now(),
        ];

        $exists = DB::table('chatbot_settings')->where('id', self::SETTINGS_ID)->exists();
        if ($exists) {
            DB::table('chatbot_settings')->where('id', self::SETTINGS_ID)->update($payload);
        } else {
            DB::table('chatbot_settings')->insert(array_merge($payload, [
                'id' => self::SETTINGS_ID,
                'created_at' => now(),
            ]));
        }

        return $this->getSettings();
    }

    public function quickTopics(?array $settings = null): array
    {
        $settings ??= $this->getSettings();
        $kmLabel = $this->formatKm($settings['free_ongkir_max_km']);

        return [
            ['id' => 'cara_pesan', 'label' => 'Cara pesan', 'prompt' => 'Bagaimana cara pesan Pre-Order di 99Foods?'],
            ['id' => 'jadwal_po', 'label' => 'Kapan PO dibuka?', 'prompt' => 'Kapan tanggal Pre-Order 99Foods dibuka dan kapan jadwal ready-nya?'],
            ['id' => 'promo_po', 'label' => 'Promo pas PO dibuka', 'prompt' => 'Apa promo khusus saat Pre-Order 99Foods dibuka?'],
            ['id' => 'free_ongkir', 'label' => "Free ongkir {$kmLabel} km", 'prompt' => "Bagaimana syarat free ongkir maksimal jarak {$kmLabel} km di 99Foods?"],
            ['id' => 'semua_promo', 'label' => 'Semua promo 99Foods', 'prompt' => 'Ada promo apa saja dari 99Foods saat ini?'],
        ];
    }

    public function getPublicMeta(): array
    {
        $snapshot = $this->liveStoreSnapshot();
        $settings = $snapshot['settings'];
        $kmLabel = $this->formatKm($settings['free_ongkir_max_km']);

        $greeting = $snapshot['is_open'] && $snapshot['batch']
            ? "Halo! Selamat datang di 99Foods. Kloter **{$snapshot['batch']->judul}** sedang dibuka sekarang. Pilih pertanyaan cepat di bawah atau ketik langsung pertanyaanmu!"
            : "Halo! Selamat datang di 99Foods. Saya siap bantu info cara pesan, jadwal PO berikutnya, promo pembukaan PO, dan syarat free ongkir maks. {$kmLabel} km.";

        return [
            'greeting' => $greeting,
            'is_open' => $snapshot['is_open'],
            'batch_judul' => $snapshot['batch']?->judul,
            'free_ongkir_max_km' => $settings['free_ongkir_max_km'],
            'ai_configured' => $this->resolveActiveProvider() !== null,
            'quick_topics' => $this->quickTopics($settings),
        ];
    }

    /**
     * Jawab pesan pelanggan menggunakan Laravel AI SDK (laravel/ai) jika API key tersedia,
     * dan otomatis fallback ke responder berbasis database Laravel bila API key belum diisi atau limit.
     *
     * @param  list<array{role: string, content: string}>  $history
     */
    public function reply(string $message, array $history = []): array
    {
        $cleanMessage = trim($message);
        $snapshot = $this->liveStoreSnapshot();
        $cleanHistory = $this->sanitizeHistory($history);
        $provider = $this->resolveActiveProvider();

        if ($provider !== null) {
            try {
                $agent = new FoodsCustomerAgent(
                    storeContext: $this->buildContextPrompt($snapshot),
                    history: $cleanHistory,
                );
                $response = $agent->prompt($cleanMessage, provider: $provider);
                $replyText = trim((string) $response);
                if ($replyText !== '') {
                    return [
                        'reply' => $replyText,
                        'engine' => 'laravel-ai-sdk',
                        'provider' => $provider,
                        'cta' => $this->suggestCta($cleanMessage, $snapshot),
                    ];
                }
            } catch (Throwable $e) {
                Log::warning('Laravel AI SDK chatbot fallback triggered', [
                    'provider' => $provider,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return [
            'reply' => $this->fallbackReply($cleanMessage, $snapshot),
            'engine' => 'laravel-fallback',
            'provider' => null,
            'cta' => $this->suggestCta($cleanMessage, $snapshot),
        ];
    }

    public function resolveActiveProvider(): ?string
    {
        $preferred = config('ai.default', 'gemini');
        $candidates = array_values(array_unique([$preferred, 'gemini', 'openai', 'groq', 'anthropic']));

        foreach ($candidates as $name) {
            $key = config("ai.providers.{$name}.key");
            if (is_string($key) && trim($key) !== '') {
                return $name;
            }
        }

        return null;
    }

    private function liveStoreSnapshot(): array
    {
        try {
            $this->preorderService->purgeExpiredBatches();
        } catch (Throwable) {
            // Jangan gagalkan chatbot jika tabel belum dimigrasi pada skenario tertentu.
        }

        $batch = Schema::hasTable('preorder_batches')
            ? DB::table('preorder_batches')->where('aktif', true)->orderByDesc('created_at')->first()
            : null;

        $latestBatch = $batch ?: (Schema::hasTable('preorder_batches')
            ? DB::table('preorder_batches')->orderByDesc('created_at')->first()
            : null);

        $isOpen = $batch ? $this->preorderService->isBatchOpen($batch) : false;

        $menus = Schema::hasTable('preorder_menus')
            ? DB::table('preorder_menus')
                ->where('aktif', true)
                ->orderBy('kategori')
                ->orderBy('nama')
                ->get(['nama', 'kategori', 'harga_jual', 'deskripsi'])
                ->all()
            : [];

        return [
            'batch' => $batch,
            'latest_batch' => $latestBatch,
            'is_open' => $isOpen,
            'menus' => $menus,
            'settings' => $this->getSettings(),
        ];
    }

    private function buildContextPrompt(array $snapshot): string
    {
        $tz = config('app.timezone', 'Asia/Jakarta');
        $now = Carbon::now($tz)->locale('id')->translatedFormat('l, j F Y H:i').' WIB';
        $settings = $snapshot['settings'];
        $kmLabel = $this->formatKm($settings['free_ongkir_max_km']);

        $lines = [
            "Waktu sekarang: {$now}",
            'Brand: 99Foods (One Bite At A Time)',
            'Halaman Pre-Order: /preorder',
            '',
            '1. CARA PESAN PRE-ORDER:',
            '- Buka halaman /preorder (klik tombol Pre-Order di Landing Page).',
            '- Pilih menu makanan/minuman dan tentukan jumlah porsi, lalu klik "Lanjut Pre-Order".',
            '- Pilih metode pengambilan: Diantar (Delivery, pengantaran serentak mulai dari lokasi terdekat) atau Pickup Sendiri di Dapur 99Foods.',
            '- Khusus Delivery: klik "Bagikan Lokasi GPS Saya" atau tempel link Google Maps + patokan rumah.',
            '- Isi nama pemesan dan nomor WhatsApp aktif.',
            '- Pilih pembayaran: QRIS (99 FOODS QR, scan & unggah screenshot bukti bayar) atau COD (bayar tunai saat diterima).',
            '- Setelah pesan, pelanggan langsung mendapat link status pesanan real-time (bisa dicek lagi lewat tombol "Pesanan Saya").',
            '',
            '2. STATUS & JADWAL PRE-ORDER (LIVE DARI DATABASE):',
        ];

        $batch = $snapshot['batch'];
        if ($batch && $snapshot['is_open']) {
            $lines[] = "- Status: SEDANG BUKA ({$batch->judul})";
            $lines[] = '- Jadwal Ready & Pengantaran: '.$this->formatBatchWindow($batch);
            if ($batch->tutup_order_at) {
                $lines[] = '- Batas Tutup Order: '.$this->formatDateTimeId($batch->tutup_order_at);
            }
            if ($batch->catatan) {
                $lines[] = "- Catatan kloter: {$batch->catatan}";
            }
        } elseif ($batch) {
            $lines[] = "- Status: SUDAH TUTUP ORDER ({$batch->judul})";
            $lines[] = '- Jadwal Ready kloter ini: '.$this->formatBatchWindow($batch);
            if ($batch->tutup_order_at) {
                $lines[] = '- Batas order telah berakhir pada: '.$this->formatDateTimeId($batch->tutup_order_at);
            }
        } else {
            $lines[] = '- Status: Belum ada kloter PO aktif saat ini. Pelanggan dapat memantau halaman /preorder untuk pembukaan kloter berikutnya.';
        }

        $lines[] = '';
        $lines[] = '3. PROMO SAAT PO DIBUKA:';
        $lines[] = '- '.$settings['po_open_promo'];

        $lines[] = '';
        $lines[] = "4. KETENTUAN FREE ONGKIR (MAKSIMAL {$kmLabel} KM):";
        $lines[] = "- Jarak maksimal free ongkir: {$kmLabel} km dari Dapur 99Foods.";
        $lines[] = '- '.$settings['free_ongkir_note'];

        $lines[] = '';
        $lines[] = '5. DAFTAR PROMO 99FOODS:';
        foreach ($settings['general_promos'] as $promo) {
            $badge = $promo['badge'] ? "[{$promo['badge']}] " : '';
            $lines[] = "- {$badge}{$promo['title']}: {$promo['detail']}";
        }

        if ($snapshot['menus'] !== []) {
            $lines[] = '';
            $lines[] = '6. MENU PRE-ORDER AKTIF SAAT INI:';
            foreach ($snapshot['menus'] as $menu) {
                $harga = 'Rp'.number_format((float) $menu->harga_jual, 0, ',', '.');
                $desc = $menu->deskripsi ? " — {$menu->deskripsi}" : '';
                $lines[] = "- {$menu->nama} ({$menu->kategori}): {$harga}{$desc}";
            }
        }

        if ($settings['whatsapp_admin'] !== '') {
            $lines[] = '';
            $lines[] = "Kontak WhatsApp Admin 99Foods: {$settings['whatsapp_admin']}";
        }

        return implode("\n", $lines);
    }

    private function fallbackReply(string $message, array $snapshot): string
    {
        $q = mb_strtolower($message);
        $settings = $snapshot['settings'];
        $kmLabel = $this->formatKm($settings['free_ongkir_max_km']);
        $batch = $snapshot['batch'];
        $isOpen = $snapshot['is_open'];

        // 1. Free ongkir / ongkir / jarak / antar
        if (preg_match('/ongkir|gratis\s*antar|jarak|1[.,]5|delivery|kirim|antar/u', $q)
            && !preg_match('/cara\s*(pesan|pesen|order)/u', $q)) {
            return "🚚 **Free Ongkir 99Foods (Maks. {$kmLabel} km)**\n"
                ."{$settings['free_ongkir_note']}\n\n"
                ."Tips: Saat checkout di halaman Pre-Order, pilih **Diantar (Delivery)** lalu klik **Bagikan Lokasi GPS Saya** atau tempel link Google Maps agar pengantaran diprioritaskan dari lokasi terdekat.";
        }

        // 2. Promo pas PO dibuka
        if (preg_match('/promo.*(po|buka|dibuka|kloter|open)|(po|buka|dibuka).*(promo|diskon|bonus|gratis)/u', $q)) {
            $statusNote = $isOpen && $batch
                ? "\n\nKabar baik: Kloter **{$batch->judul}** sedang dibuka sekarang, kamu bisa langsung klaim saat checkout di halaman Pre-Order!"
                : "\n\nPantau pembukaan kloter berikutnya di halaman Pre-Order ya agar tidak ketinggalan promo pembukaan PO.";

            return "🎉 **Promo Saat PO Dibuka**\n{$settings['po_open_promo']}{$statusNote}";
        }

        // 3. Semua promo 99Foods
        if (preg_match('/promo|diskon|voucher|potongan|bonus|hemat|paket/u', $q)) {
            $items = [];
            foreach ($settings['general_promos'] as $idx => $promo) {
                $num = $idx + 1;
                $items[] = "{$num}. **{$promo['title']}** — {$promo['detail']}";
            }

            return "✨ **Daftar Promo 99Foods Saat Ini**\n"
                .implode("\n", $items)
                ."\n\nInfo tambahan promo pembukaan PO:\n{$settings['po_open_promo']}";
        }

        // 4. Kapan tanggal PO dibuka / jadwal / ready / tutup
        if (preg_match('/kapan|tanggal|jadwal|buka|dibuka|tutup|ready|kloter|open\s*po/u', $q)) {
            if ($batch && $isOpen) {
                $closeLine = $batch->tutup_order_at
                    ? "\n• **Batas Tutup Order:** ".$this->formatDateTimeId($batch->tutup_order_at)
                    : '';
                $noteLine = $batch->catatan ? "\n• **Catatan:** {$batch->catatan}" : '';

                return "📅 **Pre-Order Sedang Dibuka!**\n"
                    ."• **Kloter:** {$batch->judul}\n"
                    .'• **Jadwal Ready & Pengantaran:** '.$this->formatBatchWindow($batch)
                    .$closeLine
                    .$noteLine
                    ."\n\nYuk langsung pilih menu di halaman Pre-Order sebelum batas tutup order berakhir!";
            }

            if ($batch) {
                return "📅 **Info Jadwal Pre-Order**\n"
                    ."Kloter **{$batch->judul}** sudah melewati batas pemesanan.\n"
                    .'• **Jadwal Ready kloter ini:** '.$this->formatBatchWindow($batch)
                    ."\n\nNantikan pembukaan kloter PO berikutnya langsung di halaman Pre-Order 99Foods ya!";
            }

            return "📅 **Info Jadwal Pre-Order**\n"
                ."Saat ini belum ada kloter Pre-Order yang sedang dibuka. Pantau terus halaman Pre-Order 99Foods untuk tanggal pembukaan kloter berikutnya ya!";
        }

        // 5. Cara pesan / bayar / QRIS / COD
        if (preg_match('/cara|pesan|pesen|order|beli|bayar|qris|cod|checkout|pickup/u', $q)) {
            return "🛒 **Cara Pesan Pre-Order di 99Foods**\n"
                ."1. Buka halaman **Pre-Order** (`/preorder`) dan pilih menu + jumlah porsi.\n"
                ."2. Klik **Lanjut Pre-Order**, lalu pilih **Diantar (Delivery)** *(free ongkir maks. {$kmLabel} km)* atau **Pickup Sendiri**.\n"
                ."3. Khusus Delivery, klik **Bagikan Lokasi GPS Saya** atau tempel link Google Maps + patokan rumah.\n"
                ."4. Isi **Nama** & **Nomor WhatsApp** aktif.\n"
                ."5. Pilih pembayaran **QRIS (99 FOODS QR)** lalu unggah bukti bayar, atau **COD** (bayar tunai saat diterima).\n"
                ."6. Selesai! Kamu langsung mendapat halaman status pesanan real-time.";
        }

        // 6. Menu & harga
        if (preg_match('/menu|harga|jual|dimsum|cireng|minuman|kopi|teh|makanan/u', $q)) {
            if ($snapshot['menus'] !== []) {
                $menuLines = array_map(function ($m) {
                    $harga = 'Rp'.number_format((float) $m->harga_jual, 0, ',', '.');
                    return "• **{$m->nama}** ({$m->kategori}) — {$harga}";
                }, array_slice($snapshot['menus'], 0, 8));

                return "🥟 **Menu Pre-Order 99Foods Saat Ini**\n"
                    .implode("\n", $menuLines)
                    ."\n\nSemua menu di atas bisa langsung kamu pesan di halaman Pre-Order!";
            }
        }

        // 7. Sapaan / pertanyaan umum
        $statusLine = $batch && $isOpen
            ? "Saat ini kloter **{$batch->judul}** sedang **BUKA** (Ready: ".$this->formatBatchWindow($batch).').'
            : 'Saat ini belum ada kloter PO aktif, pantau terus jadwal pembukaan berikutnya di halaman Pre-Order.';

        return "Halo! Saya Asisten 99Foods 👋\n"
            ."{$statusLine}\n\n"
            ."Kamu bisa tanya tentang:\n"
            ."1. **Cara pesan** Pre-Order (QRIS / COD)\n"
            ."2. **Tanggal PO dibuka** & jadwal pengantaran\n"
            ."3. **Promo khusus pas PO dibuka**\n"
            ."4. **Free ongkir maks. {$kmLabel} km**\n"
            ."5. **Daftar semua promo 99Foods**\n\n"
            ."Klik salah satu tombol cepat di bawah atau ketik langsung pertanyaanmu ya!";
    }

    private function suggestCta(string $message, array $snapshot): ?array
    {
        if (!$snapshot['is_open']) {
            return null;
        }
        $q = mb_strtolower($message);
        if (preg_match('/cara|pesan|pesen|order|kapan|jadwal|buka|promo|menu|ongkir/u', $q)) {
            return [
                'label' => 'Buka Halaman Pre-Order',
                'to' => '/preorder',
            ];
        }

        return null;
    }

    /**
     * @param  array<int, mixed>  $history
     * @return list<array{role: string, content: string}>
     */
    private function sanitizeHistory(array $history): array
    {
        $clean = [];
        foreach (array_slice($history, -6) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $role = ($item['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
            $content = trim(mb_substr((string) ($item['content'] ?? ''), 0, 600));
            if ($content === '') {
                continue;
            }
            $clean[] = ['role' => $role, 'content' => $content];
        }

        return $clean;
    }

    private function formatBatchWindow(object $batch): string
    {
        $tz = config('app.timezone', 'Asia/Jakarta');
        $start = Carbon::parse($batch->ready_mulai, $tz)->setTimezone($tz)->locale('id');
        $end = Carbon::parse($batch->ready_selesai, $tz)->setTimezone($tz)->locale('id');

        if ($start->toDateString() === $end->toDateString()) {
            return $start->translatedFormat('l, j M Y').', '.$start->format('H.i').' – '.$end->format('H.i').' WIB';
        }

        return $start->translatedFormat('l, j M Y H.i').' – '.$end->translatedFormat('l, j M Y H.i').' WIB';
    }

    private function formatDateTimeId(string $datetime): string
    {
        $tz = config('app.timezone', 'Asia/Jakarta');

        return Carbon::parse($datetime, $tz)->setTimezone($tz)->locale('id')->translatedFormat('l, j M Y, H.i').' WIB';
    }

    private function formatKm(float $km): string
    {
        $formatted = rtrim(rtrim(number_format($km, 2, ',', ''), '0'), ',');

        return $formatted === '' ? '1,5' : $formatted;
    }
}
