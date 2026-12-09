<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('chatbot_settings', function (Blueprint $t) {
            $t->string('id', 32)->primary();
            $t->decimal('free_ongkir_max_km', 5, 2)->default(1.50);
            $t->text('free_ongkir_note')->nullable();
            $t->text('po_open_promo')->nullable();
            $t->json('general_promos')->nullable();
            $t->string('whatsapp_admin', 30)->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('chatbot_settings');
    }
};
