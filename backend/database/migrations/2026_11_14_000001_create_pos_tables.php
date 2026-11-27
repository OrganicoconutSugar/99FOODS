<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('menu', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->string('nama'); $t->string('kategori')->default('Dimsum');
            $t->decimal('harga_jual', 12, 2)->default(0); $t->decimal('hpp', 12, 2)->default(0);
            $t->unsignedInteger('stok_menu')->nullable(); $t->boolean('aktif')->default(true);
            $t->text('gambar_url')->nullable(); $t->timestamps();
        });
        Schema::create('bahan_baku', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->string('nama'); $t->string('satuan')->default('pcs');
            $t->decimal('stok', 12, 3)->default(0); $t->decimal('stok_minimum', 12, 3)->default(0);
            $t->decimal('harga_per_satuan', 12, 2)->default(0); $t->timestamps();
        });
        Schema::create('pembelian_bahan', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->uuid('bahan_id')->nullable(); $t->string('nama_bahan');
            $t->decimal('jumlah', 12, 3); $t->string('satuan'); $t->decimal('harga_per_satuan', 12, 2);
            $t->decimal('total', 12, 2); $t->date('tanggal'); $t->text('catatan')->nullable(); $t->timestamps();
        });
        Schema::create('pengeluaran_operasional', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->string('keterangan'); $t->string('kategori')->default('Operasional');
            $t->decimal('jumlah', 12, 2); $t->date('tanggal'); $t->text('catatan')->nullable(); $t->timestamps();
        });
        Schema::create('transaksi', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->uuid('request_id')->nullable()->unique(); $t->string('kode')->unique();
            $t->date('tanggal'); $t->string('channel'); $t->string('nama_customer')->nullable(); $t->text('catatan')->nullable();
            $t->decimal('total_omset', 12, 2); $t->decimal('total_modal', 12, 2); $t->decimal('total_untung', 12, 2);
            $t->string('payment_status'); $t->string('order_status'); $t->timestamp('payment_confirmed_at')->nullable();
            $t->string('payment_reference')->nullable(); $t->timestamp('canceled_at')->nullable(); $t->text('cancel_reason')->nullable();
            $t->timestamp('refunded_at')->nullable(); $t->text('refund_reason')->nullable();
            $t->boolean('stock_restore_requested')->default(false); $t->timestamps();
            $t->index(['payment_status', 'order_status', 'created_at']);
        });
        Schema::create('transaksi_detail', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->foreignUuid('transaksi_id')->constrained('transaksi');
            $t->uuid('menu_id')->nullable(); $t->string('nama_menu'); $t->unsignedInteger('jumlah_porsi');
            $t->decimal('harga_jual', 12, 2); $t->decimal('hpp', 12, 2);
            $t->decimal('subtotal_omset', 12, 2); $t->decimal('subtotal_modal', 12, 2); $t->timestamps();
        });
        Schema::create('transaksi_events', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->foreignUuid('transaksi_id')->constrained('transaksi');
            $t->string('event_type'); $t->string('from_status')->nullable(); $t->string('to_status')->nullable();
            $t->text('reason')->nullable(); $t->uuid('actor_id')->nullable(); $t->timestamps();
        });
        Schema::create('resep', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->foreignUuid('menu_id')->constrained('menu');
            $t->string('nama_bahan'); $t->decimal('jumlah', 12, 3); $t->string('satuan');
            $t->decimal('harga_per_satuan', 12, 2); $t->timestamps();
        });
        Schema::create('riwayat_harga_bahan', function (Blueprint $t) {
            $t->uuid('id')->primary(); $t->uuid('bahan_id'); $t->decimal('harga_per_satuan', 12, 2);
            $t->date('tanggal'); $t->timestamps();
        });
        Schema::table('users', function (Blueprint $t) { $t->text('avatar_url')->nullable(); });
    }
    public function down(): void
    {
        foreach (['riwayat_harga_bahan','resep','transaksi_events','transaksi_detail','transaksi','pengeluaran_operasional','pembelian_bahan','bahan_baku','menu'] as $table) Schema::dropIfExists($table);
        Schema::table('users', function (Blueprint $t) { $t->dropColumn('avatar_url'); });
    }
};
