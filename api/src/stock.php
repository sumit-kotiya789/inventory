<?php
// Stock movements: single move, offline batch sync, history.
declare(strict_types=1);

/**
 * sign: +1 must add stock, -1 must remove, 0 either way.
 * min: lowest role allowed to record it.
 */
const REASONS = [
    'purchase' => ['sign' => 1, 'min' => 'staff', 'en' => 'Purchase', 'hi' => 'खरीद'],
    'return' => ['sign' => 1, 'min' => 'staff', 'en' => 'Return', 'hi' => 'वापसी'],
    'sale' => ['sign' => -1, 'min' => 'staff', 'en' => 'Sale', 'hi' => 'बिक्री'],
    'damage' => ['sign' => -1, 'min' => 'staff', 'en' => 'Damage', 'hi' => 'खराब'],
    'gift' => ['sign' => -1, 'min' => 'staff', 'en' => 'Gift', 'hi' => 'उपहार'],
    'adjust' => ['sign' => 0, 'min' => 'manager', 'en' => 'Adjust', 'hi' => 'समायोजन'],
    'opening' => ['sign' => 1, 'min' => 'manager', 'en' => 'Opening stock', 'hi' => 'शुरुआती स्टॉक'],
];

const SYNC_MAX = 200;

const MOVEMENT_SELECT = 'SELECT m.*, i.name AS item_name, i.qty AS item_qty, u.name AS user_name
    FROM stock_movements m JOIN items i ON i.id = m.item_id JOIN users u ON u.id = m.user_id';

function movement_out(array $r): array
{
    return [
        'id' => (int)$r['id'],
        'client_uuid' => $r['client_uuid'],
        'item_id' => (int)$r['item_id'],
        'item_name' => $r['item_name'] ?? null,
        'qty_delta' => num($r['qty_delta']),
        'reason' => $r['reason'],
        'note' => $r['note'],
        'user_id' => (int)$r['user_id'],
        'user_name' => $r['user_name'] ?? null,
        'location_id' => (int)$r['location_id'],
        'created_at' => iso($r['created_at']),
        'recorded_at' => iso($r['recorded_at']),
    ];
}

/** When it happened: client time if sane (offline entries), else now. Window: 7 days back, 5 minutes ahead. */
function movement_time(mixed $v): string
{
    $now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
    if (is_string($v) && $v !== '') {
        try {
            $t = (new DateTimeImmutable($v))->setTimezone(new DateTimeZone('UTC'));
            if ($t >= $now->modify('-7 days') && $t <= $now->modify('+5 minutes')) {
                return $t->format('Y-m-d H:i:s');
            }
        } catch (Exception) {
            // fall through to server time
        }
    }
    return $now->format('Y-m-d H:i:s');
}

/**
 * Validate and record one movement. Idempotent on client_uuid.
 * @return array{status:int, duplicate:bool, movement:array, item:array}
 */
function apply_movement(mixed $m, array $user): array
{
    if (!is_array($m)) {
        throw new ApiError(422, 'validation_error', 'Movement must be an object');
    }
    $uuid = v_uuid($m['client_uuid'] ?? null);
    $itemId = filter_var($m['item_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($itemId === false) {
        throw invalid('item_id', 'item_id is required');
    }
    $reason = v_enum($m, 'reason', array_keys(REASONS)) ?? throw invalid('reason', 'reason is required');
    $delta = v_num($m, 'qty_delta', -1e9, 1e9, true);
    $delta = round($delta, 3);
    if ($delta == 0) {
        throw invalid('qty_delta', 'Quantity cannot be zero');
    }
    $rule = REASONS[$reason];
    if (($rule['sign'] > 0 && $delta < 0) || ($rule['sign'] < 0 && $delta > 0)) {
        throw new ApiError(422, 'wrong_sign', $rule['sign'] > 0 ? "$reason must add stock (positive)" : "$reason must remove stock (negative)", ['field' => 'qty_delta']);
    }
    if (!role_at_least($user, $rule['min'])) {
        throw new ApiError(403, 'forbidden_reason', "Only {$rule['min']} or above can record $reason");
    }
    $note = v_str($m, 'note', 255);
    if ($reason === 'adjust' && $note === null) {
        throw new ApiError(422, 'note_required', 'Adjust needs a note explaining why', ['field' => 'note']);
    }
    $createdAt = movement_time($m['created_at'] ?? null);

    $duplicate = function () use ($uuid): ?array {
        $row = q(MOVEMENT_SELECT . ' WHERE m.client_uuid = ?', [$uuid])->fetch();
        return $row ? [
            'status' => 200,
            'duplicate' => true,
            'movement' => movement_out($row),
            'item' => ['id' => (int)$row['item_id'], 'qty' => num($row['item_qty'])],
        ] : null;
    };
    if ($dup = $duplicate()) {
        return $dup;
    }

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $item = q('SELECT id, qty, unit, active FROM items WHERE id = ? FOR UPDATE', [$itemId])->fetch();
        if (!$item) {
            throw new ApiError(404, 'item_not_found', 'Item not found');
        }
        if (!(int)$item['active']) {
            throw new ApiError(409, 'item_inactive', 'This item was removed');
        }
        if ($item['unit'] === 'pcs' && floor($delta) != $delta) {
            throw invalid('qty_delta', 'Pieces must be a whole number');
        }
        $newQty = round((float)$item['qty'] + $delta, 3);
        if ($newQty < 0) {
            throw new ApiError(409, 'insufficient_stock', 'Not enough stock', [
                'available' => num($item['qty']),
                'requested' => num(abs($delta)),
            ]);
        }
        q(
            'INSERT INTO stock_movements (client_uuid, item_id, location_id, qty_delta, reason, note, user_id, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?)',
            [$uuid, $itemId, $delta, $reason, $note, $user['id'], $createdAt]
        );
        $movementId = (int)$pdo->lastInsertId();
        q('UPDATE items SET qty = qty + ? WHERE id = ?', [$delta, $itemId]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        // Two devices raced with the same uuid: the other insert won, return it.
        if ($e instanceof PDOException && is_duplicate_key($e) && ($dup = $duplicate())) {
            return $dup;
        }
        throw $e;
    }

    $row = q(MOVEMENT_SELECT . ' WHERE m.id = ?', [$movementId])->fetch();
    return [
        'status' => 201,
        'duplicate' => false,
        'movement' => movement_out($row),
        'item' => ['id' => $itemId, 'qty' => num($row['item_qty'])],
    ];
}

function stock_move(): never
{
    $r = apply_movement(body(), current_user());
    respond(['movement' => $r['movement'], 'item' => $r['item'], 'duplicate' => $r['duplicate']], $r['status']);
}

/** Offline queue upload. Each movement is applied on its own; one rejection does not block the rest. */
function stock_sync(): never
{
    $user = current_user();
    $list = body()['movements'] ?? null;
    if (!is_array($list) || !array_is_list($list)) {
        throw invalid('movements', 'movements must be a list');
    }
    if (count($list) > SYNC_MAX) {
        throw invalid('movements', 'Send at most ' . SYNC_MAX . ' movements at a time');
    }
    $results = [];
    foreach ($list as $m) {
        $uuid = is_array($m) && is_string($m['client_uuid'] ?? null) ? $m['client_uuid'] : null;
        try {
            $r = apply_movement($m, $user);
            $results[] = [
                'client_uuid' => $r['movement']['client_uuid'],
                'status' => $r['duplicate'] ? 'duplicate' : 'ok',
                'movement' => $r['movement'],
                'item' => $r['item'],
            ];
        } catch (ApiError $e) {
            $results[] = [
                'client_uuid' => $uuid,
                'status' => 'rejected',
                'error' => ['code' => $e->errorCode, 'message' => $e->getMessage()] + ($e->details ? ['details' => $e->details] : []),
            ];
        }
    }
    $counts = array_count_values(array_column($results, 'status'));
    respond(['results' => $results, 'ok' => $counts['ok'] ?? 0, 'duplicate' => $counts['duplicate'] ?? 0, 'rejected' => $counts['rejected'] ?? 0]);
}

function stock_history(): never
{
    $user = current_user();
    $where = [];
    $params = [];

    // Staff only ever see their own entries, whatever they ask for.
    $userId = role_at_least($user, 'manager') ? query_int('user_id', 0, 0, PHP_INT_MAX) : (int)$user['id'];
    if ($userId) {
        $where[] = 'm.user_id = ?';
        $params[] = $userId;
    }
    if ($itemId = query_int('item_id', 0, 0, PHP_INT_MAX)) {
        $where[] = 'm.item_id = ?';
        $params[] = $itemId;
    }
    if (($reason = v_enum($_GET, 'reason', array_keys(REASONS))) !== null) {
        $where[] = 'm.reason = ?';
        $params[] = $reason;
    }
    if (($from = query_str('from', 10)) !== null) {
        $where[] = 'm.created_at >= ?';
        $params[] = local_day_start_utc($from);
    }
    if (($to = query_str('to', 10)) !== null) {
        $where[] = 'm.created_at < ?';
        $params[] = local_day_start_utc($to, 1);
    }

    $page = query_int('page', 1, 1, 100000);
    $per = query_int('per_page', 50, 1, 200);
    $sqlWhere = $where ? 'WHERE ' . implode(' AND ', $where) : '';
    $total = (int)q("SELECT COUNT(*) FROM stock_movements m $sqlWhere", $params)->fetchColumn();
    $rows = q(MOVEMENT_SELECT . " $sqlWhere ORDER BY m.created_at DESC, m.id DESC LIMIT $per OFFSET " . (($page - 1) * $per), $params)->fetchAll();

    respond(['movements' => array_map('movement_out', $rows), 'page' => $page, 'per_page' => $per, 'total' => $total]);
}
