<?php
// Customer showcase: what anyone can see in the app without logging in, and the owner's choices behind it.
// Only categories on the list are shown, so a new category (raw materials, say) is never public by accident.
declare(strict_types=1);

/** Stored under settings "showcase": {sections: [{category_id, place}], headline, whatsapp, phone, address}. */
function showcase_settings(): array
{
    $v = q("SELECT v FROM settings WHERE k = 'showcase'")->fetchColumn();
    $d = $v === false ? null : json_decode((string)$v, true);
    $d = is_array($d) ? $d : [];
    $sections = [];
    foreach (is_array($d['sections'] ?? null) ? $d['sections'] : [] as $s) {
        if (is_int($s['category_id'] ?? null)) {
            $sections[] = ['category_id' => $s['category_id'], 'place' => ($s['place'] ?? '') === 'more' ? 'more' : 'front'];
        }
    }
    $text = fn(string $k) => is_string($d[$k] ?? null) && $d[$k] !== '' ? $d[$k] : null;
    return ['sections' => $sections, 'headline' => $text('headline'), 'whatsapp' => $text('whatsapp'), 'phone' => $text('phone'), 'address' => $text('address')];
}

/**
 * A photo without the white margin around the product, for the cards and the popup: {url, ratio}. Made once, on first use;
 * the photo itself is never changed. A photo that does not stand on white is only made smaller.
 */
function card_photo(array $p): ?array
{
    if (!function_exists('imagecreatefromjpeg')) {
        return null; // the app then shows the thumb as it is
    }
    $card = card_path($p['thumb_path']);
    $file = API_ROOT . "/$card";
    if (!is_file($file)) {
        $src = is_file(API_ROOT . '/' . $p['file_path']) ? @imagecreatefromjpeg(API_ROOT . '/' . $p['file_path']) : false;
        if (!$src) {
            return null;
        }
        $tmp = $file . '.' . bin2hex(random_bytes(4));
        if (!@imagejpeg(resize_image(trim_white($src), 800), $tmp, 84) || !@rename($tmp, $file)) {
            return null;
        }
    }
    $size = @getimagesize($file);
    return $size && $size[1] ? ['url' => public_url($card), 'ratio' => round($size[0] / $size[1], 3)] : null;
}

/** Cut an even white border down to a small margin. Only when all four corners are white, so a normal photo stays whole. */
function trim_white(GdImage $src): GdImage
{
    $s = resize_image($src, 160);
    [$w, $h] = [imagesx($s), imagesy($s)];
    $white = function (int $x, int $y) use ($s): bool {
        $c = imagecolorat($s, $x, $y);
        return min($c >> 16 & 255, $c >> 8 & 255, $c & 255) >= 246;
    };
    if (!$white(0, 0) || !$white($w - 1, 0) || !$white(0, $h - 1) || !$white($w - 1, $h - 1)) {
        return $src;
    }
    [$x0, $y0, $x1, $y1] = [$w, $h, -1, -1];
    for ($y = 0; $y < $h; $y++) {
        for ($x = 0; $x < $w; $x++) {
            if (!$white($x, $y)) {
                [$x0, $y0, $x1, $y1] = [min($x0, $x), min($y0, $y), max($x1, $x), max($y1, $y)];
            }
        }
    }
    if ($x1 < 0) {
        return $src; // all white
    }
    $k = imagesx($src) / $w;
    $x = max(0, (int)floor(($x0 - 3) * $k));
    $y = max(0, (int)floor(($y0 - 3) * $k));
    $cut = imagecrop($src, ['x' => $x, 'y' => $y, 'width' => min(imagesx($src), (int)ceil(($x1 + 4) * $k)) - $x, 'height' => min(imagesy($src), (int)ceil(($y1 + 4) * $k)) - $y]);
    return $cut ?: $src;
}

/**
 * GET /showcase: public. Sections in the owner's order ("front" = on the first page, "more" = listed at its end), the
 * categories they use, and their items with the count in stock. Alert levels, cost and SKU are never part of it.
 */
function showcase_get(): never
{
    $set = showcase_settings();
    $cats = q('SELECT id, parent_id, name_en, name_hi, sort_order FROM categories WHERE is_active = 1')->fetchAll(PDO::FETCH_UNIQUE);
    $sections = array_values(array_filter($set['sections'], fn($s) => isset($cats[$s['category_id']])));
    $isSection = array_flip(array_column($sections, 'category_id'));

    // The section a category shows under: itself or its nearest ancestor on the list. Null when none is, or one above it is turned off.
    $sectionOf = function (?int $id) use ($cats, $isSection): ?int {
        $found = null;
        for ($n = 0; $id !== null && $n < 10; $n++) {
            if (!isset($cats[$id])) {
                return null;
            }
            $found ??= isset($isSection[$id]) ? $id : null;
            $id = $cats[$id]['parent_id'] === null ? null : (int)$cats[$id]['parent_id'];
        }
        return $found;
    };

    $rows = [];
    foreach (q('SELECT id, name, category_id, type, color, size, capacity_ml, price, about, featured, qty, unit FROM items
        WHERE active = 1 AND showcase = 1 AND category_id IS NOT NULL')->fetchAll() as $r) {
        if (($r['section'] = $sectionOf((int)$r['category_id'])) !== null) {
            $rows[] = $r;
        }
    }
    $photos = photos_by_item(array_map(fn($r) => (int)$r['id'], $rows));

    // Featured first, then items with a photo, then as in the category tree.
    $rank = fn(array $r) => [-(int)$r['featured'], $photos[(int)$r['id']] ? 0 : 1, (int)$cats[$r['category_id']]['sort_order'], mb_strtolower($r['name']), (int)$r['id']];
    usort($rows, fn($a, $b) => $rank($a) <=> $rank($b));

    $used = $isSection + array_flip(array_map(fn($r) => (int)$r['category_id'], $rows));
    respond([
        'shop' => array_diff_key($set, ['sections' => 1]),
        'sections' => $sections,
        'categories' => array_map(fn($id) => ['id' => $id, 'name_en' => $cats[$id]['name_en'], 'name_hi' => $cats[$id]['name_hi']], array_keys($used)),
        'items' => array_map(fn($r) => [
            'id' => (int)$r['id'],
            'section_id' => $r['section'],
            'category_id' => (int)$r['category_id'],
            'name' => $r['name'],
            'type' => $r['type'],
            'color' => $r['color'],
            'size' => $r['size'],
            'capacity_ml' => $r['capacity_ml'],
            'price' => $r['price'] === null ? null : (float)$r['price'],
            'about' => $r['about'],
            'featured' => (bool)(int)$r['featured'],
            'available' => (float)$r['qty'] > 0,
            'qty' => (float)$r['qty'],
            'unit' => $r['unit'],
            'photos' => array_map(fn($p) => ['url' => public_url($p['file_path']), 'thumb_url' => public_url($p['thumb_path']), 'card' => card_photo($p)], $photos[(int)$r['id']]),
        ], $rows),
    ]);
}

/** PUT /showcase {sections?, headline?, whatsapp?, phone?, address?}: only the keys sent change. Answers like GET. */
function showcase_update(): never
{
    require_role('manager');
    $d = body();
    $set = showcase_settings();
    if (array_key_exists('sections', $d)) {
        $list = $d['sections'];
        if (!is_array($list) || !array_is_list($list) || count($list) > 50) {
            throw invalid('sections', 'sections must be a list of up to 50 categories');
        }
        $clean = [];
        foreach ($list as $s) {
            $s = is_array($s) ? $s : [];
            $id = filter_var($s['category_id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if (!$id || !find_category($id)) {
                throw invalid('sections', 'Unknown category');
            }
            $clean[$id] ??= ['category_id' => $id, 'place' => v_enum($s, 'place', ['front', 'more'], 'front')];
        }
        $set['sections'] = array_values($clean);
    }
    foreach (['headline' => 80, 'address' => 200] as $k => $max) {
        if (array_key_exists($k, $d)) {
            $set[$k] = v_str($d, $k, $max);
        }
    }
    foreach (['whatsapp', 'phone'] as $k) {
        if (array_key_exists($k, $d)) {
            $set[$k] = ($d[$k] ?? '') === '' ? null : (norm_phone($d[$k]) ?? throw invalid($k, 'Phone must be 10-15 digits'));
        }
    }
    q("INSERT INTO settings (k, v) VALUES ('showcase', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [json_encode($set, JSON_UNESCAPED_UNICODE)]);
    showcase_get();
}
