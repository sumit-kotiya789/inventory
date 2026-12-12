<?php
// Shared helpers: env, DB, JSON responses, validation, auth, roles.
declare(strict_types=1);

use Firebase\JWT\JWT;
use Firebase\JWT\Key;

/** An error that is safe to show to the client. Anything else becomes a generic 500. */
final class ApiError extends Exception
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $details = []
    ) {
        parent::__construct($message);
    }
}

const ROLE_RANK = ['staff' => 1, 'manager' => 2, 'owner' => 3];

// Used when the phone is unknown, so a wrong phone costs the same time as a wrong PIN.
const DUMMY_PIN_HASH = '$2y$10$jb65nCa/GLunZ0f8Mrfire02KJdf6RLr6NYaPkX3Z9tz5ZZlFboXC';

// ---------- env ----------

function load_env(string $file): void
{
    if (!is_file($file)) {
        return;
    }
    foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
            continue;
        }
        [$k, $v] = array_map('trim', explode('=', $line, 2));
        if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && $v[-1] === $v[0]) {
            $v = substr($v, 1, -1);
        }
        if (getenv($k) === false) { // real environment variables win over .env
            $_ENV[$k] = $v;
        }
    }
}

function env(string $key, ?string $default = null): ?string
{
    $v = getenv($key);
    if ($v === false) {
        $v = $_ENV[$key] ?? null;
    }
    return ($v === null || $v === '') ? $default : (string)$v;
}

// ---------- database ----------

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
            env('DB_HOST', '127.0.0.1'),
            env('DB_PORT', '3306'),
            env('DB_NAME', 'boxstock')
        );
        $pdo = new PDO($dsn, env('DB_USER', 'root'), env('DB_PASS', ''), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '+00:00'"); // all DATETIMEs are stored in UTC
    }
    return $pdo;
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

function is_duplicate_key(PDOException $e): bool
{
    return ($e->errorInfo[1] ?? null) === 1062;
}

// ---------- output ----------

function respond(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => true, 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function respond_error(int $status, string $code, string $message, array $details = []): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    $error = ['code' => $code, 'message' => $message];
    if ($details) {
        $error['details'] = $details;
    }
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** DECIMAL strings to int when whole, else float. */
function num(mixed $v): int|float|null
{
    if ($v === null) {
        return null;
    }
    $f = round((float)$v, 3);
    return floor($f) == $f ? (int)$f : $f;
}

/** UTC DATETIME string from MySQL to ISO 8601. */
function iso(?string $dt): ?string
{
    return $dt === null ? null : str_replace(' ', 'T', $dt) . 'Z';
}

function public_url(?string $path): ?string
{
    if ($path === null || $path === '') {
        return null;
    }
    $root = rtrim((string)env('PUBLIC_URL', ''), '/');
    if ($root === '') {
        // Dev only: build it from the request, so emulator (10.0.2.2), LAN phones and localhost each get a
        // URL they can reach. Production must set PUBLIC_URL: the Host header comes from the client.
        $host = (string)($_SERVER['HTTP_HOST'] ?? '');
        $host = preg_match('/^[A-Za-z0-9.-]+(:\d{1,5})?$/', $host) ? $host : 'localhost';
        $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
        $root = ($https ? 'https' : 'http') . '://' . $host . (defined('API_BASE_PATH') ? API_BASE_PATH : '');
    }
    return $root . '/' . ltrim($path, '/');
}

function shop_tz(): DateTimeZone
{
    try {
        return new DateTimeZone((string)env('APP_TZ', 'Asia/Kolkata'));
    } catch (Exception) {
        return new DateTimeZone('UTC');
    }
}

/** Local shop date (YYYY-MM-DD) to the UTC DATETIME where that day starts. */
function local_day_start_utc(string $date, int $addDays = 0): string
{
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $date, shop_tz());
    if ($d === false || $d->format('Y-m-d') !== $date) {
        throw new ApiError(422, 'validation_error', 'Dates must look like 2026-12-31', ['field' => 'date']);
    }
    if ($addDays) {
        $d = $d->modify("+{$addDays} day");
    }
    return $d->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

// ---------- input ----------

function body(): array
{
    static $body = null;
    if ($body !== null) {
        return $body;
    }
    $raw = (string)file_get_contents('php://input', false, null, 0, 1_000_001);
    if (strlen($raw) > 1_000_000) {
        throw new ApiError(413, 'payload_too_large', 'Request body is too large');
    }
    if (trim($raw) === '') {
        return $body = [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new ApiError(400, 'invalid_json', 'Request body must be a JSON object');
    }
    return $body = $data;
}

function invalid(string $field, string $message): ApiError
{
    return new ApiError(422, 'validation_error', $message, ['field' => $field]);
}

/** Trimmed string, null when missing or empty. Rejects control characters and over-long values. */
function v_str(array $d, string $key, int $max, bool $required = false): ?string
{
    $v = $d[$key] ?? null;
    if ($v !== null && !is_string($v) && !is_int($v) && !is_float($v)) {
        throw invalid($key, "$key must be text");
    }
    $v = $v === null ? '' : trim((string)$v);
    if ($v === '') {
        if ($required) {
            throw invalid($key, "$key is required");
        }
        return null;
    }
    if (mb_strlen($v) > $max) {
        throw invalid($key, "$key must be at most $max characters");
    }
    if (preg_match('/[\x00-\x1F\x7F]/u', $v) || !mb_check_encoding($v, 'UTF-8')) {
        throw invalid($key, "$key has invalid characters");
    }
    return $v;
}

function v_num(array $d, string $key, float $min, float $max, bool $required = false): ?float
{
    $v = $d[$key] ?? null;
    if ($v === null || $v === '') {
        if ($required) {
            throw invalid($key, "$key is required");
        }
        return null;
    }
    if (!is_numeric($v) || is_bool($v)) {
        throw invalid($key, "$key must be a number");
    }
    $f = (float)$v;
    if ($f < $min || $f > $max) {
        throw invalid($key, "$key must be between $min and $max");
    }
    return $f;
}

function v_enum(array $d, string $key, array $allowed, ?string $default = null): ?string
{
    $v = $d[$key] ?? null;
    if ($v === null || $v === '') {
        return $default;
    }
    if (!is_string($v) || !in_array($v, $allowed, true)) {
        throw invalid($key, "$key must be one of: " . implode(', ', $allowed));
    }
    return $v;
}

function v_bool(array $d, string $key): ?bool
{
    if (!array_key_exists($key, $d) || $d[$key] === null) {
        return null;
    }
    $v = filter_var($d[$key], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($v === null) {
        throw invalid($key, "$key must be true or false");
    }
    return $v;
}

function v_uuid(mixed $v, string $field = 'client_uuid'): string
{
    $v = is_string($v) ? strtolower(trim($v)) : '';
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $v)) {
        throw invalid($field, "$field must be a UUID");
    }
    return $v;
}

/** Digits only, optional leading +, 10-15 digits. */
function norm_phone(mixed $v): ?string
{
    if (!is_string($v) && !is_int($v)) {
        return null;
    }
    $p = preg_replace('/[\s\-()]/', '', (string)$v);
    return preg_match('/^\+?\d{10,15}$/', $p) ? $p : null;
}

function valid_pin(mixed $v): bool
{
    return is_string($v) && preg_match('/^\d{4,6}$/', $v) === 1;
}

function query_int(string $key, int $default, int $min, int $max): int
{
    $v = $_GET[$key] ?? null;
    if ($v === null || $v === '') {
        return $default;
    }
    $i = filter_var($v, FILTER_VALIDATE_INT);
    if ($i === false || $i < $min || $i > $max) {
        throw invalid($key, "$key must be a whole number between $min and $max");
    }
    return $i;
}

function query_str(string $key, int $max): ?string
{
    return v_str($_GET, $key, $max);
}

function uuid4(): string
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

// ---------- auth ----------

function jwt_secret(): string
{
    $s = (string)env('JWT_SECRET', '');
    if (strlen($s) < 32) {
        throw new RuntimeException('JWT_SECRET must be set to at least 32 characters');
    }
    return $s;
}

/** Changes whenever the PIN changes, so a PIN reset logs out old sessions. */
function pin_version(string $pinHash): string
{
    return substr(hash('sha256', $pinHash), 0, 12);
}

function issue_token(array $user): string
{
    $now = time();
    return JWT::encode([
        'iss' => 'boxstock',
        'sub' => (int)$user['id'],
        'pv' => pin_version($user['pin_hash']),
        'iat' => $now,
        'exp' => $now + 86400 * max(1, (int)env('JWT_TTL_DAYS', '7')),
    ], jwt_secret(), 'HS256');
}

/** The logged-in user, loaded fresh from the DB on every request (role, block and PIN changes apply at once). */
function current_user(): array
{
    static $user = null;
    if ($user !== null) {
        return $user;
    }
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+(\S+)$/i', $h, $m)) {
        throw new ApiError(401, 'unauthorized', 'Please log in');
    }
    try {
        $claims = JWT::decode($m[1], new Key(jwt_secret(), 'HS256'));
    } catch (Throwable) {
        throw new ApiError(401, 'invalid_token', 'Session expired, please log in again');
    }
    $row = q('SELECT id, name, phone, role, active, pin_hash, created_at FROM users WHERE id = ?', [(int)($claims->sub ?? 0)])->fetch();
    if (!$row || !hash_equals(pin_version($row['pin_hash']), (string)($claims->pv ?? ''))) {
        throw new ApiError(401, 'invalid_token', 'Session expired, please log in again');
    }
    if (!(int)$row['active']) {
        throw new ApiError(401, 'account_inactive', 'This account is blocked. Ask the owner.');
    }
    return $user = $row;
}

function role_at_least(array $user, string $role): bool
{
    return ROLE_RANK[$user['role']] >= ROLE_RANK[$role];
}

/** Middleware: the current user must have at least this role (staff < manager < owner). */
function require_role(string $role): array
{
    $user = current_user();
    if (!role_at_least($user, $role)) {
        throw new ApiError(403, 'forbidden', 'You do not have permission for this');
    }
    return $user;
}

function public_user(array $u): array
{
    return [
        'id' => (int)$u['id'],
        'name' => $u['name'],
        'phone' => $u['phone'],
        'role' => $u['role'],
        'active' => (bool)(int)$u['active'],
        'created_at' => iso($u['created_at'] ?? null),
    ];
}

function client_ip(): string
{
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45);
}
