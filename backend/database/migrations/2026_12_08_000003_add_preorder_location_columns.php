<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('preorder_orders', function (Blueprint $t) {
            $t->decimal('lokasi_lat', 10, 7)->nullable()->after('metode_pengambilan');
            $t->decimal('lokasi_lng', 10, 7)->nullable()->after('lokasi_lat');
            $t->text('lokasi_maps_url')->nullable()->after('lokasi_lng');
            $t->string('lokasi_patokan', 255)->nullable()->after('lokasi_maps_url');
        });
    }

    public function down(): void
    {
        Schema::table('preorder_orders', function (Blueprint $t) {
            $t->dropColumn(['lokasi_lat', 'lokasi_lng', 'lokasi_maps_url', 'lokasi_patokan']);
        });
    }
};
