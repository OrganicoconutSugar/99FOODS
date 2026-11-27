<?php

namespace App\Http\Controllers;

use App\Services\PosWorkflow;
use Illuminate\Support\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PosController extends Controller
{
    private const TABLES = [
        'menu' => ['id','nama','kategori','harga_jual','hpp','stok_menu','aktif','gambar_url','created_at','updated_at'],
        'bahan_baku' => ['id','nama','satuan','stok','stok_minimum','harga_per_satuan','created_at','updated_at'],
        'pembelian_bahan' => ['id','bahan_id','nama_bahan','jumlah','satuan','harga_per_satuan','total','tanggal','catatan','created_at','updated_at'],
        'pengeluaran_operasional' => ['id','keterangan','kategori','jumlah','tanggal','catatan','created_at','updated_at'],
        'transaksi' => ['id','request_id','kode','tanggal','channel','nama_customer','catatan','total_omset','total_modal','total_untung','payment_status','order_status','payment_confirmed_at','payment_reference','canceled_at','cancel_reason','refunded_at','refund_reason','stock_restore_requested','created_at','updated_at'],
        'transaksi_detail' => ['id','transaksi_id','menu_id','nama_menu','jumlah_porsi','harga_jual','hpp','subtotal_omset','subtotal_modal','created_at','updated_at'],
        'transaksi_events' => ['id','transaksi_id','event_type','from_status','to_status','reason','actor_id','created_at','updated_at'],
    ];
    private const WRITABLE = ['menu' => ['nama','kategori','harga_jual','hpp','stok_menu','aktif','gambar_url'],
        'pembelian_bahan' => ['bahan_id','nama_bahan','jumlah','satuan','harga_per_satuan','tanggal','catatan'],
        'pengeluaran_operasional' => ['keterangan','kategori','jumlah','tanggal','catatan']];
    private const NUMERIC = [
        'menu' => ['harga_jual','hpp','stok_menu'],
        'bahan_baku' => ['stok','stok_minimum','harga_per_satuan'],
        'pembelian_bahan' => ['jumlah','harga_per_satuan','total'],
        'pengeluaran_operasional' => ['jumlah'],
        'transaksi' => ['total_omset','total_modal','total_untung'],
        'transaksi_detail' => ['jumlah_porsi','harga_jual','hpp','subtotal_omset','subtotal_modal'],
    ];

    public function csrf(Request $request) { return response()->json(['token' => csrf_token()]); }
    public function me(Request $request) { return response()->json(['user' => $request->user() ? $this->user($request->user()) : null]); }

    private function user($user): array { return ['id' => $user->id, 'email' => $user->email, 'user_metadata' => ['avatar_url' => $user->avatar_url]]; }

    public function login(Request $request)
    {
        $credentials = $request->validate(['email' => 'required|email', 'password' => 'required|string']);
        if (!Auth::attempt($credentials)) throw ValidationException::withMessages(['email' => 'Email atau password salah']);
        if (strcasecmp($request->user()->email, config('pos.owner_email')) !== 0) {
            Auth::logout(); throw ValidationException::withMessages(['email' => 'Akses ditolak']);
        }
        $request->session()->regenerate();
        return response()->json(['user' => $this->user($request->user()), 'csrf_token' => csrf_token()]);
    }
    public function logout(Request $request)
    {
        Auth::logout(); $request->session()->invalidate(); $request->session()->regenerateToken();
        return response()->json(['ok' => true]);
    }
    public function owner(Request $request)
    {
        if (!$request->user() || strcasecmp($request->user()->email, config('pos.owner_email')) !== 0) abort(403);
        return true;
    }

    public function query(Request $request)
    {
        $table = $request->input('table'); $action = $request->input('action', 'select');
        if (!isset(self::TABLES[$table]) || !in_array($action, ['select','insert','update','delete'], true)) abort(422);
        if ($action !== 'select' && !isset(self::WRITABLE[$table])) abort(403);
        $query = DB::table($table);
        $filters = $request->input('filters', []);
        if (!is_array($filters) || count($filters) > 15) abort(422);
        foreach ($filters as $filter) {
            $column = $filter['key'] ?? ''; $type = $filter['type'] ?? '';
            $parts = explode('.', $column);
            if (count($parts) === 2 && $table === 'transaksi_detail' && $parts[0] === 'transaksi' && in_array($parts[1], self::TABLES['transaksi'], true)) {
                $query->whereExists(function ($sub) use ($type, $parts, $filter) {
                    $sub->selectRaw('1')->from('transaksi')->whereColumn('transaksi.id', 'transaksi_detail.transaksi_id');
                    $this->filter($sub, 'transaksi.'.$parts[1], $type, $filter['value'] ?? null);
                });
            } elseif ($type === 'or' && $table === 'transaksi') {
                if (!preg_match('/^kode\.ilike\.%([^%,]{0,80})%,nama_customer\.ilike\.%\1%$/u', (string) ($filter['value'] ?? ''), $matches)) abort(422);
                $term = addcslashes($matches[1], '%_\\');
                $query->where(fn($q) => $q->where('kode', 'like', "%{$term}%")->orWhere('nama_customer', 'like', "%{$term}%"));
            } else {
                if (!in_array($column, self::TABLES[$table], true)) abort(422);
                $this->filter($query, $column, $type, $filter['value'] ?? null);
            }
        }
        if ($action !== 'select') return $this->write($request, $query, $table, $action);
        foreach ($request->input('orders', []) as $order) {
            if (!in_array($order['key'] ?? '', self::TABLES[$table], true)) abort(422);
            $query->orderBy($order['key'], ($order['ascending'] ?? true) ? 'asc' : 'desc');
        }
        $count = $request->boolean('count') ? (clone $query)->count() : null;
        $limit = min(max((int) $request->input('limit', 1000), 1), 1000);
        $offset = max((int) $request->input('offset', 0), 0);
        $rows = $query->offset($offset)->limit($limit)->get()->map(function ($row) use ($table) {
            $record = (array) $row;
            foreach (self::NUMERIC[$table] ?? [] as $field) {
                if (isset($record[$field])) $record[$field] = (float) $record[$field];
            }
            return $record;
        })->all();
        $select = (string) $request->input('columns', '*');
        if ($table === 'transaksi' && str_contains($select, 'transaksi_detail(')) {
            foreach ($rows as &$row) $row['transaksi_detail'] = DB::table('transaksi_detail')->where('transaksi_id', $row['id'])->get();
        }
        if ($table === 'transaksi_detail' && str_contains($select, 'transaksi!inner')) {
            foreach ($rows as &$row) $row['transaksi'] = DB::table('transaksi')->where('id', $row['transaksi_id'])->first();
        }
        if ($request->boolean('single')) {
            if (count($rows) !== 1) return response()->json(['data' => null, 'error' => ['message' => 'Data tidak ditemukan']], 404);
            return response()->json(['data' => $rows[0], 'count' => $count]);
        }
        return response()->json(['data' => $rows, 'count' => $count]);
    }

    private function filter($query, string $column, string $type, mixed $value): void
    {
        $baseColumn = str_contains($column, '.') ? substr($column, strrpos($column, '.') + 1) : $column;
        if (in_array($baseColumn, ['refunded_at', 'created_at', 'payment_confirmed_at', 'canceled_at'], true)
            && in_array($type, ['eq', 'gte', 'lte', 'lt'], true) && is_string($value) && str_ends_with($value, 'Z')) {
            $value = Carbon::parse($value)->setTimezone(config('app.timezone'))->format('Y-m-d H:i:s');
        }
        match ($type) {
            'eq' => $query->where($column, $value),
            'in' => is_array($value) && count($value) <= 100 ? $query->whereIn($column, $value) : abort(422),
            'gte' => $query->where($column, '>=', $value),
            'lte' => $query->where($column, '<=', $value),
            'lt' => $query->where($column, '<', $value),
            'not-null' => $query->whereNotNull($column),
            default => abort(422),
        };
    }

    private function deleteUploadedFile(?string $url): void
    {
        if (!$url) return;
        $path = parse_url($url, PHP_URL_PATH);
        if (!is_string($path) || !str_starts_with($path, '/storage/uploads/') || str_contains($path, '..')) return;
        Storage::disk('public')->delete(substr($path, strlen('/storage/')));
    }

    private function write(Request $request, $query, string $table, string $action)
    {
        if ($action === 'delete') {
            if ($table === 'menu') {
                $menus = (clone $query)->get(['id', 'gambar_url']);
                $ids = $menus->pluck('id');
                DB::table('transaksi_detail')->whereIn('menu_id', $ids)->update(['menu_id' => null]);
                $query->delete();
                foreach ($menus as $menu) $this->deleteUploadedFile($menu->gambar_url);
                return response()->json(['data' => []]);
            }
            $query->delete(); return response()->json(['data' => []]);
        }
        $payload = $request->input('payload', []);
        if (!is_array($payload) || array_is_list($payload)) abort(422);
        $allowed = self::WRITABLE[$table];
        if (array_diff(array_keys($payload), array_merge($allowed, ['updated_at'])) !== []) abort(422);
        $data = array_intersect_key($payload, array_flip($allowed));
        if ($data === []) abort(422);
        if ($table === 'menu') {
            $request->validate(['payload.nama' => 'sometimes|required|string|max:255', 'payload.kategori' => 'sometimes|string|max:255',
                'payload.harga_jual' => 'sometimes|numeric|min:0', 'payload.stok_menu' => 'nullable|integer|min:0',
                'payload.hpp' => 'sometimes|numeric|min:0', 'payload.aktif' => 'sometimes|boolean',
                'payload.gambar_url' => 'nullable|string|max:2048']);
            if (isset($data['gambar_url']) && !str_starts_with($data['gambar_url'], '/storage/uploads/') && !str_starts_with($data['gambar_url'], 'https://99foods.my.id/storage/uploads/')) abort(422);
        }
        if ($table === 'pembelian_bahan') $request->validate([
            'payload.nama_bahan' => 'sometimes|required|string|max:255', 'payload.jumlah' => 'sometimes|required|numeric|gt:0',
            'payload.harga_per_satuan' => 'sometimes|required|numeric|min:0', 'payload.satuan' => 'sometimes|required|string|max:50',
            'payload.tanggal' => 'sometimes|required|date_format:Y-m-d', 'payload.catatan' => 'nullable|string|max:5000',
        ]);
        if ($table === 'pengeluaran_operasional') $request->validate([
            'payload.keterangan' => 'sometimes|required|string|max:255', 'payload.kategori' => 'sometimes|required|string|max:255',
            'payload.jumlah' => 'sometimes|required|numeric|gt:0', 'payload.tanggal' => 'sometimes|required|date_format:Y-m-d',
            'payload.catatan' => 'nullable|string|max:5000',
        ]);
        if ($action === 'insert') {
            $data['id'] = (string) Str::uuid(); $data['created_at'] = now(); $data['updated_at'] = now();
            if ($table === 'pembelian_bahan') $data['total'] = round(($data['jumlah'] ?? 0) * ($data['harga_per_satuan'] ?? 0), 2);
            DB::table($table)->insert($data);
        } else {
            if (!$request->input('filters')) abort(422);
            if ($table === 'pembelian_bahan' && (isset($data['jumlah']) || isset($data['harga_per_satuan']))) abort(422);
            $oldImages = ($table === 'menu' && array_key_exists('gambar_url', $data))
                ? (clone $query)->pluck('gambar_url')->all()
                : [];
            $data['updated_at'] = now(); $query->update($data);
            foreach ($oldImages as $oldImage) {
                if ($oldImage && $oldImage !== ($data['gambar_url'] ?? null)) $this->deleteUploadedFile($oldImage);
            }
        }
        return response()->json(['data' => []]);
    }

    public function rpc(Request $request, PosWorkflow $workflow)
    {
        return response()->json(['data' => $workflow->run($request->route('name'), $request->input('args', []), $request->user()->id)]);
    }
    public function upload(Request $request)
    {
        $request->validate(['file' => 'required|image|mimes:jpg,jpeg,png,webp|max:2048']);
        $path = $request->file('file')->storePublicly('uploads', 'public');
        return response()->json(['path' => $path, 'url' => Storage::disk('public')->url($path)]);
    }
    public function avatar(Request $request)
    {
        $request->validate(['avatar_url' => 'nullable|string|max:2048']);
        $url = $request->input('avatar_url');
        if ($url && !preg_match('~^/storage/uploads/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)(?:\?t=\d+)?$~', $url)) abort(422);
        $old = DB::table('users')->where('id', $request->user()->id)->value('avatar_url');
        DB::table('users')->where('id', $request->user()->id)->update(['avatar_url' => $url]);
        if ($old && $old !== $url) $this->deleteUploadedFile($old);
        return response()->json(['user' => $this->user($request->user()->fresh())]);
    }
}
