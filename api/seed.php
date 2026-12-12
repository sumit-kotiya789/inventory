<?php
// CLI: php seed.php [--schema]
//   --schema  also creates tables from schema.sql (handy when the mysql client is not installed)
// Creates the first owner from OWNER_* in .env (if that phone is new) and, with SEED_DEMO=1,
// demo box items when the items table is empty. Safe to run again.
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/src/lib.php';
load_env(__DIR__ . '/.env');

$pdo = db();

if (in_array('--schema', $argv, true)) {
    $sql = (string)file_get_contents(__DIR__ . '/schema.sql');
    $sql = preg_replace('/^\s*--.*$/m', '', $sql);
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) {
        $pdo->exec($stmt);
    }
    echo "Schema applied.\n";
}

// ---- first owner ----
$phone = norm_phone(env('OWNER_PHONE', ''));
$pin = (string)env('OWNER_PIN', '');
if ($phone === null || !valid_pin($pin)) {
    fwrite(STDERR, "Set OWNER_PHONE (10-15 digits) and OWNER_PIN (4-6 digits) in .env\n");
    exit(1);
}
$owner = q('SELECT id FROM users WHERE phone = ?', [$phone])->fetchColumn();
if ($owner) {
    echo "Owner $phone already exists (id $owner).\n";
} else {
    q("INSERT INTO users (name, phone, pin_hash, role) VALUES (?, ?, ?, 'owner')", [env('OWNER_NAME', 'Owner'), $phone, password_hash($pin, PASSWORD_DEFAULT)]);
    $owner = (int)$pdo->lastInsertId();
    echo "Created owner $phone (id $owner).\n";
}

// ---- demo items ----
if (env('SEED_DEMO', '0') === '1' && (int)q('SELECT COUNT(*) FROM items')->fetchColumn() === 0) {
    $demo = [
        // name, type, color, size, min_qty, cost, opening qty
        ['Kaju Katli Box 500g', 'Window', 'Gold', '500 g', 25, 18.50, 142],
        ['Royal Hamper Basket', 'Hamper', 'Red', 'Large', 25, 120.00, 18],
        ['Motichoor Ladoo Box 1kg', 'Square', 'Orange', '1 kg', 30, 22.00, 96],
        ['Soan Papdi Box 250g', 'Square', 'Pink', '250 g', 20, 9.75, 7],
        ['Dry Fruit Drawer Box', 'Drawer', 'Maroon', '500 g', 15, 45.00, 64],
        ['Barfi Window Box 1kg', 'Window', 'Red', '1 kg', 25, 24.00, 120],
    ];
    $pdo->beginTransaction();
    foreach ($demo as [$name, $type, $color, $size, $min, $cost, $qty]) {
        q("INSERT INTO items (name, kind, type, color, size, unit, min_qty, cost) VALUES (?, 'box', ?, ?, ?, 'pcs', ?, ?)", [$name, $type, $color, $size, $min, $cost]);
        $id = (int)$pdo->lastInsertId();
        q("INSERT INTO stock_movements (client_uuid, item_id, qty_delta, reason, note, user_id) VALUES (?, ?, ?, 'opening', 'Demo opening stock', ?)", [uuid4(), $id, $qty, $owner]);
        q('UPDATE items SET qty = qty + ? WHERE id = ?', [$qty, $id]);
    }
    $pdo->commit();
    echo 'Added ' . count($demo) . " demo items.\n";
}

echo "Done.\n";
