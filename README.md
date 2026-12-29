# Box Stock

Inventory app for a mithai shop. Staff find a box by its photo and record stock **in** or **out** in three taps. The app works offline and syncs when the network returns. The same app opens on a customer showcase of the shop's boxes; staff log in from there to reach the stock and, for managers, the admin panel.

- `api/` is a PHP 8.1+ and MySQL REST API. It has no framework: one `index.php` entry, PDO prepared statements, and JWT auth.
- `app/` is a React Native app built with Expo SDK 58, TypeScript and expo-router. It targets Android first. It has Hindi and English text and one light theme, Clay, in Teal + Coral colours.

```
api/   index.php (router) · src/*.php · schema.sql · seed.php · tests/smoke.sh · uploads/items/
app/   src/app (screens) · src/lib (api, auth, offline sync, i18n, theme) · src/components
```

---

## 1. Run it locally

### API

Requirements: PHP 8.1+ with `pdo_mysql`, `gd` and `fileinfo`, Composer, and MySQL 8 or MariaDB 10.4+.

```bash
cd api
composer install
cp .env.example .env        # set DB_*, a random JWT_SECRET (32+ chars), OWNER_PHONE / OWNER_PIN
# create the database, e.g.  mysql -u root -e "CREATE DATABASE boxstock CHARACTER SET utf8mb4"
php seed.php --schema       # creates tables, the owner account, and 6 demo items (SEED_DEMO=1)
php -S 0.0.0.0:8765 -t . index.php
```

Check it with `curl http://127.0.0.1:8765/api/health`. The dev server answers both with and without the `/api` prefix.

Leave `PUBLIC_URL` empty in development: photo links are then built from the host each request came in on, so the same server works for `127.0.0.1`, the emulator (`10.0.2.2`) and a phone on Wi-Fi. In production it must be set (see section 2), because the Host header comes from the client.

**Windows / XAMPP notes**

- If GD is not enabled in `php.ini`, add `-d extension=gd` to the `php -S` command.
- Port 8080 is often taken by Apache, which is why 8765 is used.
- Use `0.0.0.0` (not `127.0.0.1`) when a real phone on Wi-Fi needs to reach the API.

**Smoke test** (bash, curl and php; 213 checks; safe to rerun on a dev database):

```bash
BASE=http://127.0.0.1:8765/api OWNER_PHONE=9999999999 OWNER_PIN=1234 bash api/tests/smoke.sh
```

### App

Requirements: Node 20+ and either the **Expo Go** app (SDK 58) on an Android phone or an Android emulator.

```bash
cd app
npm install                  # .npmrc sets legacy-peer-deps (react-dom peer noise in SDK 58)
cp .env.example .env         # set EXPO_PUBLIC_API_URL
npx expo start               # press a for the emulator, or scan the QR code with Expo Go
```

`EXPO_PUBLIC_API_URL` must be reachable **from the phone**:

| Where the app runs | URL |
|---|---|
| Android emulator, API on the same PC | `http://10.0.2.2:8765/api` |
| Phone on the same Wi-Fi | `http://<PC LAN IP>:8765/api` |
| Production | `https://stock.yourshop.in/api` |

The value is baked in at bundle time. Restart `npx expo start` after changing it.

Checks: `npm run typecheck`, `npm run lint`, `npx expo-doctor`.

**Review in a browser (no APK):**

```bash
# api/.env: CORS_ORIGINS=http://localhost:8081,http://<PC LAN IP>:8081
EXPO_PUBLIC_API_URL=http://<PC LAN IP>:8765/api npx expo start --web --port 8081
```

Open `http://localhost:8081`, or `http://<PC LAN IP>:8081` on a phone on the same Wi-Fi. The screens and the code are the same as the phone app, with three differences:

- `*.web.ts` files swap out what browsers lack: `storage.web.ts` uses localStorage instead of SQLite/SecureStore, and `sync.web.ts` has no offline queue (writes go straight to the API).
- `polyfills.web.ts` turns `Alert.alert` into the browser's confirm.
- Haptics do nothing.

The APK is unchanged by these files.

**Live preview on a phone (no APK):** install **Expo Go** from the Play Store. It runs this same dev server, and every saved change shows on the phone in a second or two, so the UI can be finalised before one APK build.

1. Phone and PC on the same Wi-Fi/router. Windows Firewall must allow `node.exe` (Metro, port 8081) and `php.exe` (API, port 8765) on Private networks; both are allowed on the shop PC.
2. Keep the dev server above running (`--web` is fine: one Metro serves the browser and Expo Go).
3. In Expo Go, tap **Enter URL manually** and type `exp://<PC LAN IP>:8081` (here `exp://192.168.1.50:8081`). The first load builds the Android bundle, about a minute.
4. Shake the phone for the dev menu (Reload).

Expo Go has every native module the app uses, so it behaves like the APK, offline queue included. The app icon, splash and name come from Expo Go, not the app.

Default login after seeding: phone `9999999999`, PIN `1234` (from `api/.env`). **Change the PIN in More, then Change PIN.**

---

## 2. Production (VPS: nginx + php-fpm + MySQL)

1. Clone the repo to `/var/www/boxstock`. In `api/`, run `composer install --no-dev -o`. Create `api/.env` with a strong `JWT_SECRET` (`openssl rand -hex 32`), a dedicated MySQL user, and `PUBLIC_URL=https://stock.yourshop.in/api`. Set `CORS_ORIGINS=` empty, because the Android app needs no CORS.
2. Run `php api/seed.php --schema` once, with `SEED_DEMO=0` for a real shop.
3. Run `chown -R www-data:www-data api/uploads/items` so PHP can write photos, and nothing else.
4. In php.ini, set `upload_max_filesize = 3M` and `post_max_size = 4M`, enable `pdo_mysql`, `gd` and `fileinfo`, and keep `display_errors = Off`.
5. Get HTTPS with certbot. Back up the database daily (`mysqldump`) and back up `api/uploads/items/`.

```nginx
server {
    listen 443 ssl http2;
    server_name stock.yourshop.in;
    # ssl_certificate ... (certbot)

    root /var/www/boxstock;          # repo checkout; only /api/* is reachable
    client_max_body_size 4m;

    # Item photos: plain static JPEGs with random names. PHP can never run from uploads.
    location ^~ /api/uploads/items/ {
        location ~ ^/api/uploads/items/[a-f0-9]{32}(_t)?\.jpg$ {
            add_header X-Content-Type-Options nosniff always;
            expires 30d;
            try_files $uri =404;
        }
        return 404;                  # anything else in uploads (.php, .htaccess, ...) is refused
    }
    location ^~ /api/uploads/ { return 404; }

    # The single PHP entry point.
    location = /api/index.php {
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root/api/index.php;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
    }

    # Every other API path is routed by index.php. src/, vendor/, .env, schema.sql and seed.php are never served.
    location /api/ { rewrite ^ /api/index.php last; }
    location / { return 404; }
}

server { listen 80; server_name stock.yourshop.in; return 301 https://$host$request_uri; }
```

On Apache, `api/.htaccess` and `api/uploads/items/.htaccess` do the same job (front controller, deny source files, no PHP in uploads).

### Shared hosting (Hostinger), the live setup

The shop's API runs at `https://inventory.forestsafarisindia.com`, on a subdomain of the existing Hostinger website (LiteSpeed reads the same `.htaccess` files). No SSH is needed:

1. **hPanel → Websites → Domains → Subdomains**: create `inventory`. Its folder is `public_html/inventory`.
2. **Databases**: create the database and user (here `u976626514_inventory_DB` and `u976626514_inventory_user`). In **phpMyAdmin**, import `deploy/install.sql`: the schema plus the first owner.
3. **File Manager**: upload `deploy/boxstock-api.zip` to the subdomain folder and extract it there. The zip holds `.htaccess`, `.env`, `index.php`, `src/`, `vendor/` and `uploads/items/.htaccess`.
4. Edit `.env` there: set `DB_PASS`. `PUBLIC_URL` is the subdomain root, with no `/api`.
5. PHP 8.2 or newer; SSL on for the subdomain.

The app's URL is the subdomain root too (`app/eas.json` → `production`). Check it: `/health` returns ok, `/.env` returns 403, `/src/lib.php` returns 404.

**Updates:** run each new file in `api/migrations/` once in phpMyAdmin, in name order, then upload the new `index.php`, `src/` and `admin/`. One exception: `2026-12-14-4-drop-item-photo-columns.sql` runs *after* the upload, because the old code still reads those columns.

`deploy/` contains the production JWT secret and the owner's PIN hash. Keep it private.

### Customer showcase and the Admin tab (in the app)

The app opens on the showcase (`/`), with no login. The button at its top right leads to the staff login, or to the stock when already logged in. Logging out returns to it.

- **What customers see:** only the categories the shop put on show. *Front* sections have their boxes on the first page; *more* sections are one line each under "More in the shop". Out of the box: Fancy Box, Gift Hamper, HR & LSBT Box, File Box and Thali Trays on the front; Basic Box and Jars under more; raw materials, containers, bags and the rest not at all.
- **Count in stock:** the popup shows it ("In stock now: 120 pcs"), so `GET /showcase` sends `qty` and `unit` to anyone.
- **What they never see:** cost, alert levels, or items that are switched off.
- **Per item** (item form, step 5): show or hide, shop favourite (the big row at the top), price, and a line about it. Without a price none is shown. Without a photo a drawing in the item's colour stands in, marked as one.
- **Tap a box:** its photo grows out of the card into a popup: swipe through the photos, pinch or double tap to zoom, price, count in stock, WhatsApp and Call, and *See details* for the full page. The ×, a tap outside or the phone's back button closes it (`app/src/components/peek.tsx`).
- **White margins:** the showcase shows a copy of each photo with its even white border cut away, so the box fills the card. The API makes that copy once, on first use (`card_photo` in `api/src/showcase.php`), sends it as `photos[].card {url, ratio}`, and deletes it with the photo. The photo itself is never changed, and one that does not stand on white stays whole.
- **WhatsApp and Call buttons** show only when a number is saved in Admin, Customer showcase.
- **Admin tab** (manager and owner): the showcase settings, the category tree, option lists and logos, removed items (bring back), users and CSV export (owner). The showcase settings are only here, not in the web panel.

### Web admin panel

Open `https://inventory.forestsafarisindia.com/admin/` (locally `http://127.0.0.1:8765/api/admin/`) and log in with an owner or manager phone and PIN. Staff are sent back to the phone app.

- **What it does:** Dashboard; Items (search and filters, add and edit with up to 7 photos: main photo, order, delete; In/Out/Count, remove); History (date, reason, item and person filters); Category tree (add, rename, reorder, turn off); Categories (option lists); Users (owner only); CSV export (owner only).
- **Categories:** owners and managers manage the Kind, Type, Colour and Size lists here. Options show as chips: type in the box to add one, click one to rename, move or delete it. These lists are the pickers in the item form, both in the app and in the panel, and all four are optional on an item. Renaming also updates every item that uses the name, and renaming onto an existing name merges the two. Deleting only removes the name from the list.
- **Logos:** click an option to give it a logo (PNG, JPG or WebP). It is saved as a 300 px JPEG (transparent parts turn white) and shows as that option's tile in the app's New item screen. A logo follows its option when it is renamed. Options without one show a 3D box with their first letter, colours a 3D ball, sizes plain text.
- **Your own categories:** "+ New category" adds a category such as Flavour or Occasion, with its own options. It shows in both item forms and as a column in the items CSV. Values are stored per item in `items.extra` (JSON, keyed by the category id), so renaming a category keeps them. Deleting a category hides its values.
- **SKU:** the item forms no longer ask for it. The column and API field stay, so old values are kept.
- **How it works:** plain HTML and JS in `api/admin/`, served by `index.php` on the API's own origin, so it needs no CORS. Its CSP allows only same-origin scripts. Same light Teal + Coral colours as the app, the Namami logo coin (`admin/coin.png`), with Poppins subset to Latin in `admin/fonts/` (about 7 KB a weight, OFL licence) and inline SVG icons. The token lives in `sessionStorage`, so closing the tab logs out.
- **Updating the server:**
  1. Run any new file in `api/migrations/` once, in phpMyAdmin's SQL tab. Each one is safe to run twice.
  2. Upload `deploy/api-update.zip` (`index.php`, `src/`, `admin/`) to the subdomain folder and extract it, overwriting the old files. `.env` and the photos are not touched.

---

## 3. Build the Android APK

The API URL is baked into the APK at build time, from `app/eas.json`:

- `preview` points at `http://192.168.1.50:8765/api`, the dev PC on the shop Wi-Fi. That APK works only on the same Wi-Fi while the PC runs the API with `php -S 0.0.0.0:8765 ...` (Windows Firewall must allow PHP). If the PC's IP changes, change it here and rebuild.
- `production` points at the live API, `https://inventory.forestsafarisindia.com`. Bump `android.versionCode` in `app.config.ts` before every APK sent to the shop.

**EAS cloud build (easiest):**

```bash
cd app
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview      # or --profile production
```

The project is already linked (`extra.eas.projectId` in `app.config.ts`) and EAS keeps the Android keystore. The build ends with a download link for the `.apk`: open it on the phone, or use `adb install file.apk`. When the project folder has no git repo, prefix the command with `EAS_NO_VCS=1`.

**Local Gradle build (no Expo account):** this needs the Android SDK, JDK 17 and `ANDROID_HOME`.

```bash
cd app
# make sure app/.env has the production EXPO_PUBLIC_API_URL
npx expo prebuild -p android --clean
cd android && ./gradlew assembleRelease   # Windows: gradlew.bat assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

If Gradle fails with `Connect timed out` while downloading, the network's IPv6 is broken: run `export JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true` first.

The generated `android/` folder is not committed (Continuous Native Generation), so configure through `app.config.ts`. The default release build is signed with the debug key. That is fine for sideloading in one shop but not for the Play Store: set up your own keystore first.

Plain `http://` API URLs only work because `app.config.ts` turns on Android cleartext traffic when the URL starts with `http://`. A production build with an `https://` URL keeps cleartext off.

---

## 4. API reference

All responses are JSON, `{"ok":true,"data":...}` or `{"ok":false,"error":{"code","message","details?"}}`. Send `Authorization: Bearer <token>` on every route except health, login and `GET /showcase`. Times are ISO-8601 UTC. Date filters (`from`, `to`) are shop-local dates (`APP_TZ`, default Asia/Kolkata).

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/health` | anyone | DB check |
| POST | `/auth/login` | anyone | `{phone, pin}` → `{token, user}`. 5 wrong tries per 15 min, then 429 |
| GET | `/showcase` | anyone | What customers see: `shop {headline, whatsapp, phone, address}`, `sections [{category_id, place: front/more}]`, `categories`, `items` (with `available`, `qty` and `unit`; never cost; `photos[].card {url, ratio}` is the photo without its white margin) |
| PUT | `/showcase` | manager+ | Any of `sections, headline, whatsapp, phone, address`; keys not sent stay. Answers like `GET` |
| GET | `/auth/me` | any user | Current user |
| PUT | `/auth/pin` | any user | `{old_pin, new_pin}` → new token (old tokens stop working) |
| GET | `/items` | any user | `q, type, color, kind, low=1, active=1/0/all (manager+), page, per_page≤500`. `cost` only for manager+ |
| POST | `/items` | manager+ | Fields + optional `opening_qty`, `client_uuid` (offline retry safe) |
| GET | `/items/{id}` | any user | |
| PUT | `/items/{id}` | manager+ | Partial update. `qty` is read-only (use stock moves) |
| DELETE | `/items/{id}` | manager+ | Soft delete (`active=0`), history kept |
| POST | `/items/{id}/photo` | manager+ | Single-photo upload of app v1.0.5: replaces the main photo (or adds the first). multipart `photo` (jpeg/png/webp ≤2 MB), saved as 1000px JPEG + 300px thumb |
| POST | `/items/{id}/photos` | manager+ | multipart `photo`, optional `client_uuid` (a resend → 200 `duplicate`). Max 7 per item (409 `photo_limit`). The first photo becomes the main one |
| PUT | `/items/{id}/photos` | manager+ | `{order?: [all photo ids], primary_id?}`: reorder and/or choose the main photo |
| DELETE | `/items/{id}/photos/{photoId}` | manager+ | Deleting the main photo makes the next one in order the main photo |
| GET | `/categories` | any user | The category tree, flat: `id, parent_id, name_en, name_hi, default_unit, sort_order, is_active, item_count` |
| POST | `/categories` | manager+ | `{parent_id?, name_en, name_hi?, default_unit?, sort_order?}`. Unit defaults to the parent's. 409 if the parent holds items or the name is taken there |
| PUT | `/categories/{id}` | manager+ | `name_en, name_hi, default_unit, sort_order, is_active` |
| DELETE | `/categories/{id}` | manager+ | Deactivates: gone from the pickers, items keep it |
| POST | `/stock/move` | any user | `{client_uuid, item_id, reason, qty_delta, note?, created_at?}`. Same uuid twice → 200 with the first result |
| POST | `/stock/sync` | any user | `{movements:[…≤200]}` → per-entry `ok / duplicate / rejected` |
| GET | `/stock/history` | any user | `item_id, user_id (manager+), reason, from, to, page, per_page≤200`. Staff see only their own |
| GET | `/reports/summary` | manager+ | Totals, stock value, by type/colour, low list, today in/out |
| GET | `/reports/export.csv` | owner | `what=items|movements`, `from`, `to` |
| GET | `/users` | owner | |
| POST | `/users` | owner | `{name, phone, pin, role}` |
| PUT | `/users/{id}` | owner | `name, phone, role, active, pin` (PIN reset logs that user out) |
| DELETE | `/users/{id}` | owner | Only users with no stock history; otherwise block them |
| GET | `/meta` | any user | Reasons (with Hindi labels); the category tree `categories` (as `GET /categories`); the option lists `kinds`, `types`, `colors`, `sizes`; your own categories `fields: [{id, name, options}]`; `logos: {list: {option: url}}`; units; roles |
| PUT | `/meta` | manager+ | `{kinds?, types?, colors?, sizes?, fields?}`: replace whole lists (add, delete, reorder). A field without `id` is new and gets one. Items keep their values |
| POST | `/meta/rename` | manager+ | `{list, from, to}`: renames an option and every item using it → `{list, items_updated}`. `list` is `kinds`/`types`/`colors`/`sizes` or `field:<id>`. The option's logo moves with it |
| POST | `/meta/logo` | manager+ | multipart `list`, `option`, `photo` (jpeg/png/webp ≤2 MB): sets or replaces that option's logo → the same as `GET /meta` |
| DELETE | `/meta/logo?list=&option=` | manager+ | Removes the logo → the same as `GET /meta` |

Items carry `extra: {fieldId: value}` for your own categories. On `POST`/`PUT /items` it replaces all of them, and values for unknown ids are dropped.

Items also carry `category_id` (an active last-level category, or null: 422 `category_not_leaf` otherwise), `capacity_ml` (`"250"` or a range `"500-750"`), and `photos: [{id, url, thumb_url, is_primary}]`, main photo first. `photo_url` and `thumb_url` are the main photo's. For the showcase: `showcase` (default true), `featured`, `price`, `about` (one line, up to 500 characters). Units: `pcs, kg, g, ltr, ml, bundle`. A new item without `unit` takes its category's `default_unit`, else `pcs`.

**Stock reasons**

| Reason | Sign | Who |
|---|---|---|
| purchase, return | + | staff |
| sale, damage, gift | − | staff |
| adjust | ± | manager+, note required |
| opening | + | manager+ (set when an item is created) |

Stock can never go below zero: the API checks with a row lock, and the database has a `CHECK (qty >= 0)` constraint. `stock_movements` is the source of truth, and `items.qty` is a cache updated in the same transaction.

---

## 5. Role matrix

| | Staff | Manager | Owner |
|---|:-:|:-:|:-:|
| See the customer showcase (no login needed) | ✓ | ✓ | ✓ |
| See stock list, photos, quantities | ✓ | ✓ | ✓ |
| Stock in/out (purchase, return, sale, damage, gift) | ✓ | ✓ | ✓ |
| Own history | ✓ | ✓ | ✓ |
| Everyone's history and user filter | | ✓ | ✓ |
| See cost and stock value | | ✓ | ✓ |
| Dashboard tab | | ✓ | ✓ |
| Physical count (adjust) | | ✓ | ✓ |
| Add, edit and remove items, photos | | ✓ | ✓ |
| Admin tab: showcase, categories, option lists, removed items | | ✓ | ✓ |
| CSV export | | | ✓ |
| Users: add, role, block, reset PIN | | | ✓ |

The server enforces every rule. The app only hides what a role cannot use.

---

## 6. Offline behaviour

- The item list and meta are saved on the phone, so the stock list opens instantly and works with no network.
- Every stock entry is written to SQLite first, with its own `client_uuid`.
  - **Online:** it is sent at once, and the screen shows the server's answer. For example, "Only 5 in stock".
  - **Offline:** it waits, and the quantity on screen already includes it. A cloud badge shows how many entries are waiting.
- Waiting entries are sent when the network comes back, when the app returns to the foreground, every 30 s, or on **More, then Sync now**.
  - Resending after a lost reply is harmless: the API answers `duplicate`.
- Entries the server refuses go to **More, then Sync issues**, with the reason; for example, stock ran out on another phone. Each one can be retried or discarded.
- Adding or editing an item offline works the same way. The photo is kept in app storage and uploaded after the item exists on the server.
  - A new item cannot get stock moves until it has synced. Its opening stock goes with it.
- Queued entries belong to the user who made them. If someone else logs in on the same phone, they are not sent under that person's name.

---

## 7. Assumptions and decisions

- **One shop location.** `location_id` exists in the schema (row 1 "Main Shop"), but there is no multi-location UI.
- **Login is phone + 4-6 digit PIN.** No OTP or SMS. The owner resets forgotten PINs. Tokens last 7 days (`JWT_TTL_DAYS`). Changing or resetting a PIN, blocking a user, or changing their role takes effect on that user's next request.
- **Units.** Items are `pcs`, `kg`, `g` or `ltr`. `pcs` must be whole numbers. Dashboard "pieces in stock" counts `pcs` items only.
- **Low stock** means `min_qty > 0 AND qty <= min_qty`. Setting `min_qty` to 0 turns the alert off.
- **Cost** is per unit and optional. Stock value is the sum of qty × cost. Cost is removed by the server for staff.
- **Offline time window.** For offline entries, the phone's time is used if it is within the last 7 days and no more than 5 minutes ahead. Otherwise the server time is used.
- **Photos** are compressed on the phone to a 1000 px longest side at JPEG 0.7, then re-encoded by the server: any EXIF or script content is stripped, filenames are random, and the old file is deleted on replace.
- **Removing an item** hides it (soft delete). Its history stays for reports.
- **Types and colours** are free text with suggestion chips from `/meta`. The seeded suggestions are Window, Square, Drawer, Round and Hamper, and Gold, Red, Orange, Pink, Maroon, Silver and Green.
- **Hindi/English** applies to app text only. Item names are shown as typed.
- **Theme:** one light theme only. There is no dark mode, even when the phone is set to dark.
- **Branding:** the app icon, splash, login screen and Stock header use the Namami Sweets logo coin, and the login shows the shop front (`app/assets/brand/`). The theme is "Clay" (soft raised 3D surfaces) in Teal + Coral, split Neutral 60% / Teal 30% / Coral 10%: neutral #F6F1EA background, teal #0F5C70 for the main UI, and coral #E2573B only on the + button, the LOW badge and low-stock numbers. The logo still carries the designer's "VERIFY" watermark: when the clean file arrives, regenerate `assets/brand/coin.png`, `icon.png`, the three `android-icon-*.png`, `splash-icon.png` and `favicon.png` from it.
- **Out of scope for V1:** billing and POS, hampers/BOM, orders, restaurant features, barcodes, push or WhatsApp alerts, and a multi-location UI.

---

## 8. What was tested

- **API:** `tests/smoke.sh`, 213/213 passing against MariaDB 10.4 (XAMPP) on PHP 8.x, on a database upgraded with the migrations and on a fresh one from `schema.sql`. It covers auth and rate limiting, roles, cost hiding, sign rules, no negative stock, duplicate `client_uuid`, sync batches, photo validation and resizing, up to 7 photos with exactly one main photo, option logos, the category tree, unit defaults, hamper stock changed by hand only, reports, CSV and the last-owner guard.
- **App:**
  - `tsc --noEmit` and `expo lint` are clean.
  - `expo-doctor` passes 20/20.
  - `expo export --platform android` bundles.
  - Run in Expo Go on an Android 11 emulator against the local API. Flows checked:
    - owner login, and the session restored after an app restart;
    - the stock grid with search, type and colour filters;
    - a 3-tap OUT (synced at once);
    - an IN made offline: stock went up at once, with the offline banner and pending badge, then synced by itself on reconnect, keeping the offline time;
    - the Dashboard and History screens;
    - Hindi with the Royal dark theme;
    - a new item made with the emulator camera: square crop, compressed upload, thumbnail shown in the grid;
    - logout, then staff login: no Dashboard tab, no add button, and no cost, Count or edit on the item screen.
  - The Users, Sync issues and Change PIN screens were only checked against the API (smoke test), not tapped through on a device.
- **Not tested here:** the nginx and Apache configs on a real server, a physical phone camera, and true concurrent writes from many phones. Row locks and the `qty >= 0` constraint are there for that case.
