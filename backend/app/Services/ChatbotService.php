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
            'instagram_handle' => '',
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
            'instagram_handle' => trim((string) ($row->instagram_handle ?? '')),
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

        $igParsed = $this->parseInstagram((string) ($data['instagram_handle'] ?? ''));

        $payload = [
            'free_ongkir_max_km' => $maxKm,
            'free_ongkir_note' => trim((string) ($data['free_ongkir_note'] ?? '')) ?: $defaults['free_ongkir_note'],
            'po_open_promo' => trim((string) ($data['po_open_promo'] ?? '')) ?: $defaults['po_open_promo'],
            'general_promos' => json_encode($cleanPromos !== [] ? $cleanPromos : $defaults['general_promos'], JSON_UNESCAPED_UNICODE),
            'whatsapp_admin' => trim((string) ($data['whatsapp_admin'] ?? '')) ?: null,
            'updated_at' => now(),
        ];
        if (Schema::hasColumn('chatbot_settings', 'instagram_handle')) {
            $payload['instagram_handle'] = $igParsed ? $igParsed['handle'] : null;
        }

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
            ['id' => 'cara_pesan', 'label' => 'Cara pesan', 'prompt' => 'Kak, gimana cara pesan di 99Foods?'],
            ['id' => 'jadwal_po', 'label' => 'Kapan PO dibuka?', 'prompt' => 'PO 99Foods buka kapan lagi kak? Ready-nya kapan?'],
            ['id' => 'promo_po', 'label' => 'Promo pas PO dibuka', 'prompt' => 'Ada promo apa aja kak pas PO dibuka?'],
            ['id' => 'free_ongkir', 'label' => "Free ongkir {$kmLabel} km", 'prompt' => "Syarat free ongkir maksimal {$kmLabel} km gimana kak?"],
            ['id' => 'semua_promo', 'label' => 'Semua promo 99Foods', 'prompt' => 'Lagi ada promo apa aja nih di 99Foods?'],
        ];
    }

    public function getPublicMeta(): array
    {
        $snapshot = $this->liveStoreSnapshot();
        $settings = $snapshot['settings'];
        $kmLabel = $this->formatKm($settings['free_ongkir_max_km']);

        $greeting = $snapshot['is_open'] && $snapshot['batch']
            ? "Hai Kak! 👋 Kloter **{$snapshot['batch']->judul}** lagi buka nih. Mau tanya menu, cara pesan, promo, atau free ongkir? Langsung chat Mimin aja ya!"
            : "Hai Kak! 👋 Ada yang mau ditanyain soal 99Foods? Mulai dari jadwal PO berikutnya, promo, sampai free ongkir maks. {$kmLabel} km, tanya Mimin langsung aja ya!";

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
        $lines[] = "4. KETENTUAN FREE ONGKIR & PENGANTARAN (MAKSIMAL {$kmLabel} KM):";
        $lines[] = "- Jarak maksimal free ongkir: {$kmLabel} km dari Dapur 99Foods.";
        $lines[] = '- '.$settings['free_ongkir_note'];
        $lines[] = "- Jika jarak di atas {$kmLabel} km: ongkir akan dikonfirmasi langsung oleh admin via WhatsApp sesuai jarak, atau pelanggan bisa memilih Pickup Sendiri. (Website TIDAK menghitung tarif ongkir otomatis saat checkout.)";

        $lines[] = '';
        $lines[] = '5. KEBIJAKAN LAYANAN & BATASAN TOKO:';
        $lines[] = '- Pemesanan online lewat website (/preorder) khusus sistem Pre-Order (PO). Jika pelanggan ingin beli langsung hari ini / cek stok ready tanpa PO, arahkan untuk chat WhatsApp Admin atau datang ke lokasi / pantau kloter PO berikutnya.';
        $lines[] = '- Pembayaran QRIS (99 FOODS QR) bisa dibayar lewat semua m-banking & e-wallet (BCA, BRI, Mandiri, GoPay, OVO, DANA, ShopeePay, dll.) lalu unggah bukti bayar; tersedia juga COD tunai saat diterima.';
        $lines[] = '- Saat ini belum tersedia pemesanan melalui GoFood, GrabFood, atau ShopeeFood, dan belum melayani pengiriman luar kota lewat ekspedisi.';
        $lines[] = '- Untuk pesanan jumlah besar/katering, request khusus di luar katalog, atau ubah/batal pesanan setelah checkout, arahkan untuk menghubungi admin 99Foods.';

        $lines[] = '';
        $lines[] = '6. DAFTAR PROMO 99FOODS:';
        foreach ($settings['general_promos'] as $promo) {
            $badge = $promo['badge'] ? "[{$promo['badge']}] " : '';
            $lines[] = "- {$badge}{$promo['title']}: {$promo['detail']}";
        }

        if ($snapshot['menus'] !== []) {
            $lines[] = '';
            $lines[] = '7. MENU PRE-ORDER AKTIF SAAT INI:';
            foreach ($snapshot['menus'] as $menu) {
                $harga = 'Rp'.number_format((float) $menu->harga_jual, 0, ',', '.');
                $desc = $menu->deskripsi ? " — {$menu->deskripsi}" : '';
                $lines[] = "- {$menu->nama} ({$menu->kategori}): {$harga}{$desc}";
            }
        }

        $igInfo = $this->parseInstagram($settings['instagram_handle'] ?? '');
        $lines[] = '';
        $lines[] = '8. KONTAK & MEDIA SOSIAL 99FOODS:';
        if ($settings['whatsapp_admin'] !== '') {
            $lines[] = "- Nomor WhatsApp Admin 99Foods: {$settings['whatsapp_admin']}";
        } else {
            $lines[] = '- Nomor WhatsApp Admin 99Foods: belum dicantumkan (cukup arahkan "chat admin 99Foods", JANGAN mengarang nomor WA).';
        }
        if ($igInfo !== null) {
            $lines[] = "- Instagram resmi 99Foods: {$igInfo['handle']} ({$igInfo['url']})";
        } else {
            $lines[] = '- Instagram resmi 99Foods: belum dicantumkan (JANGAN mengarang username Instagram).';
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
        $waText = $settings['whatsapp_admin'] !== ''
            ? "WhatsApp admin di **{$settings['whatsapp_admin']}**"
            : 'admin 99Foods via WhatsApp';
        $igInfo = $this->parseInstagram($settings['instagram_handle'] ?? '');

        // 0. Instagram / media sosial / kontak / nomor WA
        if (preg_match('/instagram|\big\b|sosmed|media\s*sosial|akun\s*99|kontak|hubungi|nomor\s*wa|no\s*wa|whatsapp/u', $q)
            && !preg_match('/cara\s*(pesan|pesen|order)/u', $q)
            && !preg_match('/(beli|pesan|pesen|order)\s*(langsung|sekarang|hari ini|dadakan)|tanpa\s*po|gak\s*po|nggak\s*po|ga\s*po|bukan\s*po|non[\s-]?po/u', $q)) {
            $contactLines = [];
            if ($igInfo !== null) {
                $contactLines[] = "• **Instagram:** {$igInfo['handle']} ({$igInfo['url']})";
            }
            if ($settings['whatsapp_admin'] !== '') {
                $contactLines[] = "• **WhatsApp Admin:** {$settings['whatsapp_admin']}";
            }

            if ($contactLines !== []) {
                return "Ini dia kontak & sosial media resmi 99Foods ya Kak! 📱\n"
                    .implode("\n", $contactLines)
                    ."\n\nBoleh banget di-follow atau langsung chat kalau ada yang mau ditanyain ya Kak!";
            }

            return "Saat ini info Instagram dan nomor WhatsApp admin belum dicantumkan di pengaturan toko nih Kak 🙏 Nanti begitu diisi sama owner, Mimin langsung infoin di sini ya!";
        }

        // 1. Pesan langsung / non-PO / stok ready hari ini
        if (preg_match('/(beli|pesan|pesen|order)\s*(langsung|sekarang|hari ini|dadakan)|tanpa\s*po|gak\s*po|nggak\s*po|ga\s*po|bukan\s*po|non[\s-]?po|ready\s*hari\s*ini|dine\s*in/u', $q)) {
            $poNote = $isOpen && $batch
                ? " Kebetulan kloter **{$batch->judul}** lagi buka juga nih kalau Kakak mau sekalian ikut PO."
                : '';

            return "Wah maaf banget Kak, kalau pesan lewat website memang khusus sistem Pre-Order (PO) dulu nih 🙏\n\n"
                ."Kalau Kakak mau cek apakah ada stok ready hari ini atau beli langsung di lokasi, boleh banget langsung chat {$waText} ya Kak biar langsung dicekin!{$poNote}";
        }

        // 2. Layanan tidak tersedia / khusus (ojol, luar kota, katering, ubah/batal)
        if (preg_match('/gofood|grabfood|shopeefood|ojol|luar\s*kota|ekspedisi|jne|jnt|sicepat|katering|catering|ubah\s*pesanan|ganti\s*pesanan|batal|cancel/u', $q)) {
            return "Maaf ya Kak, untuk layanan itu saat ini belum tersedia di website 99Foods 🙏\n\n"
                ."Pemesanan online kita khusus lewat halaman Pre-Order (`/preorder`). Kalau Kakak butuh bantuan khusus atau mau tanya langsung, boleh banget hubungi {$waText} ya Kak!";
        }

        // 3. Free ongkir / ongkir / jarak / antar
        if (preg_match('/ongkir|gratis\s*antar|jarak|1[.,]5|delivery|kirim|antar|\b\d+\s*km\b/u', $q)
            && !preg_match('/cara\s*(pesan|pesen|order)/u', $q)) {
            return "Free ongkir di 99Foods berlaku sampai jarak maksimal **{$kmLabel} km** dari Dapur 99Foods ya Kak! 🚚\n"
                ."{$settings['free_ongkir_note']}\n\n"
                ."Kalau rumah Kakak di atas {$kmLabel} km, tenang aja — ongkirnya nanti dikonfirmasi langsung sama admin via WhatsApp sesuai jarak, atau Kakak juga bisa pilih **Pickup Sendiri** pas checkout.";
        }

        // 4. Promo pas PO dibuka
        if (preg_match('/promo.*(po|buka|dibuka|kloter|open)|(po|buka|dibuka).*(promo|diskon|bonus|gratis)/u', $q)) {
            $statusNote = $isOpen && $batch
                ? "\n\nKebetulan kloter **{$batch->judul}** lagi buka sekarang nih Kak, langsung aja ikut sebelum ditutup!"
                : "\n\nPantau terus halaman Pre-Order ya Kak biar pas kloter berikutnya buka gak ketinggalan promonya!";

            return "Ini promo spesial pas PO 99Foods dibuka ya Kak 🎉\n{$settings['po_open_promo']}{$statusNote}";
        }

        // 5. Semua promo 99Foods
        if (preg_match('/promo|diskon|voucher|potongan|bonus|hemat|paket/u', $q)) {
            $items = [];
            foreach ($settings['general_promos'] as $idx => $promo) {
                $num = $idx + 1;
                $items[] = "{$num}. **{$promo['title']}** — {$promo['detail']}";
            }

            return "Ini daftar promo 99Foods yang lagi jalan sekarang Kak ✨\n"
                .implode("\n", $items)
                ."\n\nPlus pas PO buka ada juga: {$settings['po_open_promo']}";
        }

        // 6. Kapan tanggal PO dibuka / jadwal / ready / tutup
        if (preg_match('/kapan|tanggal|jadwal|buka|dibuka|tutup|ready|kloter|open\s*po/u', $q)) {
            if ($batch && $isOpen) {
                $closeLine = $batch->tutup_order_at
                    ? "\n• **Batas tutup order:** ".$this->formatDateTimeId($batch->tutup_order_at)
                    : '';
                $noteLine = $batch->catatan ? "\n• **Catatan:** {$batch->catatan}" : '';

                return "Kabar baik Kak, PO lagi buka sekarang! 🎉\n"
                    ."• **Kloter:** {$batch->judul}\n"
                    .'• **Jadwal ready & pengantaran:** '.$this->formatBatchWindow($batch)
                    .$closeLine
                    .$noteLine
                    ."\n\nYuk langsung pilih menunya di halaman Pre-Order sebelum tutup ya Kak!";
            }

            if ($batch) {
                return "Untuk kloter **{$batch->judul}** batas ordernya udah tutup nih Kak 🙏\n"
                    .'Jadwal ready kloter ini di '.$this->formatBatchWindow($batch)
                    .". Nantikan pembukaan kloter PO berikutnya di halaman Pre-Order 99Foods ya Kak!";
            }

            return "Saat ini belum ada kloter PO yang lagi buka nih Kak 🙏 Pantau terus halaman Pre-Order 99Foods buat info pembukaan kloter berikutnya ya, atau boleh chat {$waText} kalau mau tanya stok ready hari ini!";
        }

        // 7. Cara pesan / bayar / QRIS / COD
        if (preg_match('/cara|pesan|pesen|order|beli|bayar|qris|cod|checkout|pickup|transfer|dana|ovo|gopay|shopeepay/u', $q)) {
            return "Gampang banget Kak cara pesan di 99Foods:\n"
                ."1. Buka halaman **Pre-Order** (`/preorder`), pilih menu & jumlah porsinya.\n"
                ."2. Klik **Lanjut Pre-Order**, pilih **Diantar (Delivery)** *(free ongkir maks. {$kmLabel} km)* atau **Pickup Sendiri**.\n"
                ."3. Kalau diantar, klik **Bagikan Lokasi GPS Saya** atau tempel link Google Maps + patokan rumah.\n"
                ."4. Isi nama & nomor WhatsApp aktif.\n"
                ."5. Pilih bayar lewat **QRIS (99 FOODS QR)** (bisa semua m-banking & e-wallet, lalu unggah bukti bayar) atau **COD** tunai pas diterima.\n\n"
                ."Beres deh, nanti langsung dapat halaman status pesanan real-time!";
        }

        // 8. Menu & harga
        if (preg_match('/menu|harga|jual|dimsum|cireng|minuman|kopi|teh|makanan|99foods|99\s*foods/u', $q)) {
            if ($snapshot['menus'] !== []) {
                $menuLines = array_map(function ($m) {
                    $harga = 'Rp'.number_format((float) $m->harga_jual, 0, ',', '.');

                    return "• **{$m->nama}** ({$m->kategori}) — {$harga}";
                }, array_slice($snapshot['menus'], 0, 8));

                return "Ini menu Pre-Order 99Foods yang tersedia sekarang Kak 🥟\n"
                    .implode("\n", $menuLines)
                    ."\n\nKalau mau lihat detail atau langsung pesan, tinggal buka halaman Pre-Order aja ya Kak!";
            }
        }

        // 9. Sapaan ringan / ucapan terima kasih
        if (preg_match('/^(halo|hai|hi|hello|pagi|siang|sore|malam|permisi|kak|min|mimin|ass?alam|makasih|terima\s*kasih|thanks|ok|oke|siap|mantap)\b/u', $q)) {
            $statusLine = $batch && $isOpen
                ? "Kebetulan kloter **{$batch->judul}** lagi buka sekarang nih (Ready: ".$this->formatBatchWindow($batch).').'
                : 'Saat ini belum ada kloter PO yang buka, tapi Kakak tetap bisa tanya-tanya dulu.';

            return "Hai Kak! 👋 {$statusLine} Mau tanya soal menu, cara pesan, jadwal PO, promo, atau free ongkir maks. {$kmLabel} km? Chat Mimin aja langsung ya!";
        }

        // 10. Di luar konteks 99Foods (Hard Refusal santai ala penjual)
        return "Waduh maaf banget Kak, Mimin cuma bisa bantu info seputar 99Foods aja nih (menu, jadwal PO, cara pesan, promo, sama ongkir) 😅 Ada yang mau ditanyain soal 99Foods?";
    }

    private function suggestCta(string $message, array $snapshot): ?array
    {
        $q = mb_strtolower($message);
        $waAdmin = $snapshot['settings']['whatsapp_admin'] ?? '';
        $igInfo = $this->parseInstagram($snapshot['settings']['instagram_handle'] ?? '');
        $maxKm = (float) ($snapshot['settings']['free_ongkir_max_km'] ?? 1.5);

        // Jika tanya Instagram / IG / sosmed -> tawarkan tombol langsung ke profil IG
        if ($igInfo !== null && preg_match('/instagram|\big\b|sosmed|media\s*sosial|akun\s*99/u', $q)) {
            return [
                'label' => "Buka Instagram {$igInfo['handle']}",
                'href' => $igInfo['url'],
            ];
        }

        $exceedsFreeOngkirKm = false;
        if (preg_match('/(\d+(?:[.,]\d+)?)\s*km\b/u', $q, $kmMatch)) {
            $askedKm = (float) str_replace(',', '.', $kmMatch[1]);
            $exceedsFreeOngkirKm = $askedKm > $maxKm;
        }

        // Jika tanya beli langsung / non-PO / jarak di atas free ongkir / layanan khusus -> tawarkan tombol WA Admin jika tersedia
        if ($waAdmin !== '' && ($exceedsFreeOngkirKm || preg_match('/(beli|pesan|pesen|order)\s*(langsung|sekarang|hari ini|dadakan)|tanpa\s*po|gak\s*po|nggak\s*po|ga\s*po|bukan\s*po|non[\s-]?po|ready\s*hari\s*ini|katering|catering|ubah\s*pesanan|batal|cancel|admin|whatsapp|\bwa\b/u', $q))) {
            $waUrl = $this->buildWhatsAppUrl($waAdmin, 'Halo admin 99Foods, saya mau tanya info stok / pesanan ya.');
            if ($waUrl !== null) {
                return [
                    'label' => 'Chat WhatsApp Admin',
                    'href' => $waUrl,
                ];
            }
        }

        if (!$snapshot['is_open']) {
            return null;
        }

        if (preg_match('/cara|pesan|pesen|order|kapan|jadwal|buka|promo|menu|ongkir/u', $q)) {
            return [
                'label' => 'Buka Halaman Pre-Order',
                'to' => '/preorder',
            ];
        }

        return null;
    }

    private function buildWhatsAppUrl(string $rawPhone, string $text): ?string
    {
        $digits = preg_replace('/\D+/', '', $rawPhone);
        if (!$digits || strlen($digits) < 8) {
            return null;
        }
        if (str_starts_with($digits, '0')) {
            $digits = '62'.substr($digits, 1);
        } elseif (!str_starts_with($digits, '62')) {
            $digits = '62'.$digits;
        }

        return 'https://wa.me/'.$digits.'?text='.rawurlencode($text);
    }

    /**
     * Normalisasi input Instagram (@username, username, atau URL instagram.com/username).
     *
     * @return array{handle: string, url: string}|null
     */
    private function parseInstagram(string $raw): ?array
    {
        $clean = trim($raw);
        if ($clean === '') {
            return null;
        }

        if (preg_match('~instagram\.com/([A-Za-z0-9._]+)~i', $clean, $m)) {
            $username = trim(ltrim($m[1], '@'), '.');
            if (in_array(strtolower($username), ['p', 'reel', 'reels', 'stories', 'explore', 'tv'], true)) {
                return null;
            }
        } else {
            $username = trim(preg_replace('/[^A-Za-z0-9._]/', '', ltrim($clean, '@')), '.');
        }

        if (!$username || strlen($username) > 60) {
            return null;
        }

        return [
            'handle' => '@'.$username,
            'url' => 'https://instagram.com/'.$username,
        ];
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
