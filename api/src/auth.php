<?php
// Login, profile, PIN change, and user management (owner).
declare(strict_types=1);

const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MIN = 15;

function auth_login(): never
{
    $d = body();
    $phone = norm_phone($d['phone'] ?? null);
    $pin = $d['pin'] ?? null;
    if ($phone === null || !valid_pin($pin)) {
        throw new ApiError(422, 'validation_error', 'Enter your phone number and 4-6 digit PIN');
    }
    $ip = client_ip();

    q('DELETE FROM login_attempts WHERE created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
    $fails = (int)q(
        'SELECT COUNT(*) FROM login_attempts WHERE phone = ? AND ip = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ' . LOGIN_WINDOW_MIN . ' MINUTE',
        [$phone, $ip]
    )->fetchColumn();
    if ($fails >= LOGIN_MAX_FAILS) {
        throw new ApiError(429, 'too_many_attempts', 'Too many wrong tries. Wait 15 minutes and try again.');
    }

    $user = q('SELECT * FROM users WHERE phone = ?', [$phone])->fetch();
    $ok = password_verify($pin, $user['pin_hash'] ?? DUMMY_PIN_HASH);
    if (!$user || !$ok) {
        q('INSERT INTO login_attempts (phone, ip) VALUES (?, ?)', [$phone, $ip]);
        throw new ApiError(401, 'invalid_credentials', 'Wrong phone number or PIN');
    }
    if (!(int)$user['active']) {
        throw new ApiError(403, 'account_inactive', 'This account is blocked. Ask the owner.');
    }
    q('DELETE FROM login_attempts WHERE phone = ? AND ip = ?', [$phone, $ip]);
    respond(['token' => issue_token($user), 'user' => public_user($user)]);
}

function auth_me(): never
{
    respond(public_user(current_user()));
}

function auth_pin(): never
{
    $user = current_user();
    $d = body();
    if (!valid_pin($d['old_pin'] ?? null) || !password_verify($d['old_pin'], $user['pin_hash'])) {
        throw new ApiError(422, 'wrong_pin', 'Current PIN is wrong', ['field' => 'old_pin']);
    }
    if (!valid_pin($d['new_pin'] ?? null)) {
        throw invalid('new_pin', 'New PIN must be 4-6 digits');
    }
    $hash = password_hash($d['new_pin'], PASSWORD_DEFAULT);
    q('UPDATE users SET pin_hash = ? WHERE id = ?', [$hash, $user['id']]);
    $user['pin_hash'] = $hash;
    // Old tokens stop working (pin version changed); hand back a fresh one.
    respond(['token' => issue_token($user), 'user' => public_user($user)]);
}

// ---------- users (owner only) ----------

function users_list(): never
{
    require_role('owner');
    $rows = q("SELECT id, name, phone, role, active, created_at FROM users ORDER BY FIELD(role, 'owner', 'manager', 'staff'), name")->fetchAll();
    respond(array_map('public_user', $rows));
}

function users_create(): never
{
    require_role('owner');
    $d = body();
    $name = v_str($d, 'name', 80, true);
    $phone = norm_phone($d['phone'] ?? null) ?? throw invalid('phone', 'Phone must be 10-15 digits');
    if (!valid_pin($d['pin'] ?? null)) {
        throw invalid('pin', 'PIN must be 4-6 digits');
    }
    $role = v_enum($d, 'role', array_keys(ROLE_RANK), 'staff');
    try {
        q('INSERT INTO users (name, phone, pin_hash, role) VALUES (?, ?, ?, ?)', [$name, $phone, password_hash($d['pin'], PASSWORD_DEFAULT), $role]);
    } catch (PDOException $e) {
        if (is_duplicate_key($e)) {
            throw new ApiError(409, 'phone_taken', 'A user with this phone already exists', ['field' => 'phone']);
        }
        throw $e;
    }
    $row = q('SELECT * FROM users WHERE id = ?', [db()->lastInsertId()])->fetch();
    respond(public_user($row), 201);
}

/** Throws if this change would leave the shop with no active owner. */
function guard_last_owner(array $target, bool $losesOwner): void
{
    if ($target['role'] !== 'owner' || !(int)$target['active'] || !$losesOwner) {
        return;
    }
    $others = (int)q("SELECT COUNT(*) FROM users WHERE role = 'owner' AND active = 1 AND id <> ? FOR UPDATE", [$target['id']])->fetchColumn();
    if ($others === 0) {
        throw new ApiError(409, 'last_owner', 'This is the only owner. Add another owner first.');
    }
}

function users_update(string $id): never
{
    require_role('owner');
    $d = body();
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $target = q('SELECT * FROM users WHERE id = ? FOR UPDATE', [(int)$id])->fetch() ?: throw new ApiError(404, 'not_found', 'User not found');
        $sets = [];
        $params = [];
        if (array_key_exists('name', $d)) {
            $sets[] = 'name = ?';
            $params[] = v_str($d, 'name', 80, true);
        }
        if (array_key_exists('phone', $d)) {
            $sets[] = 'phone = ?';
            $params[] = norm_phone($d['phone']) ?? throw invalid('phone', 'Phone must be 10-15 digits');
        }
        $role = v_enum($d, 'role', array_keys(ROLE_RANK));
        $active = v_bool($d, 'active');
        guard_last_owner($target, ($role !== null && $role !== 'owner') || $active === false);
        if ($role !== null) {
            $sets[] = 'role = ?';
            $params[] = $role;
        }
        if ($active !== null) {
            $sets[] = 'active = ?';
            $params[] = $active ? 1 : 0;
        }
        if (array_key_exists('pin', $d)) { // owner resets a forgotten PIN
            if (!valid_pin($d['pin'])) {
                throw invalid('pin', 'PIN must be 4-6 digits');
            }
            $sets[] = 'pin_hash = ?';
            $params[] = password_hash($d['pin'], PASSWORD_DEFAULT);
        }
        if (!$sets) {
            throw new ApiError(422, 'validation_error', 'Nothing to update');
        }
        $params[] = (int)$id;
        q('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?', $params);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        if ($e instanceof PDOException && is_duplicate_key($e)) {
            throw new ApiError(409, 'phone_taken', 'A user with this phone already exists', ['field' => 'phone']);
        }
        throw $e;
    }
    respond(public_user(q('SELECT * FROM users WHERE id = ?', [(int)$id])->fetch()));
}

function users_delete(string $id): never
{
    require_role('owner');
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $target = q('SELECT * FROM users WHERE id = ? FOR UPDATE', [(int)$id])->fetch() ?: throw new ApiError(404, 'not_found', 'User not found');
        guard_last_owner($target, true);
        if (q('SELECT 1 FROM stock_movements WHERE user_id = ? LIMIT 1', [(int)$id])->fetchColumn()) {
            throw new ApiError(409, 'has_history', 'This user has stock history. Block them instead of deleting.');
        }
        q('DELETE FROM users WHERE id = ?', [(int)$id]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    respond(['deleted' => true]);
}
