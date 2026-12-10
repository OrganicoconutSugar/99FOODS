<?php

use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\PosController;
use App\Http\Controllers\PreorderController;
use App\Http\Middleware\OwnerOnly;
use Illuminate\Support\Facades\Route;

Route::get('/api/csrf', [PosController::class, 'csrf']);
Route::get('/api/me', [PosController::class, 'me']);
Route::post('/api/login', [PosController::class, 'login'])->middleware('throttle:5,1');

// Public Pre-Order API (tanpa login untuk pelanggan)
Route::prefix('api/public/preorder')->group(function () {
    Route::get('/active', [PreorderController::class, 'active'])->middleware('throttle:60,1');
    Route::post('/orders', [PreorderController::class, 'storePublicOrder'])->middleware('throttle:20,1');
    Route::get('/orders/{trackingToken}', [PreorderController::class, 'showPublicOrder'])->middleware('throttle:120,1');
    Route::post('/orders/{trackingToken}/proof', [PreorderController::class, 'uploadProof'])->middleware('throttle:15,1');
    Route::delete('/orders/{trackingToken}/proof', [PreorderController::class, 'deleteProof'])->middleware('throttle:15,1');
});

// Public Chatbot API (khusus Landing Page & Pre-Order, tanpa login)
Route::prefix('api/public/chatbot')->group(function () {
    Route::get('/meta', [ChatbotController::class, 'meta'])->middleware('throttle:60,1');
    Route::post('/message', [ChatbotController::class, 'message'])->middleware('throttle:30,1');
});

Route::middleware('auth')->prefix('api')->group(function () {
    Route::post('/logout', [PosController::class, 'logout']);
    Route::middleware(OwnerOnly::class)->group(function () {
        Route::post('/query', [PosController::class, 'query']);
        Route::post('/rpc/{name}', [PosController::class, 'rpc']);
        Route::post('/upload', [PosController::class, 'upload']);
        Route::post('/avatar', [PosController::class, 'avatar']);

        Route::prefix('preorder')->group(function () {
            Route::get('/batches', [PreorderController::class, 'listBatches']);
            Route::post('/batches', [PreorderController::class, 'createBatch']);
            Route::post('/batches/{id}', [PreorderController::class, 'updateBatch']);
            Route::post('/batches/{id}/archive', [PreorderController::class, 'archiveBatch']);
            Route::delete('/batches/{id}', [PreorderController::class, 'deleteBatch']);
            Route::get('/histories', [PreorderController::class, 'listHistories']);
            Route::delete('/histories/{id}', [PreorderController::class, 'deleteHistory']);
            Route::get('/orders', [PreorderController::class, 'listOrders']);
            Route::post('/orders/{id}/confirm-payment', [PreorderController::class, 'confirmPayment']);
            Route::post('/orders/{id}/status', [PreorderController::class, 'updateStatus']);
            Route::post('/orders/{id}/cancel', [PreorderController::class, 'cancelOrder']);
            Route::get('/menus', [PreorderController::class, 'listMenus']);
            Route::post('/menus', [PreorderController::class, 'createMenu']);
            Route::post('/menus/upload', [PreorderController::class, 'uploadMenuImage']);
            Route::post('/menus/import', [PreorderController::class, 'importFromPosMenu']);
            Route::post('/menus/{id}', [PreorderController::class, 'updateMenu']);
            Route::delete('/menus/{id}', [PreorderController::class, 'deleteMenu']);
            Route::get('/chatbot-settings', [ChatbotController::class, 'getSettings']);
            Route::post('/chatbot-settings', [ChatbotController::class, 'updateSettings']);
        });
    });
});
