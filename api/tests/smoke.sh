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
  [ -n "${4:-}" ] && args+=(-H 'Content-Type: application/json' --data "$4")
  CODE="$(curl "${args[@]}")"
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
