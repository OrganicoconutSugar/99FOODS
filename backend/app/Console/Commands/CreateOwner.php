<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

class CreateOwner extends Command
{
    protected $signature = 'pos:owner';
    protected $description = 'Create or reset the 99Foods owner using a hidden password prompt';

    public function handle(): int
    {
        $email = config('pos.owner_email');
        $this->info("Owner: {$email}");
        $password = $this->secret('Password baru (minimal 12 karakter)');
        if (!is_string($password) || strlen($password) < 12 || $password !== $this->secret('Ulangi password')) {
            $this->error('Password tidak cocok atau terlalu pendek.'); return self::FAILURE;
        }
        User::updateOrCreate(['email' => $email], ['name' => 'Owner 99Foods', 'password' => Hash::make($password)]);
        $this->info('Akun owner siap.'); return self::SUCCESS;
    }
}
