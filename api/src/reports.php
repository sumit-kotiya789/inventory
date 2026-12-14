<?php
// Dashboard summary, CSV export, meta lists, health check.
declare(strict_types=1);

function reports_summary(): never
{
    require_role('manager');
    $t = q('SELECT COUNT(*) AS items,
            COALESCE(SUM(CASE WHEN unit = \'pcs\' THEN qty ELSE 0 END), 0) AS units,
            COALESCE(SUM(qty * COALESCE(cost, 0)), 0) AS value,
            COALESCE(SUM(' . LOW_SQL . '), 0) AS low
        FROM items i WHERE active = 1')->fetch();

    $group = fn(string $col) => array_map(fn($r) => [
        $col => $r['k'] === '' ? null : $r['k'],
        'items' => (int)$r['items'],
        'units' => num($r['units']),
    ], q("SELECT COALESCE($col, '') AS k, COUNT(*) AS items, COALESCE(SUM(qty), 0) AS units
        FROM items WHERE active = 1 GROUP BY COALESCE($col, '') ORDER BY units DESC")->fetchAll());

    $low = array_map(fn($r) => [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'type' => $r['type'],
        'color' => $r['color'],
        'size' => $r['size'],
        'qty' => num($r['qty']),
        'min_qty' => num($r['min_qty']),
        'thumb_url' => public_url($r['thumb']),
    ], q('SELECT i.id, i.name, i.type, i.color, i.size, i.qty, i.min_qty, p.thumb_path AS thumb FROM items i
        LEFT JOIN item_photos p ON p.item_id = i.id AND p.is_primary = 1
        WHERE i.active = 1 AND ' . LOW_SQL . ' ORDER BY i.qty / i.min_qty, i.name LIMIT 50')->fetchAll());

    $today = local_day_start_utc((new DateTimeImmutable('now', shop_tz()))->format('Y-m-d'));
    $d = q('SELECT COUNT(*) AS entries,
            COALESCE(SUM(CASE WHEN qty_delta > 0 THEN qty_delta ELSE 0 END), 0) AS qty_in,
            COALESCE(SUM(CASE WHEN qty_delta < 0 THEN -qty_delta ELSE 0 END), 0) AS qty_out
        FROM stock_movements WHERE created_at >= ?', [$today])->fetch();

    respond([
        'total_units' => num($t['units']),
        'item_count' => (int)$t['items'],
        'low_stock_count' => (int)$t['low'],
        'stock_value' => round((float)$t['value'], 2),
        'by_type' => $group('type'),
        'by_color' => $group('color'),
        'low_stock' => $low,
        'today' => ['entries' => (int)$d['entries'], 'in' => num($d['qty_in']), 'out' => num($d['qty_out'])],
    ]);
}

/** Excel runs cells starting with = + - @ as formulas. Neutralise text cells (numbers stay numbers). */
function csv_cell(mixed $v): mixed
{
    if (is_string($v) && $v !== '' && !is_numeric($v) && strpbrk($v[0], "=+-@\t\r") !== false) {
        return "'" . $v;
    }
    return $v;
}

function local_time(?string $utc): string
{
    if ($utc === null) {
        return '';
    }
    return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->setTimezone(shop_tz())->format('Y-m-d H:i');
}

function reports_export(): never
{
    require_role('owner');
    $what = v_enum($_GET, 'what', ['items', 'movements'], 'items');

    if ($what === 'items') {
        $fields = setting_fields(); // one extra column per custom category
        $paths = category_paths();
        $head = array_merge(['id', 'name', 'kind', 'type', 'color', 'size', 'category', 'capacity_ml', 'sku', 'unit', 'qty', 'min_qty', 'cost', 'value', 'active', 'created_at (IST)'], array_column($fields, 'name'));
        $rows = q('SELECT * FROM items ORDER BY name, id')->fetchAll();
        $map = function ($r) use ($fields, $paths) {
            $extra = (array)extra_out($r['extra'] ?? null);
            return array_merge([$r['id'], $r['name'], $r['kind'], $r['type'], $r['color'], $r['size'], $paths[$r['category_id']] ?? '', $r['capacity_ml'], $r['sku'], $r['unit'],
                num($r['qty']), num($r['min_qty']), $r['cost'], round((float)$r['qty'] * (float)$r['cost'], 2), $r['active'], local_time($r['created_at'])],
                array_map(fn($f) => $extra[$f['id']] ?? '', $fields));
        };
    } else {
        $where = [];
        $params = [];
        if (($from = query_str('from', 10)) !== null) {
            $where[] = 'm.created_at >= ?';
            $params[] = local_day_start_utc($from);
        }
        if (($to = query_str('to', 10)) !== null) {
            $where[] = 'm.created_at < ?';
            $params[] = local_day_start_utc($to, 1);
        }
        $head = ['id', 'time (IST)', 'item_id', 'item', 'qty_delta', 'reason', 'note', 'user', 'recorded_at (IST)'];
        $rows = q(MOVEMENT_SELECT . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY m.created_at, m.id', $params)->fetchAll();
        $map = fn($r) => [$r['id'], local_time($r['created_at']), $r['item_id'], $r['item_name'], num($r['qty_delta']),
            $r['reason'], $r['note'], $r['user_name'], local_time($r['recorded_at'])];
    }

    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="boxstock-' . $what . '-' . date('Ymd') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // BOM so Excel shows Hindi correctly
    fputcsv($out, $head);
    foreach ($rows as $r) {
        fputcsv($out, array_map('csv_cell', $map($r)));
    }
    fclose($out);
    exit;
}

// ---------- meta ----------

function setting_list(string $key): array
{
    $v = q('SELECT v FROM settings WHERE k = ?', [$key])->fetchColumn();
    $list = $v === false ? [] : json_decode((string)$v, true);
    return is_array($list) ? array_values(array_filter($list, 'is_string')) : [];
}

function meta_get(): never
{
    current_user();
    $reasons = [];
    foreach (REASONS as $code => $r) {
        $reasons[] = ['code' => $code, 'sign' => $r['sign'], 'min_role' => $r['min'], 'label_en' => $r['en'], 'label_hi' => $r['hi']];
    }
    respond([
        'reasons' => $reasons,
        'types' => setting_list('types'),
        'colors' => setting_list('colors'),
        'kinds' => setting_list('kinds'),
        'sizes' => setting_list('sizes'),
        'fields' => setting_fields(),
        'categories' => categories_all(), // the tree, also at GET /categories
        'logos' => logos_out(),
        'units' => UNITS,
        'roles' => array_keys(ROLE_RANK),
    ]);
}

/** Every option list by key: kinds, types, colors, sizes, and field:<id> for custom categories. */
function meta_lists(): array
{
    $lists = [];
    foreach (array_keys(META_LISTS) as $k) {
        $lists[$k] = setting_list($k);
    }
    foreach (setting_fields() as $f) {
        $lists['field:' . $f['id']] = $f['options'];
    }
    return $lists;
}

/** Option logos as stored: {listKey: {option: "uploads/items/<hex>_t.jpg"}}. */
function setting_logos(): array
{
    $v = q("SELECT v FROM settings WHERE k = 'logos'")->fetchColumn();
    $d = $v === false ? null : json_decode((string)$v, true);
    return is_array($d) ? $d : [];
}

function save_logos(array $logos): void
{
    $logos = array_filter($logos); // drop lists left with no logos
    q("INSERT INTO settings (k, v) VALUES ('logos', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [json_encode((object)array_map(fn($m) => (object)$m, $logos), JSON_UNESCAPED_UNICODE)]);
}

/** {listKey: {option: url}}, only for options still in their list. Objects even when empty or keyed "0". */
function logos_out(): object
{
    $lists = meta_lists();
    $out = [];
    foreach (setting_logos() as $key => $map) {
        foreach (is_array($map) && isset($lists[$key]) ? $map : [] as $opt => $path) {
            if (is_string($path) && in_array((string)$opt, $lists[$key], true)) {
                $out[$key][(string)$opt] = public_url($path);
            }
        }
    }
    return (object)array_map(fn($m) => (object)$m, $out);
}

/** {list, option} from a request, checked against the current lists. */
function logo_target(array $d): array
{
    $key = is_string($d['list'] ?? null) ? $d['list'] : '';
    $list = meta_lists()[$key] ?? throw invalid('list', 'Unknown category list');
    $option = v_str($d, 'option', 40, true);
    if (!in_array($option, $list, true)) {
        throw new ApiError(404, 'not_found', "\"$option\" is not in the list", ['field' => 'option']);
    }
    return [$key, $option];
}

/** POST /meta/logo (multipart: list, option, photo): set or replace one option's logo. Saved as a 300 px JPEG. */
function meta_logo(): never
{
    require_role('manager');
    [$key, $option] = logo_target($_POST);
    $path = new_upload_name() . '_t.jpg';
    if (!imagejpeg(resize_image(uploaded_image(), 300), API_ROOT . "/$path", 85)) {
        throw new RuntimeException('Could not save logo');
    }
    $logos = setting_logos();
    delete_upload($logos[$key][$option] ?? null);
    $logos[$key][$option] = $path;
    save_logos($logos);
    meta_get();
}

/** DELETE /meta/logo?list=&option= */
function meta_logo_delete(): never
{
    require_role('manager');
    [$key, $option] = logo_target($_GET);
    $logos = setting_logos();
    delete_upload($logos[$key][$option] ?? null);
    unset($logos[$key][$option]);
    save_logos($logos);
    meta_get();
}

/** Managed category lists: settings key => [items column, max length]. */
const META_LISTS = ['types' => ['type', 40], 'colors' => ['color', 30], 'kinds' => ['kind', 40], 'sizes' => ['size', 30]];

/** Validate a list of names and store it, dropping case-insensitive duplicates. */
function save_setting_list(string $key, mixed $list): void
{
    if (!is_array($list) || !array_is_list($list) || count($list) > 100) {
        throw invalid($key, "$key must be a list of up to 100 names");
    }
    $clean = [];
    foreach ($list as $v) {
        $name = v_str(['v' => $v], 'v', META_LISTS[$key][1], true);
        $clean[mb_strtolower($name)] ??= $name;
    }
    q('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [$key, json_encode(array_values($clean), JSON_UNESCAPED_UNICODE)]);
}

/** The owner's own categories (beyond kind/type/colour/size): [{id, name, options}]. Item values live in items.extra by id. */
function setting_fields(): array
{
    $v = q("SELECT v FROM settings WHERE k = 'fields'")->fetchColumn();
    $list = $v === false ? null : json_decode((string)$v, true);
    $out = [];
    foreach (is_array($list) ? $list : [] as $f) {
        if (is_array($f) && is_string($f['id'] ?? null) && is_string($f['name'] ?? null)) {
            $out[] = ['id' => $f['id'], 'name' => $f['name'], 'options' => array_values(array_filter((array)($f['options'] ?? []), 'is_string'))];
        }
    }
    return $out;
}

/** Validate and store the whole list of custom categories. New ones (no id) get a fresh id; ids never change, so renaming a category keeps item values. */
function save_fields(mixed $list): void
{
    if (!is_array($list) || !array_is_list($list) || count($list) > 20) {
        throw invalid('fields', 'fields must be a list of up to 20 categories');
    }
    $known = array_column(setting_fields(), 'id');
    $out = [];
    $seen = [];
    foreach ($list as $f) {
        if (!is_array($f)) {
            throw invalid('fields', 'Each category needs a name');
        }
        $name = v_str($f, 'name', 30, true);
        $lower = mb_strtolower($name);
        if (isset($seen['n:' . $lower]) || in_array($lower, ['name', 'kind', 'type', 'colour', 'color', 'size', 'unit'], true)) {
            throw invalid('fields', "There is already a category called \"$name\"");
        }
        $id = $f['id'] ?? null;
        if ($id === null || $id === '') {
            $id = 'f' . bin2hex(random_bytes(4));
        } elseif (!is_string($id) || !in_array($id, $known, true) || isset($seen['i:' . $id])) {
            throw invalid('fields', 'Unknown category id');
        }
        $seen['n:' . $lower] = $seen['i:' . $id] = true;
        $opts = $f['options'] ?? [];
        if (!is_array($opts) || !array_is_list($opts) || count($opts) > 100) {
            throw invalid('fields', "$name: options must be a list of up to 100 names");
        }
        $clean = [];
        foreach ($opts as $o) {
            $s = v_str(['option' => $o], 'option', 40, true);
            $clean[mb_strtolower($s)] ??= $s;
        }
        $out[] = ['id' => $id, 'name' => $name, 'options' => array_values($clean)];
    }
    q('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', ['fields', json_encode($out, JSON_UNESCAPED_UNICODE)]);
}

/** PUT /meta {types?, colors?, kinds?, sizes?, fields?}: replace whole lists (add / remove / reorder). Items keep their values. */
function meta_update(): never
{
    require_role('manager');
    $d = body();
    foreach (array_keys(META_LISTS) as $key) {
        if (array_key_exists($key, $d)) {
            save_setting_list($key, $d[$key]);
        }
    }
    if (array_key_exists('fields', $d)) {
        save_fields($d['fields']);
    }
    meta_get();
}

/**
 * POST /meta/rename {list, from, to}: rename a list entry and every item that uses it. Renaming onto an existing name merges the two.
 * list is one of META_LISTS, or "field:<id>" for an option of a custom category.
 */
function meta_rename(): never
{
    require_role('manager');
    $d = body();
    $key = is_string($d['list'] ?? null) ? $d['list'] : '';
    $custom = preg_match('/^field:(f[a-f0-9]{8})$/', $key, $m) ? $m[1] : null; // id is checked by the regex, so it is safe inside a JSON path
    if ($custom === null && !isset(META_LISTS[$key])) {
        throw invalid('list', 'list must be one of: ' . implode(', ', array_keys(META_LISTS)) . ', or field:<id>');
    }
    $max = $custom ? 40 : META_LISTS[$key][1];
    $from = v_str($d, 'from', $max, true);
    $to = v_str($d, 'to', $max, true);

    if ($custom) {
        $fields = setting_fields();
        $i = array_search($custom, array_column($fields, 'id'), true);
        if ($i === false) {
            throw new ApiError(404, 'not_found', 'Category not found');
        }
        $list = $fields[$i]['options'];
    } else {
        $list = setting_list($key);
    }
    if (!in_array($from, $list, true)) {
        throw new ApiError(404, 'not_found', "\"$from\" is not in the list", ['field' => 'from']);
    }
    $renamed = array_map(fn($v) => $v === $from ? $to : $v, $list);

    $pdo = db();
    $pdo->beginTransaction();
    try {
        if ($custom) {
            $fields[$i]['options'] = $renamed;
            save_fields($fields);
            $path = '$.' . $custom;
            $n = q('UPDATE items SET extra = JSON_SET(extra, ?, ?) WHERE JSON_UNQUOTE(JSON_EXTRACT(extra, ?)) = ?', [$path, $to, $path, $from])->rowCount();
        } else {
            save_setting_list($key, $renamed);
            $col = META_LISTS[$key][0]; // from the constant, never from input
            $n = q("UPDATE items SET $col = ? WHERE $col = ?", [$to, $from])->rowCount();
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    // The logo follows the option. Merging onto a name that has its own logo keeps that one.
    $logos = setting_logos();
    if (isset($logos[$key][$from]) && $from !== $to) {
        if (isset($logos[$key][$to])) {
            delete_upload($logos[$key][$from]);
        } else {
            $logos[$key][$to] = $logos[$key][$from];
        }
        unset($logos[$key][$from]);
        save_logos($logos);
    }
    $list = $custom ? setting_fields()[$i]['options'] : setting_list($key);
    respond(['list' => $list, 'items_updated' => $n]);
}

function health(): never
{
    q('SELECT 1');
    respond(['status' => 'ok', 'time' => gmdate('Y-m-d\TH:i:s\Z')]);
}
