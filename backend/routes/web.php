<?php

use App\Http\Controllers\PosController;
use App\Http\Middleware\OwnerOnly;
use Illuminate\Support\Facades\Route;

Route::get('/api/csrf', [PosController::class, 'csrf']);
Route::get('/api/me', [PosController::class, 'me']);
Route::post('/api/login', [PosController::class, 'login'])->middleware('throttle:5,1');
Route::middleware('auth')->prefix('api')->group(function () {
    Route::post('/logout', [PosController::class, 'logout']);
    Route::middleware(OwnerOnly::class)->group(function () {
        Route::post('/query', [PosController::class, 'query']);
        Route::post('/rpc/{name}', [PosController::class, 'rpc']);
        Route::post('/upload', [PosController::class, 'upload']);
        Route::post('/avatar', [PosController::class, 'avatar']);
    });
});
