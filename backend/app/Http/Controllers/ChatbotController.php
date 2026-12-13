<?php

namespace App\Http\Controllers;

use App\Services\ChatbotService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChatbotController extends Controller
{
    public function __construct(private readonly ChatbotService $chatbot) {}

    /**
     * GET /api/public/chatbot/meta
     * Info awal widget chatbot (greeting, quick topics, status PO, CSRF token).
     */
    public function meta(Request $request): JsonResponse
    {
        return response()->json([
            ...$this->chatbot->getPublicMeta(),
            'csrf_token' => $request->session()->token(),
        ]);
    }

    /**
     * POST /api/public/chatbot/message
     * Menjawab pertanyaan pelanggan menggunakan Laravel AI SDK + fallback database live.
     */
    public function message(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:400'],
            'history' => ['nullable', 'array', 'max:8'],
            'history.*.role' => ['required_with:history', 'string', 'in:user,assistant'],
            'history.*.content' => ['required_with:history', 'string', 'max:600'],
        ]);

        $result = $this->chatbot->reply(
            message: $validated['message'],
            history: $validated['history'] ?? [],
        );

        return response()->json($result);
    }

    /**
     * GET /api/preorder/chatbot-settings (Owner only)
     */
    public function getSettings(): JsonResponse
    {
        return response()->json([
            'data' => $this->chatbot->getSettings(),
            'ai_provider' => $this->chatbot->resolveActiveProvider(),
        ]);
    }

    /**
     * POST /api/preorder/chatbot-settings (Owner only)
     */
    public function updateSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'free_ongkir_max_km' => ['required', 'numeric', 'min:0.1', 'max:50'],
            'free_ongkir_note' => ['required', 'string', 'max:500'],
            'po_open_promo' => ['required', 'string', 'max:600'],
            'whatsapp_admin' => ['nullable', 'string', 'max:30'],
            'instagram_handle' => ['nullable', 'string', 'max:80'],
            'general_promos' => ['required', 'array', 'min:1', 'max:10'],
            'general_promos.*.title' => ['required', 'string', 'max:80'],
            'general_promos.*.badge' => ['nullable', 'string', 'max:20'],
            'general_promos.*.detail' => ['required', 'string', 'max:300'],
        ]);

        $saved = $this->chatbot->saveSettings($validated);

        return response()->json([
            'data' => $saved,
            'ai_provider' => $this->chatbot->resolveActiveProvider(),
        ]);
    }
}
