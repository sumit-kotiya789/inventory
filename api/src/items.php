<?php
// Items: list, get, create, update, deactivate, photo upload.
declare(strict_types=1);

const UNITS = ['pcs', 'kg', 'g', 'ltr', 'ml', 'bundle'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_COUNT = 7;
const UPLOAD_DIR = 'uploads/items';

/** "Low" means a minimum is set and stock is at or below it. */
const LOW_SQL = '(i.min_qty > 0 AND i.qty <= i.min_qty)';

/** $photos: this item's item_photos rows (primary first); loaded when not given. */
function item_out(array $r, array $user, ?array $photos = null): array
{
    $photos ??= photos_by_item([(int)$r['id']])[(int)$r['id']];
    $primary = $photos[0] ?? null;
    $qty = num($r['qty']);
    $min = num($r['min_qty']);
    $out = [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'category_id' => $r['category_id'] === null ? null : (int)$r['category_id'],
        'kind' => $r['kind'],
        'type' => $r['type'],
        'color' => $r['color'],
        'size' => $r['size'],
        'capacity_ml' => $r['capacity_ml'],
        'extra' => extra_out($r['extra'] ?? null),
        'sku' => $r['sku'],
        'unit' => $r['unit'],
        'qty' => $qty,
        'min_qty' => $min,
        'low' => $min > 0 && $qty <= $min,
        'photo_url' => public_url($primary['file_path'] ?? null), // the primary photo, as before multi-photo
        'thumb_url' => public_url($primary['thumb_path'] ?? null),
        'photos' => array_map(fn($p) => [
            'id' => (int)$p['id'],
            'url' => public_url($p['file_path']),
            'thumb_url' => public_url($p['thumb_path']),
            'is_primary' => (bool)(int)$p['is_primary'],
        ], $photos),
        'showcase' => (bool)(int)$r['showcase'],
        'featured' => (bool)(int)$r['featured'],
        'price' => $r['price'] === null ? null : (float)$r['price'], // what customers see, so not hidden from staff
        'about' => $r['about'],
        'active' => (bool)(int)$r['active'],
        'created_at' => iso($r['created_at']),
        'updated_at' => iso($r['updated_at']),
    ];
    // Cost is never sent to staff (server-side, whatever the app shows).
    if (role_at_least($user, 'manager')) {
        $out['cost'] = $r['cost'] === null ? null : (float)$r['cost'];
    }
    return $out;
}

/** item_photos rows by item id: primary first, then in the order the manager set. */
function photos_by_item(array $ids): array
{
    $out = array_fill_keys($ids, []);
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        foreach (q("SELECT * FROM item_photos WHERE item_id IN ($in) ORDER BY is_primary DESC, sort_order, id", array_values($ids))->fetchAll() as $p) {
            $out[(int)$p['item_id']][] = $p;
        }
    }
    return $out;
}

/** item_out for many rows, with their photos loaded in one query. */
function items_out(array $rows, array $user): array
{
    $photos = photos_by_item(array_map(fn($r) => (int)$r['id'], $rows));
    return array_map(fn($r) => item_out($r, $user, $photos[(int)$r['id']]), $rows);
}

/** Values of the owner's own categories, {fieldId: value}. Always a JSON object, even when empty. */
function extra_out(?string $json): object
{
    $d = $json ? json_decode($json, true) : null;
    return (object)(is_array($d) ? array_filter($d, 'is_string') : []);
}

/** Check custom category values against the categories defined in settings. Values for unknown ids are dropped. */
function v_extra(array $d): ?string
{
    $v = $d['extra'] ?? null;
    if ($v === null) {
        return null;
    }
    if (!is_array($v) || ($v && array_is_list($v))) {
        throw invalid('extra', 'extra must be an object of category values');
    }
    $ids = array_column(setting_fields(), 'id');
    $clean = [];
    foreach ($v as $id => $val) {
        if (in_array((string)$id, $ids, true) && ($s = v_str(['value' => $val], 'value', 40)) !== null) {
            $clean[(string)$id] = $s;
        }
    }
    return $clean ? json_encode($clean, JSON_UNESCAPED_UNICODE) : null;
}

function find_item(int $id): ?array
{
    return q('SELECT * FROM items WHERE id = ?', [$id])->fetch() ?: null;
}

function items_list(): never
{
    $user = current_user();
    $where = [];
    $params = [];

    $active = $_GET['active'] ?? '1';
    if (!role_at_least($user, 'manager') || $active === '1') {
        $where[] = 'i.active = 1';
    } elseif ($active === '0') {
        $where[] = 'i.active = 0';
    } // 'all' => no filter (manager+)

    if (($s = query_str('q', 80)) !== null) {
        $like = '%' . addcslashes($s, '%_\\') . '%';
        $where[] = '(i.name LIKE ? OR i.sku LIKE ? OR i.kind LIKE ? OR i.type LIKE ? OR i.color LIKE ? OR i.size LIKE ? OR i.extra LIKE ?)';
        array_push($params, $like, $like, $like, $like, $like, $like, $like);
    }
    foreach (['type' => 40, 'color' => 30] as $col => $max) {
        if (($v = query_str($col, $max)) !== null) {
            $where[] = "i.$col = ?";
            $params[] = $v;
        }
    }
    if (($kind = v_str($_GET, 'kind', 40)) !== null) {
        $where[] = 'i.kind = ?';
        $params[] = $kind;
    }
    if (($_GET['low'] ?? '') === '1') {
        $where[] = LOW_SQL;
    }

    $page = query_int('page', 1, 1, 100000);
    $per = query_int('per_page', 100, 1, 500);
    $sqlWhere = $where ? 'WHERE ' . implode(' AND ', $where) : '';
    $total = (int)q("SELECT COUNT(*) FROM items i $sqlWhere", $params)->fetchColumn();
    $rows = q("SELECT i.* FROM items i $sqlWhere ORDER BY i.name, i.id LIMIT $per OFFSET " . (($page - 1) * $per), $params)->fetchAll();

    respond([
        'items' => items_out($rows, $user),
        'page' => $page,
        'per_page' => $per,
        'total' => $total,
    ]);
}

function items_get(string $id): never
{
    $user = current_user();
    $row = find_item((int)$id);
    if (!$row || (!(int)$row['active'] && !role_at_least($user, 'manager'))) {
        throw new ApiError(404, 'not_found', 'Item not found');
    }
    respond(item_out($row, $user));
}

/** Validated item fields from a request body. $partial = only keys present are checked. */
function item_fields(array $d, bool $partial): array
{
    if (array_key_exists('qty', $d)) {
        throw new ApiError(422, 'qty_readonly', 'Stock cannot be edited directly. Use In/Out or Adjust.', ['field' => 'qty']);
    }
    $f = [];
    $has = fn(string $k) => !$partial || array_key_exists($k, $d);
    if ($has('name')) $f['name'] = v_str($d, 'name', 120, true);
    if ($has('category_id')) $f['category_id'] = v_category($d);
    if ($has('kind')) $f['kind'] = v_str($d, 'kind', 40); // free text; the suggestion list is managed in settings ("kinds")
    if ($has('type')) $f['type'] = v_str($d, 'type', 40);
    if ($has('color')) $f['color'] = v_str($d, 'color', 30);
    if ($has('size')) $f['size'] = v_str($d, 'size', 30);
    if ($has('capacity_ml')) $f['capacity_ml'] = v_capacity($d);
    if ($has('extra')) $f['extra'] = v_extra($d); // replaces all custom category values
    if ($has('sku')) $f['sku'] = v_str($d, 'sku', 60);
    if ($has('unit')) $f['unit'] = v_enum($d, 'unit', UNITS, $partial ? 'pcs' : null); // create: null = the category's default
    if ($has('min_qty')) $f['min_qty'] = v_num($d, 'min_qty', 0, 1e9) ?? 0;
    if ($has('cost')) $f['cost'] = v_num($d, 'cost', 0, 1e8);
    if ($has('showcase')) $f['showcase'] = (v_bool($d, 'showcase') ?? true) ? 1 : 0;
    if ($has('featured')) $f['featured'] = v_bool($d, 'featured') ? 1 : 0;
    if ($has('price')) $f['price'] = v_num($d, 'price', 0, 1e7);
    if ($has('about')) $f['about'] = v_str($d, 'about', 500);
    if ($partial && array_key_exists('active', $d)) $f['active'] = v_bool($d, 'active') ? 1 : 0;
    return $f;
}

/** Capacity in ml (containers): a whole number, or a range like 500-750. */
function v_capacity(array $d): ?string
{
    $v = v_str($d, 'capacity_ml', 15);
    if ($v !== null && !preg_match('/^\d{1,6}(-\d{1,6})?$/', $v)) {
        throw invalid('capacity_ml', 'Capacity must be in ml, like 250 or 500-750');
    }
    return $v;
}

function items_create(): never
{
    $user = require_role('manager');
    $d = body();
    $f = item_fields($d, false);
    $f['unit'] ??= $f['category_id'] !== null ? find_category($f['category_id'])['default_unit'] : 'pcs'; // the item can override it
    $uuid = isset($d['client_uuid']) ? v_uuid($d['client_uuid']) : null;
    $opening = v_num($d, 'opening_qty', 0, 1e9) ?? 0;
    if ($f['unit'] === 'pcs' && floor($opening) != $opening) {
        throw invalid('opening_qty', 'Pieces must be a whole number');
    }

    // Offline clients retry: same client_uuid returns the item created the first time.
    if ($uuid && ($existing = q('SELECT * FROM items WHERE client_uuid = ?', [$uuid])->fetch())) {
        respond(item_out($existing, $user) + ['duplicate' => true]);
    }

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $cols = array_keys($f);
        q(
            'INSERT INTO items (client_uuid, ' . implode(', ', $cols) . ') VALUES (?' . str_repeat(', ?', count($cols)) . ')',
            array_merge([$uuid], array_values($f))
        );
        $id = (int)$pdo->lastInsertId();
        if ($opening > 0) {
            q("INSERT INTO stock_movements (client_uuid, item_id, qty_delta, reason, note, user_id) VALUES (?, ?, ?, 'opening', 'Opening stock', ?)", [uuid4(), $id, $opening, $user['id']]);
            q('UPDATE items SET qty = qty + ? WHERE id = ?', [$opening, $id]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        if ($e instanceof PDOException && is_duplicate_key($e)) {
            if ($uuid && ($existing = q('SELECT * FROM items WHERE client_uuid = ?', [$uuid])->fetch())) {
                respond(item_out($existing, $user) + ['duplicate' => true]);
            }
            throw new ApiError(409, 'sku_taken', 'Another item already uses this SKU', ['field' => 'sku']);
        }
        throw $e;
    }
    respond(item_out(find_item($id), $user), 201);
}

function items_update(string $id): never
{
    $user = require_role('manager');
    $item = find_item((int)$id) ?? throw new ApiError(404, 'not_found', 'Item not found');
    $d = body();
    if (is_scalar($d['category_id'] ?? null) && (string)$d['category_id'] === (string)$item['category_id']) {
        unset($d['category_id']); // unchanged: saving other fields must work even if its category was deactivated since
    }
    $f = item_fields($d, true);
    if (!$f) {
        throw new ApiError(422, 'validation_error', 'Nothing to update');
    }
    $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($f)));
    try {
        q("UPDATE items SET $sets WHERE id = ?", array_merge(array_values($f), [(int)$id]));
    } catch (PDOException $e) {
        if (is_duplicate_key($e)) {
            throw new ApiError(409, 'sku_taken', 'Another item already uses this SKU', ['field' => 'sku']);
        }
        throw $e;
    }
    respond(item_out(find_item((int)$id), $user));
}

function items_delete(string $id): never
{
    $user = require_role('manager');
    if (!find_item((int)$id)) {
        throw new ApiError(404, 'not_found', 'Item not found');
    }
    q('UPDATE items SET active = 0 WHERE id = ?', [(int)$id]); // soft delete: history must keep pointing at it
    respond(item_out(find_item((int)$id), $user));
}

// ---------- photo ----------

/** Copy onto a white canvas no larger than $max px on the long side (also flattens PNG/WebP transparency). */
function resize_image(GdImage $src, int $max): GdImage
{
    $w = imagesx($src);
    $h = imagesy($src);
    $scale = min(1, $max / max($w, $h));
    $nw = max(1, (int)round($w * $scale));
    $nh = max(1, (int)round($h * $scale));
    $dst = imagecreatetruecolor($nw, $nh);
    imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    return $dst;
}

/** Where the showcase keeps its trimmed copy of a photo. The name has the shape .htaccess lets through: 32 hex characters. */
function card_path(string $thumbPath): string
{
    return UPLOAD_DIR . '/' . md5("card:$thumbPath") . '.jpg';
}

function delete_upload(?string $path): void
{
    // Only ever delete our own generated files.
    if ($path && preg_match('#^uploads/items/[a-f0-9]{32}(_t)?\.jpg$#', $path) && is_file(API_ROOT . '/' . $path)) {
        @unlink(API_ROOT . '/' . $path);
        $card = API_ROOT . '/' . card_path($path); // the showcase's trimmed copy
        if (is_file($card)) {
            @unlink($card);
        }
    }
}

/** The image sent in the "photo" field, checked by its bytes. Anything else is a 4xx. */
function uploaded_image(): GdImage
{
    if (!function_exists('imagecreatefromstring')) {
        throw new RuntimeException('PHP GD extension is not enabled');
    }

    $file = $_FILES['photo'] ?? null;
    if (!is_array($file) || is_array($file['error'] ?? null)) {
        throw invalid('photo', 'Send one image in the "photo" field');
    }
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $file['size'] > PHOTO_MAX_BYTES) {
        throw new ApiError(413, 'photo_too_large', 'Photo must be 2 MB or smaller');
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw invalid('photo', 'Photo upload failed, try again');
    }

    // Trust the bytes, not the filename or the client's Content-Type.
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    if (!in_array($mime, PHOTO_TYPES, true)) {
        throw invalid('photo', 'Photo must be JPEG, PNG or WebP');
    }
    $size = @getimagesize($file['tmp_name']);
    if (!$size || $size[0] < 1 || $size[1] < 1 || $size[0] * $size[1] > 40_000_000) {
        throw invalid('photo', 'Photo is not a readable image');
    }
    $src = @imagecreatefromstring((string)file_get_contents($file['tmp_name']));
    if (!$src) {
        throw invalid('photo', 'Photo is not a readable image');
    }
    return $src;
}

/** A fresh random name (no extension) in the uploads folder, which is created if missing. */
function new_upload_name(): string
{
    $dir = API_ROOT . '/' . UPLOAD_DIR;
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        throw new RuntimeException("Cannot create $dir");
    }
    return UPLOAD_DIR . '/' . bin2hex(random_bytes(16));
}

/** Re-encode the uploaded "photo" to fresh JPEGs (1000 px + 300 px thumb): strips metadata and anything hidden in the original. */
function save_photo_files(): array
{
    $src = uploaded_image();
    $name = new_upload_name();
    $files = ["$name.jpg", "{$name}_t.jpg"];
    if (!imagejpeg(resize_image($src, 1000), API_ROOT . "/$files[0]", 82) || !imagejpeg(resize_image($src, 300), API_ROOT . "/$files[1]", 78)) {
        throw new RuntimeException('Could not save photo');
    }
    return $files;
}

/** Run $fn in a transaction that holds the item's row lock, so photo changes to one item happen one at a time. */
function with_item_lock(int $itemId, callable $fn): mixed
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        if (!q('SELECT id FROM items WHERE id = ? FOR UPDATE', [$itemId])->fetch()) {
            throw new ApiError(404, 'not_found', 'Item not found');
        }
        $r = $fn();
        $pdo->commit();
        return $r;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/** POST /items/{id}/photo: the single-photo upload of app v1.0.5. Replaces the primary photo, or adds the first one. */
function items_photo(string $id): never
{
    $user = require_role('manager');
    $itemId = (int)$id;
    find_item($itemId) ?? throw new ApiError(404, 'not_found', 'Item not found');
    [$file, $thumb] = save_photo_files();
    $old = with_item_lock($itemId, function () use ($itemId, $file, $thumb) {
        $old = q('SELECT * FROM item_photos WHERE item_id = ? AND is_primary = 1', [$itemId])->fetch();
        if ($old) {
            q('UPDATE item_photos SET file_path = ?, thumb_path = ? WHERE id = ?', [$file, $thumb, $old['id']]);
        } else {
            q('INSERT INTO item_photos (item_id, file_path, thumb_path, is_primary) VALUES (?, ?, ?, 1)', [$itemId, $file, $thumb]);
        }
        return $old;
    });
    if ($old) {
        delete_upload($old['file_path']);
        delete_upload($old['thumb_path']);
    }
    respond(item_out(find_item($itemId), $user));
}

/** POST /items/{id}/photos (multipart: photo, client_uuid?): add one photo, at most PHOTO_MAX_COUNT. The first one becomes primary. */
function photos_add(string $id): never
{
    $user = require_role('manager');
    $itemId = (int)$id;
    find_item($itemId) ?? throw new ApiError(404, 'not_found', 'Item not found');
    // Offline clients retry: the same client_uuid is answered with the photo saved the first time.
    $uuid = ($_POST['client_uuid'] ?? '') !== '' ? v_uuid($_POST['client_uuid']) : null;
    $saved = fn() => $uuid !== null && q('SELECT 1 FROM item_photos WHERE client_uuid = ?', [$uuid])->fetchColumn();
    if ($saved()) {
        respond(item_out(find_item($itemId), $user) + ['duplicate' => true]);
    }
    [$file, $thumb] = save_photo_files();
    try {
        with_item_lock($itemId, function () use ($itemId, $uuid, $file, $thumb) {
            $n = q('SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), -1) AS last FROM item_photos WHERE item_id = ?', [$itemId])->fetch();
            if ((int)$n['n'] >= PHOTO_MAX_COUNT) {
                throw new ApiError(409, 'photo_limit', 'An item can have at most ' . PHOTO_MAX_COUNT . ' photos');
            }
            q(
                'INSERT INTO item_photos (item_id, client_uuid, file_path, thumb_path, sort_order, is_primary) VALUES (?, ?, ?, ?, ?, ?)',
                [$itemId, $uuid, $file, $thumb, (int)$n['last'] + 1, (int)$n['n'] === 0 ? 1 : 0]
            );
        });
    } catch (Throwable $e) {
        delete_upload($file);
        delete_upload($thumb);
        if ($e instanceof PDOException && is_duplicate_key($e) && $saved()) {
            respond(item_out(find_item($itemId), $user) + ['duplicate' => true]);
        }
        throw $e;
    }
    respond(item_out(find_item($itemId), $user), 201);
}

/** PUT /items/{id}/photos {order?: [photo ids, all of them], primary_id?}: reorder, choose the primary photo, or both. */
function photos_update(string $id): never
{
    $user = require_role('manager');
    $itemId = (int)$id;
    $d = body();
    if (!isset($d['order']) && !isset($d['primary_id'])) {
        throw new ApiError(422, 'validation_error', 'Send order or primary_id');
    }
    with_item_lock($itemId, function () use ($itemId, $d) {
        $ids = array_map('intval', q('SELECT id FROM item_photos WHERE item_id = ?', [$itemId])->fetchAll(PDO::FETCH_COLUMN));
        if (isset($d['order'])) {
            $order = is_array($d['order']) && array_is_list($d['order']) ? array_map(fn($v) => filter_var($v, FILTER_VALIDATE_INT), $d['order']) : [];
            [$a, $b] = [$order, $ids];
            sort($a);
            sort($b);
            if ($a !== $b) {
                throw invalid('order', 'order must list every photo of this item once');
            }
            foreach ($order as $i => $pid) {
                q('UPDATE item_photos SET sort_order = ? WHERE id = ?', [$i, $pid]);
            }
        }
        if (isset($d['primary_id'])) {
            $pid = filter_var($d['primary_id'], FILTER_VALIDATE_INT);
            if (!in_array($pid, $ids, true)) {
                throw new ApiError(404, 'not_found', 'Photo not found', ['field' => 'primary_id']);
            }
            q('UPDATE item_photos SET is_primary = 0 WHERE item_id = ?', [$itemId]); // two steps: the unique key allows one primary at a time
            q('UPDATE item_photos SET is_primary = 1 WHERE id = ?', [$pid]);
        }
    });
    respond(item_out(find_item($itemId), $user));
}

/** DELETE /items/{id}/photos/{photoId}. Deleting the primary makes the next photo in order the primary. */
function photos_delete(string $id, string $photoId): never
{
    $user = require_role('manager');
    $itemId = (int)$id;
    $p = with_item_lock($itemId, function () use ($itemId, $photoId) {
        $p = q('SELECT * FROM item_photos WHERE id = ? AND item_id = ?', [(int)$photoId, $itemId])->fetch();
        if (!$p) {
            throw new ApiError(404, 'not_found', 'Photo not found');
        }
        q('DELETE FROM item_photos WHERE id = ?', [$p['id']]);
        if ((int)$p['is_primary']) {
            q('UPDATE item_photos SET is_primary = 1 WHERE item_id = ? ORDER BY sort_order, id LIMIT 1', [$itemId]);
        }
        return $p;
    });
    delete_upload($p['file_path']);
    delete_upload($p['thumb_path']);
    respond(item_out(find_item($itemId), $user));
}
