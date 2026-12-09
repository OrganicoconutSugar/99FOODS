<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('preorder_orders', function (Blueprint $t) {
            $t->dropIndex(['batch_id', 'kode_singkat']);
            $t->unique(['batch_id', 'kode_singkat'], 'preorder_orders_batch_kode_singkat_unique');
        });
    }

    public function down(): void
    {
        Schema::table('preorder_orders', function (Blueprint $t) {
            $t->dropUnique('preorder_orders_batch_kode_singkat_unique');
            $t->index(['batch_id', 'kode_singkat']);
        });
    }
};
