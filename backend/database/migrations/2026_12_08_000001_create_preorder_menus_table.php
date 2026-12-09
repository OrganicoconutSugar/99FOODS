<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('preorder_menus', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('source_menu_id')->nullable()->index();
            $t->string('nama');
            $t->string('kategori')->default('Pre-Order');
            $t->decimal('harga_jual', 12, 2)->default(0);
            $t->decimal('hpp', 12, 2)->default(0);
            $t->text('deskripsi')->nullable();
            $t->text('gambar_url')->nullable();
            $t->boolean('aktif')->default(true);
            $t->timestamps();
            $t->index(['aktif', 'kategori', 'nama']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('preorder_menus');
    }
};
