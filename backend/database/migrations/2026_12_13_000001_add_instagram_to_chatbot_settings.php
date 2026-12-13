<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        if (Schema::hasTable('chatbot_settings') && !Schema::hasColumn('chatbot_settings', 'instagram_handle')) {
            Schema::table('chatbot_settings', function (Blueprint $t) {
                $t->string('instagram_handle', 80)->nullable()->after('whatsapp_admin');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('chatbot_settings') && Schema::hasColumn('chatbot_settings', 'instagram_handle')) {
            Schema::table('chatbot_settings', function (Blueprint $t) {
                $t->dropColumn('instagram_handle');
            });
        }
    }
};
