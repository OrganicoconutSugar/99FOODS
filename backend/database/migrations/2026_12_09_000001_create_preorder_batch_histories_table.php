<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('preorder_batch_histories', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('batch_id')->nullable()->unique();
            $t->string('judul');
            $t->timestamp('ready_mulai')->nullable();
            $t->timestamp('ready_selesai')->nullable();
            $t->timestamp('completed_at');
            $t->timestamp('expires_at');
            $t->unsignedInteger('total_orders')->default(0);
            $t->unsignedInteger('total_porsi')->default(0);
            $t->decimal('total_omset', 12, 2)->default(0);
            $t->json('menu_breakdown');
            $t->timestamps();
            $t->index('expires_at');
            $t->index('completed_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('preorder_batch_histories');
    }
};
