<?php
// Category tree. An item sits in one leaf category. Read by everyone; managers and the owner edit it.
// Nothing is ever deleted: DELETE deactivates, so items and history keep their category.
declare(strict_types=1);

/** Categories as a flat list in display order (clients build the tree from parent_id). All of them, or just one. */
function categories_all(?int $id = null): array
{
    $counts = q('SELECT category_id, COUNT(*) FROM items WHERE active = 1 AND category_id IS NOT NULL GROUP BY category_id')->fetchAll(PDO::FETCH_KEY_PAIR);
    $rows = $id === null
        ? q('SELECT * FROM categories ORDER BY sort_order, id')->fetchAll()
        : q('SELECT * FROM categories WHERE id = ?', [$id])->fetchAll();
    return array_map(fn($r) => [
        'id' => (int)$r['id'],
        'parent_id' => $r['parent_id'] === null ? null : (int)$r['parent_id'],
        'name_en' => $r['name_en'],
        'name_hi' => $r['name_hi'],
        'default_unit' => $r['default_unit'],
        'sort_order' => (int)$r['sort_order'],
        'is_active' => (bool)(int)$r['is_active'],
        'item_count' => (int)($counts[$r['id']] ?? 0), // active items directly in it
    ], $rows);
}

function find_category(int $id): ?array
{
    return q('SELECT * FROM categories WHERE id = ?', [$id])->fetch() ?: null;
}

/** "Mithai Box > Basic Box > 500g" for every category id. */
function category_paths(): array
{
    $rows = q('SELECT id, parent_id, name_en FROM categories')->fetchAll(PDO::FETCH_UNIQUE);
    $paths = [];
    foreach ($rows as $id => $r) {
        $names = [];
        for ($c = $id; $c !== null && isset($rows[$c]) && count($names) < 10; $c = $rows[$c]['parent_id']) {
            array_unshift($names, $rows[$c]['name_en']);
        }
        $paths[$id] = implode(' > ', $names);
    }
    return $paths;
}

/** An item's category: an active leaf (no active sub-categories), or null for none. */
function v_category(array $d): ?int
{
    $v = $d['category_id'] ?? null;
    if ($v === null || $v === '') {
        return null;
    }
    $id = filter_var($v, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $cat = $id ? find_category($id) : null;
    if (!$cat || !(int)$cat['is_active']) {
        throw invalid('category_id', 'Pick an active category');
    }
    if (q('SELECT 1 FROM categories WHERE parent_id = ? AND is_active = 1 LIMIT 1', [$id])->fetchColumn()) {
        throw new ApiError(422, 'category_not_leaf', 'Pick the last level of the category', ['field' => 'category_id']);
    }
    return $id;
}

/** Sibling names differ (case is ignored by the collation). */
function check_category_name(?int $parentId, string $name, int $exceptId = 0): void
{
    if (q('SELECT 1 FROM categories WHERE parent_id <=> ? AND name_en = ? AND id <> ?', [$parentId, $name, $exceptId])->fetchColumn()) {
        throw new ApiError(409, 'category_exists', "There is already a category called \"$name\" here", ['field' => 'name_en']);
    }
}

function categories_list(): never
{
    current_user();
    respond(categories_all());
}

/** POST /categories {parent_id?, name_en, name_hi?, default_unit?, sort_order?}. Unit defaults to the parent's. */
function categories_create(): never
{
    require_role('manager');
    $d = body();
    $parentId = null;
    $parent = null;
    if (($d['parent_id'] ?? null) !== null) {
        $parentId = filter_var($d['parent_id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 0;
        $parent = find_category($parentId) ?? throw new ApiError(404, 'not_found', 'Parent category not found', ['field' => 'parent_id']);
        // Items sit only in leaf categories, so one that holds items cannot get sub-categories.
        if (q('SELECT 1 FROM items WHERE category_id = ? AND active = 1 LIMIT 1', [$parentId])->fetchColumn()) {
            throw new ApiError(409, 'category_has_items', 'This category has items. Move them to another category first.', ['field' => 'parent_id']);
        }
    }
    $name = v_str($d, 'name_en', 60, true);
    check_category_name($parentId, $name);
    $sort = v_num($d, 'sort_order', -1e6, 1e6)
        ?? (int)q('SELECT COALESCE(MAX(sort_order), 0) + 10 FROM categories WHERE parent_id <=> ?', [$parentId])->fetchColumn();
    q(
        'INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) VALUES (?, ?, ?, ?, ?)',
        [$parentId, $name, v_str($d, 'name_hi', 60), v_enum($d, 'default_unit', UNITS, $parent['default_unit'] ?? 'pcs'), (int)$sort]
    );
    respond(categories_all((int)db()->lastInsertId())[0], 201);
}

/** PUT /categories/{id} {name_en?, name_hi?, default_unit?, sort_order?, is_active?}. A new default unit only applies to items added later. */
function categories_update(string $id): never
{
    require_role('manager');
    $cat = find_category((int)$id) ?? throw new ApiError(404, 'not_found', 'Category not found');
    $d = body();
    $f = [];
    if (array_key_exists('name_en', $d)) {
        $f['name_en'] = v_str($d, 'name_en', 60, true);
        check_category_name($cat['parent_id'] === null ? null : (int)$cat['parent_id'], $f['name_en'], (int)$cat['id']);
    }
    if (array_key_exists('name_hi', $d)) $f['name_hi'] = v_str($d, 'name_hi', 60);
    if (array_key_exists('default_unit', $d)) $f['default_unit'] = v_enum($d, 'default_unit', UNITS) ?? throw invalid('default_unit', 'default_unit is required');
    if (array_key_exists('sort_order', $d)) $f['sort_order'] = (int)v_num($d, 'sort_order', -1e6, 1e6, true);
    if (array_key_exists('is_active', $d)) $f['is_active'] = v_bool($d, 'is_active') ? 1 : 0;
    if (!$f) {
        throw new ApiError(422, 'validation_error', 'Nothing to update');
    }
    $sets = implode(', ', array_map(fn($c) => "$c = ?", array_keys($f))); // column names from the code above, never from input
    q("UPDATE categories SET $sets WHERE id = ?", [...array_values($f), (int)$cat['id']]);
    respond(categories_all((int)$cat['id'])[0]);
}

/** DELETE /categories/{id}: deactivate. It leaves the pickers; items in it keep it. PUT is_active:true brings it back. */
function categories_delete(string $id): never
{
    require_role('manager');
    find_category((int)$id) ?? throw new ApiError(404, 'not_found', 'Category not found');
    q('UPDATE categories SET is_active = 0 WHERE id = ?', [(int)$id]);
    respond(categories_all((int)$id)[0]);
}
