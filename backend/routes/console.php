<?php

use App\Services\PreorderService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('preorder:purge-expired', function (PreorderService $service) {
    $result = $service->purgeExpiredBatches(true);
    $this->info("Auto-purge Pre-Order selesai: {$result['batches']} kloter diarsipkan, {$result['orders']} pesanan, {$result['proofs']} bukti transfer, {$result['histories_purged']} history >1 bulan dibersihkan.");
})->purpose('Arsipkan & hapus otomatis pesanan PO melewati 23:59 WIB serta bersihkan history PO >1 bulan');
