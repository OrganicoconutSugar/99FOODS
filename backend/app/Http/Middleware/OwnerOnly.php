<?php
namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class OwnerOnly
{
    public function handle(Request $request, Closure $next)
    {
        if (!$request->user() || strcasecmp($request->user()->email, config('pos.owner_email')) !== 0) abort(403);
        return $next($request);
    }
}
