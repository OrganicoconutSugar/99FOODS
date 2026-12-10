<?php

namespace App\Providers;

use Illuminate\Filesystem\LocalFilesystemAdapter as LaravelLocalFilesystemAdapter;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\ServiceProvider;
use League\Flysystem\Filesystem;
use League\Flysystem\Local\LocalFilesystemAdapter;
use League\Flysystem\PathPrefixing\PathPrefixedAdapter;
use League\Flysystem\ReadOnly\ReadOnlyFilesystemAdapter;
use League\Flysystem\UnixVisibility\PortableVisibilityConverter;
use League\Flysystem\Visibility;
use League\MimeTypeDetection\ExtensionMimeTypeDetector;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Shared hosting (mis. ArenHost ea-php83) dapat tidak mengaktifkan ext-fileinfo.
        // Tanpa override ini, LocalFilesystemAdapter langsung memanggil `new finfo()` dan crash 500.
        if (!class_exists(\finfo::class)) {
            Storage::extend('local', function ($app, array $config) {
                $visibility = PortableVisibilityConverter::fromArray(
                    $config['permissions'] ?? [],
                    $config['directory_visibility'] ?? $config['visibility'] ?? Visibility::PRIVATE
                );

                $links = ($config['links'] ?? null) === 'skip'
                    ? LocalFilesystemAdapter::SKIP_LINKS
                    : LocalFilesystemAdapter::DISALLOW_LINKS;

                $adapter = new LocalFilesystemAdapter(
                    location: $config['root'],
                    visibility: $visibility,
                    writeFlags: $config['lock'] ?? LOCK_EX,
                    linkHandling: $links,
                    mimeTypeDetector: new ExtensionMimeTypeDetector(),
                );

                $flysystemAdapter = $adapter;
                if ($config['read-only'] ?? false) {
                    $flysystemAdapter = new ReadOnlyFilesystemAdapter($flysystemAdapter);
                }
                if (!empty($config['prefix'])) {
                    $flysystemAdapter = new PathPrefixedAdapter($flysystemAdapter, $config['prefix']);
                }

                $flysystem = new Filesystem($flysystemAdapter, Arr::only($config, [
                    'directory_visibility',
                    'disable_asserts',
                    'retain_visibility',
                    'temporary_url',
                    'url',
                    'visibility',
                ]));

                return (new LaravelLocalFilesystemAdapter($flysystem, $adapter, $config))
                    ->shouldServeSignedUrls(
                        $config['serve'] ?? false,
                        fn () => $app['url'],
                    );
            });
        }
    }
}
