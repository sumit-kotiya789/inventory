#!/usr/bin/env bash
# Box Stock API smoke test.
#
#   BASE=http://127.0.0.1:8765/api OWNER_PHONE=9999999999 OWNER_PIN=1234 bash api/tests/smoke.sh
#
# Needs bash, curl and php (php is only used to read JSON). Creates its own manager, staff
# and item with unique phone numbers / SKU per run, so it can run against a dev DB repeatedly.
# Expects exactly one active owner (the seeded one) for the "last owner" checks.
set -u

BASE="${BASE:-http://127.0.0.1:8765/api}"
OWNER_PHONE="${OWNER_PHONE:-9999999999}"
OWNER_PIN="${OWNER_PIN:-1234}"
PHPN="${PHP:-php} -n"   # -n: no php.ini, so startup warnings never mix into the output

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASS=0
FAIL=0
R6="$(date +%s)"; R6="${R6: -6}"
MGR_PHONE="811${R6}1"
STAFF_PHONE="811${R6}2"
RL_PHONE="811${R6}9"

# req METHOD PATH [TOKEN] [JSON] -> sets CODE and BODY
req() {
  local args=(-s -o "$TMP/body" -w '%{http_code}' -X "$1" "$BASE$2")
  [ -n "${3:-}" ] && args+=(-H "Authorization: Bearer $3")
  # body through stdin: on Windows, non-ASCII text in a curl argument is mangled by the code page
  [ -n "${4:-}" ] && args+=(-H 'Content-Type: application/json' --data-binary @-)
  CODE="$(printf '%s' "${4:-}" | curl "${args[@]}")"
  BODY="$(cat "$TMP/body")"
}

# upload TOKEN FILE MIME -> sets CODE and BODY
upload() {
  # cd + relative name: Git Bash on Windows does not translate /tmp paths inside -F values
  CODE="$(cd "$(dirname "$2")" && curl -s -o body -w '%{http_code}' -H "Authorization: Bearer $1" -F "photo=@$(basename "$2");type=$3" "$BASE/items/$ITEM/photo")"
  BODY="$(cat "$TMP/body")"
}

# j data.user.role -> value at that path in $BODY ("__missing__" if absent)
j() {
  printf '%s' "$BODY" | $PHPN -r '
    $d = json_decode(stream_get_contents(STDIN), true);
    foreach (explode(".", $argv[1]) as $k) {
      if (!is_array($d) || !array_key_exists($k, $d)) { echo "__missing__"; exit; }
      $d = $d[$k];
    }
    echo is_bool($d) ? ($d ? "true" : "false") : (is_array($d) ? json_encode($d) : ($d === null ? "null" : $d));' "$1"
}

check() { # name expected actual
  if [ "$2" = "$3" ]; then
    PASS=$((PASS + 1)); echo "  ok    $1"
  else
    FAIL=$((FAIL + 1)); echo "  FAIL  $1 (expected '$2', got '$3')"; echo "        body: ${BODY:0:300}"
  fi
}

# pcount -> "photos/primaries" of the item in $BODY; pids -> its photo ids in order, comma separated
pcount() { printf '%s' "$BODY" | $PHPN -r '$p = json_decode(stream_get_contents(STDIN), true)["data"]["photos"] ?? []; echo count($p), "/", count(array_filter($p, fn($x) => $x["is_primary"]));'; }
pids() { printf '%s' "$BODY" | $PHPN -r 'echo implode(",", array_column(json_decode(stream_get_contents(STDIN), true)["data"]["photos"] ?? [], "id"));'; }

uuid() { $PHPN -r '$b=random_bytes(16);$b[6]=chr(ord($b[6])&0x0f|0x40);$b[8]=chr(ord($b[8])&0x3f|0x80);echo vsprintf("%s%s-%s-%s-%s-%s%s%s",str_split(bin2hex($b),4));'; }
mv() { printf '{"client_uuid":"%s","item_id":%s,"qty_delta":%s,"reason":"%s","note":"%s"}' "$1" "$2" "$3" "$4" "${5:-}"; }
login() { req POST /auth/login "" "$(printf '{"phone":"%s","pin":"%s"}' "$1" "$2")"; }

echo "Box Stock smoke test against $BASE"

echo "== health + auth"
req GET /health
check "health 200" 200 "$CODE"
login "$OWNER_PHONE" "$OWNER_PIN"
check "owner login 200" 200 "$CODE"
OWNER="$(j data.token)"
OWNER_ID="$(j data.user.id)"
check "owner role" owner "$(j data.user.role)"
req GET /auth/me "$OWNER"
check "me with token 200" 200 "$CODE"
req GET /auth/me
check "me without token 401" 401 "$CODE"
req GET /auth/me "not.a.token"
check "me with bad token 401" 401 "$CODE"
login "$OWNER_PHONE" "12"
check "malformed PIN 422" 422 "$CODE"

echo "== users (owner)"
req POST /users "$OWNER" "$(printf '{"name":"Smoke Manager","phone":"%s","pin":"2468","role":"manager"}' "$MGR_PHONE")"
check "create manager 201" 201 "$CODE"
MGR_ID="$(j data.id)"
req POST /users "$OWNER" "$(printf '{"name":"Smoke Staff","phone":"%s","pin":"1357","role":"staff"}' "$STAFF_PHONE")"
check "create staff 201" 201 "$CODE"
STAFF_ID="$(j data.id)"
req POST /users "$OWNER" "$(printf '{"name":"Dup","phone":"%s","pin":"1357"}' "$STAFF_PHONE")"
check "duplicate phone 409" 409 "$CODE"
login "$MGR_PHONE" 2468
check "manager login 200" 200 "$CODE"
MGR="$(j data.token)"
login "$STAFF_PHONE" 1357
check "staff login 200" 200 "$CODE"
STAFF="$(j data.token)"

echo "== items (manager)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Box %s","type":"Window","color":"Gold","size":"500 g","sku":"SMOKE-%s","min_qty":5,"cost":12.5,"opening_qty":10}' "$R6" "$R6")"
check "create item 201" 201 "$CODE"
ITEM="$(j data.id)"
check "opening qty 10" 10 "$(j data.qty)"
req POST /items "$MGR" '{"name":"Direct qty","qty":5}'
check "direct qty edit rejected 422" 422 "$CODE"
check "  code qty_readonly" qty_readonly "$(j error.code)"
req POST /items "$MGR" "$(printf '{"name":"Dup SKU","sku":"SMOKE-%s"}' "$R6")"
check "duplicate SKU 409" 409 "$CODE"
req PUT "/items/$ITEM" "$MGR" '{"min_qty":4,"size":"500g"}'
check "update item 200" 200 "$CODE"
CU="$(uuid)"
req POST /items "$MGR" "$(printf '{"client_uuid":"%s","name":"Offline Box %s"}' "$CU" "$R6")"
check "create with client_uuid 201" 201 "$CODE"
req POST /items "$MGR" "$(printf '{"client_uuid":"%s","name":"Offline Box %s"}' "$CU" "$R6")"
check "same client_uuid replay 200" 200 "$CODE"
check "  duplicate flag" true "$(j data.duplicate)"

echo "== units"
req POST /items "$MGR" "$(printf '{"name":"Smoke Cup %s","unit":"ml"}' "$R6")"
check "item in ml 201" 201 "$CODE"
check "  unit ml" ml "$(j data.unit)"
req POST /items "$MGR" '{"name":"Bad unit","unit":"box"}'
check "unknown unit 422" 422 "$CODE"
req GET /meta "$STAFF"
check "meta lists 6 units" '["pcs","kg","g","ltr","ml","bundle"]' "$(j data.units)"

echo "== stock in/out (staff)"
U1="$(uuid)"
req POST /stock/move "$STAFF" "$(mv "$U1" "$ITEM" 5 purchase)"
check "stock in +5 201" 201 "$CODE"
check "  qty now 15" 15 "$(j data.item.qty)"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$ITEM" -3 sale)"
check "stock out -3 201" 201 "$CODE"
check "  qty now 12" 12 "$(j data.item.qty)"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$ITEM" -100 sale)"
check "negative stock rejected 409" 409 "$CODE"
check "  code insufficient_stock" insufficient_stock "$(j error.code)"
check "  available reported" 12 "$(j error.details.available)"
req POST /stock/move "$STAFF" "$(mv "$U1" "$ITEM" 5 purchase)"
check "duplicate uuid 200" 200 "$CODE"
check "  duplicate flag" true "$(j data.duplicate)"
check "  qty unchanged 12" 12 "$(j data.item.qty)"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$ITEM" -1 purchase)"
check "purchase with minus sign 422" 422 "$CODE"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$ITEM" 1.5 purchase)"
check "half piece 422" 422 "$CODE"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$ITEM" -2 adjust 'count fix')"
check "staff adjust 403" 403 "$CODE"
req POST /stock/move "$MGR" "$(mv "$(uuid)" "$ITEM" -2 adjust)"
check "adjust without note 422" 422 "$CODE"
req POST /stock/move "$MGR" "$(mv "$(uuid)" "$ITEM" -2 adjust 'physical count 10')"
check "manager adjust 201" 201 "$CODE"
check "  qty now 10" 10 "$(j data.item.qty)"

echo "== offline sync batch (staff)"
req POST /stock/sync "$STAFF" "$(printf '{"movements":[%s,%s,%s]}' "$(mv "$(uuid)" "$ITEM" -1 sale)" "$(mv "$(uuid)" "$ITEM" -999 sale)" "$(mv "$U1" "$ITEM" 5 purchase)")"
check "sync 200" 200 "$CODE"
check "  1 ok" 1 "$(j data.ok)"
check "  1 rejected" 1 "$(j data.rejected)"
check "  1 duplicate" 1 "$(j data.duplicate)"
check "  rejection reason" insufficient_stock "$(j data.results.1.error.code)"
check "  qty after sync 9" 9 "$(j data.results.0.item.qty)"

echo "== roles: cost hidden, manager endpoints blocked for staff"
req GET "/items?q=Smoke%20Box%20$R6" "$STAFF"
check "staff list items 200" 200 "$CODE"
check "  staff sees no cost" __missing__ "$(j data.items.0.cost)"
req GET "/items/$ITEM" "$STAFF"
check "  staff item detail has no cost" __missing__ "$(j data.cost)"
req GET "/items?q=Smoke%20Box%20$R6" "$MGR"
check "  manager sees cost" 12.5 "$(j data.items.0.cost)"
req POST /items "$STAFF" '{"name":"Not allowed"}'
check "staff create item 403" 403 "$CODE"
req PUT "/items/$ITEM" "$STAFF" '{"name":"Hacked"}'
check "staff edit item 403" 403 "$CODE"
req DELETE "/items/$ITEM" "$STAFF"
check "staff delete item 403" 403 "$CODE"
req GET /reports/summary "$STAFF"
check "staff summary 403" 403 "$CODE"
req GET /users "$STAFF"
check "staff users 403" 403 "$CODE"
req PUT /meta "$STAFF" '{"types":["X"]}'
check "staff edit meta 403" 403 "$CODE"
req GET /users "$MGR"
check "manager users 403" 403 "$CODE"
req GET /reports/export.csv "$MGR"
check "manager CSV export 403" 403 "$CODE"
req GET "/stock/history?user_id=$MGR_ID" "$STAFF"
check "staff history 200" 200 "$CODE"
OTHERS="$(printf '%s' "$BODY" | $PHPN -r '$d=json_decode(stream_get_contents(STDIN),true); echo count(array_filter($d["data"]["movements"], fn($m) => $m["user_id"] != (int)$argv[1]));' "$STAFF_ID")"
check "  staff sees only own entries" 0 "$OTHERS"
req GET "/stock/history?item_id=$ITEM" "$MGR"
check "manager history for item 200" 200 "$CODE"
check "  all 5 movements" 5 "$(j data.total)"

echo "== photo upload"
printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' | base64 -d > "$TMP/p.png"
printf 'just text, not an image' > "$TMP/fake.jpg"
head -c 2621440 /dev/zero > "$TMP/big.jpg"
upload "$STAFF" "$TMP/p.png" image/png
check "staff upload 403" 403 "$CODE"
upload "$MGR" "$TMP/fake.jpg" image/jpeg
check "fake image 422" 422 "$CODE"
upload "$MGR" "$TMP/big.jpg" image/jpeg
check "over 2 MB 413" 413 "$CODE"
upload "$MGR" "$TMP/p.png" image/png
check "manager upload 200" 200 "$CODE"
THUMB="$(j data.thumb_url)"
TH="$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$THUMB")"
check "  thumbnail served as jpeg" "200 image/jpeg" "$TH"
check "  it is the primary photo" "1/1" "$(pcount)"

echo "== multiple photos (max 7, exactly one primary)"
addphoto() { # TOKEN [CLIENT_UUID] -> CODE, BODY (adds p.png to $ITEM)
  local args=(-s -o body -w '%{http_code}' -H "Authorization: Bearer $1" -F "photo=@p.png;type=image/png")
  [ -n "${2:-}" ] && args+=(-F "client_uuid=$2")
  CODE="$(cd "$TMP" && curl "${args[@]}" "$BASE/items/$ITEM/photos")"
  BODY="$(cat "$TMP/body")"
}
addphoto "$STAFF"
check "staff adds photo 403" 403 "$CODE"
PU="$(uuid)"
addphoto "$MGR" "$PU"
check "manager adds 2nd photo 201" 201 "$CODE"
check "  2 photos, 1 primary" "2/1" "$(pcount)"
check "  first photo stays primary" "$THUMB" "$(j data.photos.0.thumb_url)"
addphoto "$MGR" "$PU"
check "same client_uuid replay 200" 200 "$CODE"
check "  duplicate flag" true "$(j data.duplicate)"
check "  still 2 photos" "2/1" "$(pcount)"
for n in 3 4 5 6 7; do
  addphoto "$MGR"
  check "photo #$n 201" 201 "$CODE"
done
check "  7 photos, 1 primary" "7/1" "$(pcount)"
addphoto "$MGR"
check "8th photo 409" 409 "$CODE"
check "  code photo_limit" photo_limit "$(j error.code)"
upload "$MGR" "$TMP/p.png" image/png
check "old single-photo upload replaces primary 200" 200 "$CODE"
check "  still 7, 1 primary" "7/1" "$(pcount)"
IDS="$(pids)"
P4="$(printf '%s' "$IDS" | cut -d, -f4)"
req PUT "/items/$ITEM/photos" "$STAFF" "{\"primary_id\":$P4}"
check "staff set primary 403" 403 "$CODE"
req PUT "/items/$ITEM/photos" "$MGR" "{\"primary_id\":$P4}"
check "set primary 200" 200 "$CODE"
check "  chosen photo is primary" "$P4" "$(j data.photos.0.id)"
check "  still exactly 1 primary" "7/1" "$(pcount)"
REV="$(printf '%s' "$IDS" | $PHPN -r 'echo implode(",", array_reverse(explode(",", stream_get_contents(STDIN))));')"
WANT="$(printf '%s' "$REV" | $PHPN -r '$p = $argv[1]; echo implode(",", array_merge([$p], array_diff(explode(",", stream_get_contents(STDIN)), [$p])));' "$P4")"
req PUT "/items/$ITEM/photos" "$MGR" "{\"order\":[$REV]}"
check "reorder 200" 200 "$CODE"
check "  new order kept (primary first)" "$WANT" "$(pids)"
req PUT "/items/$ITEM/photos" "$MGR" "{\"order\":[$P4]}"
check "reorder missing photos 422" 422 "$CODE"
req PUT "/items/$ITEM/photos" "$MGR" '{"primary_id":999999999}'
check "primary from another item 404" 404 "$CODE"
NEXT="$(printf '%s' "$WANT" | cut -d, -f2)"
req DELETE "/items/$ITEM/photos/$P4" "$STAFF"
check "staff delete photo 403" 403 "$CODE"
req DELETE "/items/$ITEM/photos/$P4" "$MGR"
check "delete primary 200" 200 "$CODE"
check "  6 left, 1 primary" "6/1" "$(pcount)"
check "  next in order became primary" "$NEXT" "$(j data.photos.0.id)"
check "  thumb_url follows the primary" "$(j data.photos.0.thumb_url)" "$(j data.thumb_url)"
req DELETE "/items/$ITEM/photos/$P4" "$MGR"
check "delete it again 404" 404 "$CODE"

echo "== reports"
req GET /reports/summary "$MGR"
check "manager summary 200" 200 "$CODE"
[ "$(j data.total_units)" != "__missing__" ] && check "  has total_units" yes yes || check "  has total_units" yes no
req GET /reports/export.csv "$OWNER"
check "owner CSV export 200" 200 "$CODE"
check "  CSV header" "id,name,kind" "$(printf '%s' "$BODY" | head -1 | sed 's/^\xEF\xBB\xBF//' | cut -d, -f1-3)"
req GET "/reports/export.csv?what=movements" "$OWNER"
check "owner movements CSV 200" 200 "$CODE"
req GET /meta "$STAFF"
check "meta 200" 200 "$CODE"

echo "== categories"
ORIG_SIZES="$(printf '%s' "$BODY" | $PHPN -r 'echo json_encode(json_decode(stream_get_contents(STDIN), true)["data"]["sizes"]);')"
req PUT /meta "$MGR" '{"sizes":["250 g","Smoke Size"]}'
check "manager edits size list 200" 200 "$CODE"
req PUT "/items/$ITEM" "$MGR" '{"size":"Smoke Size","kind":"Smoke Kind"}'
check "item takes any kind and size 200" 200 "$CODE"
req POST /meta/rename "$STAFF" '{"list":"sizes","from":"Smoke Size","to":"X"}'
check "staff rename 403" 403 "$CODE"
req POST /meta/rename "$MGR" '{"list":"sizes","from":"Not There","to":"X"}'
check "rename unknown name 404" 404 "$CODE"
req POST /meta/rename "$MGR" '{"list":"sizes","from":"Smoke Size","to":"Smoke Size 2"}'
check "rename 200" 200 "$CODE"
check "  one item updated" 1 "$(j data.items_updated)"
req GET "/items/$ITEM" "$MGR"
check "  item has the new name" "Smoke Size 2" "$(j data.size)"
echo "== option logos"
logo() { # TOKEN OPTION -> CODE, BODY (logo for a "sizes" option)
  CODE="$(cd "$TMP" && curl -s -o body -w '%{http_code}' -H "Authorization: Bearer $1" -F list=sizes -F "option=$2" -F "photo=@p.png;type=image/png" "$BASE/meta/logo")"
  BODY="$(cat "$TMP/body")"
}
logo "$STAFF" "Smoke Size 2"
check "staff logo upload 403" 403 "$CODE"
logo "$MGR" "Not There"
check "logo for unknown option 404" 404 "$CODE"
logo "$MGR" "Smoke Size 2"
check "manager logo upload 200" 200 "$CODE"
LOGO="$(j "data.logos.sizes.Smoke Size 2")"
check "  logo served as jpeg" "200 image/jpeg" "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$LOGO")"
req POST /meta/rename "$MGR" '{"list":"sizes","from":"Smoke Size 2","to":"Smoke Size 3"}'
req GET /meta "$STAFF"
check "  logo follows a rename" "$LOGO" "$(j "data.logos.sizes.Smoke Size 3")"
req DELETE "/meta/logo?list=sizes&option=Smoke%20Size%203" "$MGR"
check "logo delete 200" 200 "$CODE"
check "  logo gone" "__missing__" "$(j "data.logos.sizes.Smoke Size 3")"

req PUT /meta "$MGR" "{\"sizes\":$ORIG_SIZES}"
check "size list restored" 200 "$CODE"

echo "== custom categories"
req GET /meta "$MGR"
ORIG_FIELDS="$(printf '%s' "$BODY" | $PHPN -r 'echo json_encode(json_decode(stream_get_contents(STDIN), true)["data"]["fields"]);')"
NEWF="$(printf '%s' "$ORIG_FIELDS" | $PHPN -r '$f = json_decode(stream_get_contents(STDIN), true); $f[] = ["name" => "Smoke Flavour " . $argv[1], "options" => ["Kesar", "Pista"]]; echo json_encode(["fields" => $f]);' "$R6")"
req PUT /meta "$STAFF" "$NEWF"
check "staff adds category 403" 403 "$CODE"
req PUT /meta "$MGR" "$NEWF"
check "manager adds category 200" 200 "$CODE"
FID="$(printf '%s' "$BODY" | $PHPN -r '$d = json_decode(stream_get_contents(STDIN), true); foreach ($d["data"]["fields"] as $f) if ($f["name"] === "Smoke Flavour " . $argv[1]) echo $f["id"];' "$R6")"
[[ "$FID" =~ ^f[a-f0-9]{8}$ ]] && check "  server gave it an id" yes yes || check "  server gave it an id" yes "$FID"
req PUT "/items/$ITEM" "$MGR" "{\"extra\":{\"$FID\":\"Kesar\",\"fnotreal1\":\"x\"}}"
check "item gets a custom value 200" 200 "$CODE"
check "  value saved" Kesar "$(j "data.extra.$FID")"
check "  unknown category dropped" __missing__ "$(j data.extra.fnotreal1)"
req POST /meta/rename "$MGR" "{\"list\":\"field:$FID\",\"from\":\"Kesar\",\"to\":\"Kesar Pista\"}"
check "rename custom option 200" 200 "$CODE"
check "  one item updated" 1 "$(j data.items_updated)"
req GET "/items/$ITEM" "$MGR"
check "  item value renamed" "Kesar Pista" "$(j "data.extra.$FID")"
req PUT /meta "$MGR" "{\"fields\":$ORIG_FIELDS}"
check "categories restored" 200 "$CODE"

echo "== category tree"
catid() { # NAME [PARENT_ID] -> id of that category in $BODY (a list of categories)
  printf '%s' "$BODY" | $PHPN -r 'foreach (json_decode(stream_get_contents(STDIN), true)["data"] as $c) if ($c["name_en"] === $argv[1] && ($argv[2] === "" || $c["parent_id"] == $argv[2])) { echo $c["id"]; break; }' "$1" "${2:-}"
}
req GET /categories "$STAFF"
check "staff reads the tree 200" 200 "$CODE"
C_BOX="$(catid 'Mithai Box')"; C_BASIC="$(catid 'Basic Box' "$C_BOX")"; C_500="$(catid 500g "$C_BASIC")"
C_RIB="$(catid Ribbons)"; C_HAMPER="$(catid 'Gift Hamper')"
[ -n "$C_500" ] && check "  seeded Mithai Box > Basic Box > 500g" yes yes || check "  seeded Mithai Box > Basic Box > 500g" yes no
[ -n "$C_HAMPER" ] && check "  seeded Gift Hamper" yes yes || check "  seeded Gift Hamper" yes no
req GET /meta "$STAFF"
check "  tree is in /meta too" yes "$([ "$(j data.categories)" != __missing__ ] && echo yes)"
req POST /categories "$STAFF" '{"name_en":"Nope"}'
check "staff adds category 403" 403 "$CODE"
req POST /categories "$MGR" "$(printf '{"name_en":"Smoke Cat %s","default_unit":"kg"}' "$R6")"
check "manager adds root 201" 201 "$CODE"
C_ROOT="$(j data.id)"
req POST /categories "$MGR" "{\"parent_id\":$C_ROOT,\"name_en\":\"Leaf\"}"
check "add sub-category 201" 201 "$CODE"
C_LEAF="$(j data.id)"
check "  takes the parent's unit" kg "$(j data.default_unit)"
req POST /categories "$MGR" "{\"parent_id\":$C_ROOT,\"name_en\":\"LEAF\"}"
check "same name under same parent 409" 409 "$CODE"
req POST /categories "$MGR" '{"parent_id":999999999,"name_en":"Orphan"}'
check "unknown parent 404" 404 "$CODE"
req PUT "/categories/$C_LEAF" "$STAFF" '{"name_en":"X"}'
check "staff renames category 403" 403 "$CODE"
req PUT "/categories/$C_LEAF" "$MGR" '{"name_en":"Smoke Leaf","name_hi":"पत्ता","sort_order":5}'
check "rename + reorder 200" 200 "$CODE"
check "  hindi name saved" "पत्ता" "$(j data.name_hi)"
check "  sort order saved" 5 "$(j data.sort_order)"
req POST /items "$MGR" "{\"name\":\"On a branch\",\"category_id\":$C_ROOT}"
check "item on a non-leaf 422" 422 "$CODE"
check "  code category_not_leaf" category_not_leaf "$(j error.code)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Leaf Item %s","category_id":%s,"capacity_ml":"500-750"}' "$R6" "$C_LEAF")"
check "item on a leaf 201" 201 "$CODE"
LEAF_ITEM="$(j data.id)"
check "  category saved" "$C_LEAF" "$(j data.category_id)"
check "  capacity range saved" 500-750 "$(j data.capacity_ml)"
req POST /items "$MGR" '{"name":"Bad capacity","capacity_ml":"lots"}'
check "bad capacity 422" 422 "$CODE"
req POST /categories "$MGR" "{\"parent_id\":$C_LEAF,\"name_en\":\"Deeper\"}"
check "sub-category under one with items 409" 409 "$CODE"
req GET /categories "$STAFF"
check "  item counted on its category" 1 "$(printf '%s' "$BODY" | $PHPN -r 'foreach (json_decode(stream_get_contents(STDIN), true)["data"] as $c) if ($c["id"] == $argv[1]) echo $c["item_count"];' "$C_LEAF")"
req DELETE "/categories/$C_LEAF" "$STAFF"
check "staff deactivates 403" 403 "$CODE"
req DELETE "/categories/$C_LEAF" "$MGR"
check "deactivate 200" 200 "$CODE"
check "  inactive" false "$(j data.is_active)"
req POST /items "$MGR" "{\"name\":\"In a closed category\",\"category_id\":$C_LEAF}"
check "new item in inactive category 422" 422 "$CODE"
req PUT "/items/$LEAF_ITEM" "$MGR" "{\"name\":\"Smoke Leaf Item $R6 b\",\"category_id\":$C_LEAF}"
check "item keeps its inactive category on edit 200" 200 "$CODE"
req PUT "/categories/$C_LEAF" "$MGR" '{"is_active":true}'
check "reactivate 200" 200 "$CODE"

echo "== unit defaults from the category"
req POST /items "$MGR" "$(printf '{"name":"Smoke Ribbon %s","category_id":%s}' "$R6" "$C_RIB")"
check "ribbon without unit 201" 201 "$CODE"
check "  unit bundle (Ribbons default)" bundle "$(j data.unit)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Ribbon Roll %s","category_id":%s,"unit":"pcs"}' "$R6" "$C_RIB")"
check "  item overrides it: pcs" pcs "$(j data.unit)"
req POST /items "$MGR" "$(printf '{"name":"Smoke 500g Box %s","category_id":%s}' "$R6" "$C_500")"
check "  box: pcs" pcs "$(j data.unit)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Kg Thing %s","category_id":%s}' "$R6" "$C_LEAF")"
check "  own category default: kg" kg "$(j data.unit)"
req PUT "/categories/$C_LEAF" "$MGR" '{"default_unit":"box"}'
check "unknown default unit 422" 422 "$CODE"
req DELETE "/categories/$C_ROOT" "$MGR"
check "test category turned off (keeps pickers clean) 200" 200 "$CODE"

echo "== hamper stock is manual (no parts taken out)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Part %s","opening_qty":20}' "$R6")"
PART="$(j data.id)"
req POST /items "$MGR" "$(printf '{"name":"Smoke Hamper %s","category_id":%s,"opening_qty":2,"min_qty":2}' "$R6" "$C_HAMPER")"
check "hamper item 201" 201 "$CODE"
HAMPER="$(j data.id)"
check "  at its alert level: low" true "$(j data.low)"
req GET "/items?low=1&q=Smoke%20Hamper%20$R6" "$STAFF"
check "  in the low-stock filter" 1 "$(j data.total)"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$HAMPER" 3 purchase)"
check "hamper in +3 201" 201 "$CODE"
check "  hamper qty 5" 5 "$(j data.item.qty)"
req POST /stock/move "$STAFF" "$(mv "$(uuid)" "$HAMPER" -1 sale)"
check "hamper sale -1 201" 201 "$CODE"
req GET "/items/$PART" "$STAFF"
check "  part qty untouched (20)" 20 "$(j data.qty)"
req GET "/stock/history?item_id=$PART" "$MGR"
check "  part has only its opening entry" 1 "$(j data.total)"
req GET "/stock/history?item_id=$HAMPER" "$MGR"
check "  hamper: opening + in + sale" 3 "$(j data.total)"

echo "== customer showcase"
req GET /showcase
check "public, no login 200" 200 "$CODE"
SHOW_BEFORE="$(printf '%s' "$BODY" | $PHPN -r '$d = json_decode(stream_get_contents(STDIN), true)["data"]; echo json_encode(["sections" => $d["sections"]] + $d["shop"], JSON_UNESCAPED_UNICODE);')"
# shown ITEM_ID -> that item in the public list as JSON, or "no"
shown() { req GET /showcase; printf '%s' "$BODY" | $PHPN -r 'foreach (json_decode(stream_get_contents(STDIN), true)["data"]["items"] as $i) if ($i["id"] == $argv[1]) { echo json_encode($i); exit; } echo "no";' "$1"; }
keys() { $PHPN -r 'echo implode(",", array_keys(json_decode($argv[1], true) ?: []));' "$1"; }
req POST /categories "$MGR" "$(printf '{"name_en":"Smoke Shelf %s"}' "$R6")"
SHELF="$(j data.id)"
req POST /categories "$MGR" "$(printf '{"parent_id":%s,"name_en":"Leaf"}' "$SHELF")"
SHELF_LEAF="$(j data.id)"
req POST /items "$MGR" "$(printf '{"name":"Shelf Box","category_id":%s,"cost":40,"price":120.5,"about":"Velvet lid","featured":true,"opening_qty":3,"min_qty":5}' "$SHELF_LEAF")"
SHELF_ITEM="$(j data.id)"
check "item keeps price" 120.5 "$(j data.price)"
check "  shown by default" true "$(j data.showcase)"
check "category not on the list: not public" no "$(shown "$SHELF_ITEM")"
req PUT /showcase "$STAFF" '{"headline":"x"}'
check "staff cannot change it 403" 403 "$CODE"
req PUT /showcase "" '{"headline":"x"}'
check "no login cannot change it 401" 401 "$CODE"
req PUT /showcase "$MGR" "$(printf '{"sections":[{"category_id":%s,"place":"front"}],"headline":"नमस्ते","whatsapp":"98765 43210"}' "$SHELF")"
check "manager sets sections 200" 200 "$CODE"
check "  headline kept" "नमस्ते" "$(j data.shop.headline)"
check "  number cleaned" 9876543210 "$(j data.shop.whatsapp)"
check "item under a listed category is public, with no cost or alert" "id,section_id,category_id,name,type,color,size,capacity_ml,price,about,featured,available,qty,unit,photos" "$(keys "$(shown "$SHELF_ITEM")")"
# a 100x100 white picture with a dark 40x20 box in the middle: the card copy is cut to the box, the photo is not
$PHPN -r '$raw = ""; for ($y = 0; $y < 100; $y++) { $raw .= "\0"; for ($x = 0; $x < 100; $x++) $raw .= $x >= 30 && $x < 70 && $y >= 40 && $y < 60 ? "\x20\x20\x60" : "\xff\xff\xff"; }
  $c = fn($t, $d) => pack("N", strlen($d)) . $t . $d . pack("N", crc32($t . $d));
  file_put_contents("php://stdout", "\x89PNG\r\n\x1a\n" . $c("IHDR", pack("NNCCCCC", 100, 100, 8, 2, 0, 0, 0)) . $c("IDAT", gzcompress($raw)) . $c("IEND", ""));' > "$TMP/margin.png"
ITEM_KEPT="$ITEM"; ITEM="$SHELF_ITEM"
upload "$MGR" "$TMP/margin.png" image/png
check "photo with a white margin 200" 200 "$CODE"
ITEM="$ITEM_KEPT"
CARD="$(shown "$SHELF_ITEM")"
cardf() { printf '%s' "$CARD" | $PHPN -r '$i = json_decode(stream_get_contents(STDIN), true); echo eval("return $argv[1];");' "$1"; }
check "  with its count in stock" "3 pcs" "$(cardf '"$i[qty] $i[unit]"')"
check "  card copy cut to the box" yes "$(cardf '($i["photos"][0]["card"]["ratio"] ?? 0) > 1.5 && $i["photos"][0]["card"]["ratio"] < 2 ? "yes" : "no"')"
check "  card copy is served" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$(cardf '$i["photos"][0]["card"]["url"]')")"
req GET "/items/$SHELF_ITEM" "$MGR"
req DELETE "/items/$SHELF_ITEM/photos/$(j data.photos.0.id)" "$MGR"
check "  gone with its photo" 404 "$(curl -s -o /dev/null -w '%{http_code}' "$(cardf '$i["photos"][0]["card"]["url"]')")"
req PUT "/items/$SHELF_ITEM" "$MGR" '{"showcase":false}'
check "hide one item 200" 200 "$CODE"
check "  no longer public" no "$(shown "$SHELF_ITEM")"
req PUT "/items/$SHELF_ITEM" "$MGR" '{"showcase":true}'
req PUT "/categories/$SHELF" "$MGR" '{"is_active":false}'
check "category turned off: not public" no "$(shown "$SHELF_ITEM")"
req PUT /showcase "$MGR" '{"sections":[{"category_id":999999999}]}'
check "unknown category 422" 422 "$CODE"
req PUT /showcase "$MGR" '{"whatsapp":"12"}'
check "bad number 422" 422 "$CODE"
req PUT /showcase "$MGR" "$SHOW_BEFORE"
check "put the shop's own settings back 200" 200 "$CODE"
req DELETE "/items/$SHELF_ITEM" "$MGR"

echo "== owner safety"
req PUT "/users/$OWNER_ID" "$OWNER" '{"role":"manager"}'
check "demote last owner 409" 409 "$CODE"
req PUT "/users/$OWNER_ID" "$OWNER" '{"active":false}'
check "block last owner 409" 409 "$CODE"
req DELETE "/users/$OWNER_ID" "$OWNER"
check "delete last owner 409" 409 "$CODE"
req PUT "/users/$STAFF_ID" "$OWNER" '{"pin":"9753"}'
check "reset staff PIN 200" 200 "$CODE"
req GET /auth/me "$STAFF"
check "  old staff token now 401" 401 "$CODE"
req PUT "/users/$STAFF_ID" "$OWNER" '{"active":false}'
check "block staff 200" 200 "$CODE"
login "$STAFF_PHONE" 9753
check "  blocked staff login 403" 403 "$CODE"
req DELETE "/users/$STAFF_ID" "$OWNER"
check "delete user with history 409" 409 "$CODE"

echo "== soft delete"
req DELETE "/items/$ITEM" "$MGR"
check "manager deactivate item 200" 200 "$CODE"
check "  active false" false "$(j data.active)"
req POST /stock/move "$MGR" "$(mv "$(uuid)" "$ITEM" 1 purchase)"
check "move on removed item 409" 409 "$CODE"

echo "== login rate limit (5 fails / 15 min)"
for i in 1 2 3 4 5; do
  login "$RL_PHONE" 0000
  check "wrong PIN #$i 401" 401 "$CODE"
done
login "$RL_PHONE" 0000
check "6th try 429" 429 "$CODE"

echo
echo "Passed: $PASS  Failed: $FAIL"
[ "$FAIL" -eq 0 ]
