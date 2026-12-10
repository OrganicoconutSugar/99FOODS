<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ImageUploadService
{
    private const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
    private const MAX_DIMENSION = 10000;

    private const ALLOWED_IMAGE_TYPES = [
        IMAGETYPE_JPEG => 'jpg',
        IMAGETYPE_PNG => 'png',
        IMAGETYPE_WEBP => 'webp',
    ];

    /**
     * Validasi gambar secara binary menggunakan getimagesize() (inti PHP, tidak butuh ext-fileinfo)
     * lalu simpan ke disk public dengan nama UUID dan ekstensi kanonik.
     *
     * @return array{path: string, url: string}
     */
    public function storePublicImage(?UploadedFile $file, string $directory): array
    {
        if (!$file || !$file->isValid()) {
            throw ValidationException::withMessages([
                'file' => 'File foto tidak valid atau gagal diunggah.',
            ]);
        }

        $size = $file->getSize();
        if ($size === false || $size <= 0 || $size > self::MAX_BYTES) {
            throw ValidationException::withMessages([
                'file' => 'Ukuran foto maksimal 2 MB.',
            ]);
        }

        $realPath = $file->getRealPath();
        if (!is_string($realPath) || $realPath === '' || !is_readable($realPath)) {
            throw ValidationException::withMessages([
                'file' => 'File foto tidak dapat dibaca oleh server.',
            ]);
        }

        $info = @getimagesize($realPath);
        if (!is_array($info) || !isset($info[0], $info[1], $info[2])) {
            throw ValidationException::withMessages([
                'file' => 'Format foto harus JPG, PNG, atau WEBP yang valid.',
            ]);
        }

        $width = (int) $info[0];
        $height = (int) $info[1];
        $type = (int) $info[2];

        if (!isset(self::ALLOWED_IMAGE_TYPES[$type])) {
            throw ValidationException::withMessages([
                'file' => 'Format foto harus JPG, PNG, atau WEBP yang valid.',
            ]);
        }

        if ($width < 1 || $height < 1 || $width > self::MAX_DIMENSION || $height > self::MAX_DIMENSION) {
            throw ValidationException::withMessages([
                'file' => 'Dimensi gambar tidak didukung.',
            ]);
        }

        $contents = @file_get_contents($realPath);
        if (!is_string($contents) || $contents === '') {
            throw ValidationException::withMessages([
                'file' => 'Gagal membaca isi file foto.',
            ]);
        }

        $ext = self::ALLOWED_IMAGE_TYPES[$type];
        $cleanDir = trim($directory, '/');
        $path = ($cleanDir !== '' ? $cleanDir.'/' : '').Str::uuid().'.'.$ext;

        $written = Storage::disk('public')->put($path, $contents, ['visibility' => 'public']);
        if (!$written) {
            throw ValidationException::withMessages([
                'file' => 'Gagal menyimpan file foto ke server.',
            ]);
        }

        return [
            'path' => $path,
            'url' => '/storage/'.ltrim($path, '/'),
        ];
    }
}
