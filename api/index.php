<?php
// Box Stock API front controller. Every request under /api lands here (.htaccess / nginx try_files).
declare(strict_types=1);

const API_ROOT = __DIR__;

// `php -S` dev server: serve generated photos directly (Apache/nginx serve them as static files).
if (PHP_SAPI === 'cli-server') {
    $p = preg_replace('#^/api(?=/)#', '', (string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
    if (preg_match('#^/uploads/items/[a-f0-9]{32}(_t)?\.jpg$#', $p) && is_file(__DIR__ . $p)) {
        header('Content-Type: image/jpeg');
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: public, max-age=31536000, immutable');
        readfile(__DIR__ . $p);
        return;
    }
}

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/src/lib.php';
require __DIR__ . '/src/auth.php';
require __DIR__ . '/src/items.php';
require __DIR__ . '/src/categories.php';
require __DIR__ . '/src/stock.php';
require __DIR__ . '/src/reports.php';
require __DIR__ . '/src/showcase.php';

load_env(__DIR__ . '/.env');

ini_set('display_errors', '0');
error_reporting(E_ALL);
set_error_handler(function (int $severity, string $message, string $file, int $line): bool {
    if (!(error_reporting() & $severity)) {
        return false; // silenced with @
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

header_remove('X-Powered-By');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Cache-Control: no-store');

// CORS only for listed browser origins (the Android app does not send Origin).
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = array_filter(array_map('trim', explode(',', (string)env('CORS_ORIGINS', ''))));
if ($origin !== '' && (in_array('*', $allowed, true) || in_array($origin, $allowed, true))) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Authorization, Content-Type');
    header('Access-Control-Max-Age: 600');
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const ROUTES = [
    ['GET', '#^/health$#', 'health'],
    ['POST', '#^/auth/login$#', 'auth_login'],
    ['GET', '#^/auth/me$#', 'auth_me'],
    ['PUT', '#^/auth/pin$#', 'auth_pin'],
    ['GET', '#^/items$#', 'items_list'],
    ['POST', '#^/items$#', 'items_create'],
    ['GET', '#^/items/(\d+)$#', 'items_get'],
    ['PUT', '#^/items/(\d+)$#', 'items_update'],
    ['DELETE', '#^/items/(\d+)$#', 'items_delete'],
    ['POST', '#^/items/(\d+)/photo$#', 'items_photo'],
    ['POST', '#^/items/(\d+)/photos$#', 'photos_add'],
    ['PUT', '#^/items/(\d+)/photos$#', 'photos_update'],
    ['DELETE', '#^/items/(\d+)/photos/(\d+)$#', 'photos_delete'],
    ['POST', '#^/stock/move$#', 'stock_move'],
    ['POST', '#^/stock/sync$#', 'stock_sync'],
    ['GET', '#^/stock/history$#', 'stock_history'],
    ['GET', '#^/reports/summary$#', 'reports_summary'],
    ['GET', '#^/reports/export\.csv$#', 'reports_export'],
    ['GET', '#^/users$#', 'users_list'],
    ['POST', '#^/users$#', 'users_create'],
    ['PUT', '#^/users/(\d+)$#', 'users_update'],
    ['DELETE', '#^/users/(\d+)$#', 'users_delete'],
    ['GET', '#^/categories$#', 'categories_list'],
    ['POST', '#^/categories$#', 'categories_create'],
    ['PUT', '#^/categories/(\d+)$#', 'categories_update'],
    ['DELETE', '#^/categories/(\d+)$#', 'categories_delete'],
    ['GET', '#^/meta$#', 'meta_get'],
    ['PUT', '#^/meta$#', 'meta_update'],
    ['POST', '#^/meta/rename$#', 'meta_rename'],
    ['POST', '#^/meta/logo$#', 'meta_logo'],
    ['DELETE', '#^/meta/logo$#', 'meta_logo_delete'],
    ['GET', '#^/showcase$#', 'showcase_get'], // public: no login
    ['PUT', '#^/showcase$#', 'showcase_update'],
];

try {
    // Path relative to this script's folder, and without a leading /api (dev server).
    $path = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    // (php -S sets SCRIPT_NAME to the URL itself when it has an extension, e.g. export.csv)
    $script = str_replace('\\', '/', (string)($_SERVER['SCRIPT_NAME'] ?? ''));
    $base = str_ends_with($script, '/index.php') ? rtrim(str_replace('\\', '/', dirname($script)), '/') : ''; // Windows dirname gives '\'
    if ($base !== '' && str_starts_with($path, $base)) {
        $path = substr($path, strlen($base));
    }
    $prefix = preg_match('#^/api(?=/|$)#', $path) ? '/api' : '';
    $path = preg_replace('#^/api(?=/|$)#', '', $path);
    $path = '/' . trim($path, '/');
    define('API_BASE_PATH', $base . $prefix); // URL path of the API root, for public_url() when PUBLIC_URL is empty

    // Web admin panel (static files in admin/), served from the API's own origin so it needs no CORS.
    if (preg_match('#^/admin/(fonts/poppins-[467]00\.woff2|coin\.png)$#', $path, $m)) {
        header('Content-Type: ' . ($m[1] === 'coin.png' ? 'image/png' : 'font/woff2'));
        header('Cache-Control: public, max-age=86400');
        readfile(__DIR__ . $path); // the pattern allows exactly four file names
        exit;
    }
    if ($path === '/admin' || $path === '/admin/app.js') {
        $uri = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
        if ($path === '/admin' && !str_ends_with($uri, '/')) {
            header('Location: ' . API_BASE_PATH . '/admin/', true, 301); // so the page's relative "app.js" resolves. Not built from the request URI: "//host/admin" would be an open redirect
            exit;
        }
        $js = $path === '/admin/app.js';
        header('Content-Type: ' . ($js ? 'text/javascript' : 'text/html') . '; charset=utf-8');
        header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        header('Cache-Control: no-cache');
        readfile(__DIR__ . '/admin/' . ($js ? 'app.js' : 'index.html'));
        exit;
    }

    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $pathMatched = false;
    foreach (ROUTES as [$m, $pattern, $handler]) {
        if (preg_match($pattern, $path, $args)) {
            $pathMatched = true;
            if ($m === $method) {
                $handler(...array_slice($args, 1));
            }
        }
    }
    throw $pathMatched
        ? new ApiError(405, 'method_not_allowed', 'Method not allowed')
        : new ApiError(404, 'not_found', 'Not found');
} catch (ApiError $e) {
    respond_error($e->status, $e->errorCode, $e->getMessage(), $e->details);
} catch (Throwable $e) {
    error_log('[boxstock] ' . $e); // full detail to the server log only
    respond_error(500, 'server_error', 'Something went wrong. Please try again.');
}
