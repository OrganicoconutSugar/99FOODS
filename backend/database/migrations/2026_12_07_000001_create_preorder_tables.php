<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('preorder_batches', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('judul');
            $t->timestamp('ready_mulai');
            $t->timestamp('ready_selesai');
            $t->timestamp('tutup_order_at')->nullable();
            $t->text('catatan')->nullable();
            $t->boolean('aktif')->default(true);
            $t->timestamps();
            $t->index(['aktif', 'ready_mulai']);
        });

        Schema::create('preorder_orders', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('request_id')->unique();
            $t->foreignUuid('batch_id')->constrained('preorder_batches');
            $t->string('kode')->unique();
            $t->string('kode_singkat', 24);
            $t->string('tracking_token', 64)->unique();
            $t->string('nama_customer');
            $t->string('no_whatsapp', 30);
            $t->string('metode_pengambilan', 20)->default('delivery'); // delivery | pickup
            $t->string('metode_pembayaran', 20); // COD | QRIS
            $t->text('catatan')->nullable();
            $t->decimal('total_omset', 12, 2);
            $t->decimal('total_modal', 12, 2);
            $t->decimal('total_untung', 12, 2);
            $t->string('payment_status', 30); // belum_bayar | menunggu_verifikasi | lunas | dibatalkan
            $t->string('order_status', 30);   // menunggu_pembayaran | terkonfirmasi | diproses | siap | selesai | dibatalkan
            $t->text('bukti_bayar_url')->nullable();
            $t->timestamp('bukti_uploaded_at')->nullable();
            $t->string('payment_reference')->nullable();
            $t->timestamp('payment_confirmed_at')->nullable();
            $t->text('cancel_reason')->nullable();
            $t->timestamp('canceled_at')->nullable();
            $t->uuid('transaksi_id')->nullable()->unique();
            $t->timestamps();
            $t->index(['batch_id', 'order_status', 'created_at']);
            $t->index(['batch_id', 'kode_singkat']);
        });

        Schema::create('preorder_order_items', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignUuid('order_id')->constrained('preorder_orders')->cascadeOnDelete();
            $t->uuid('menu_id')->nullable();
            $t->string('nama_menu');
            $t->unsignedInteger('jumlah_porsi');
            $t->decimal('harga_jual', 12, 2);
            $t->decimal('hpp', 12, 2);
            $t->decimal('subtotal_omset', 12, 2);
            $t->decimal('subtotal_modal', 12, 2);
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('preorder_order_items');
        Schema::dropIfExists('preorder_orders');
        Schema::dropIfExists('preorder_batches');
    }
};
