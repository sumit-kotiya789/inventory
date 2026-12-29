# Namami Stock: Case Study

**An inventory app for a mithai (Indian sweet) shop. Staff find a box by its photo and record stock in or out in three taps, and it keeps working when the internet drops.**

| | |
|---|---|
| **Client** | Namami Sweets, a mithai shop with one location in India |
| **Product** | Namami Stock (code name in the repo: "Box Stock") |
| **What it tracks** | Sweet boxes and hampers first, plus raw material, sweets and dishes |
| **Parts** | Android app · web admin panel · PHP + MySQL REST API |
| **Status** | Live. The API and admin panel run on Hostinger. Android APK v1.0.9 (build 10) |
| **Built** | December 2026 |
| **Code** | [github.com/sumit-kotiya789/inventory](https://github.com/sumit-kotiya789/inventory) (branch `main`) |

---

## 1. The problem

A mithai shop keeps many box designs that look alike. They differ by type (window, square, drawer, round, hamper), colour and size. The shop needs to know how many of each box are left at any moment, and to hear about low stock before a box runs out.

These constraints shaped every decision:

| Constraint | What it led to |
|---|---|
| Staff are busy at the counter, and not everyone reads English or likes typing | Photo grid, three taps per entry, Hindi and English text |
| The counter cannot stop when the internet does | Offline-first app: entries are saved on the phone and synced later |
| The owner wants to know who changed what, and why | Every change is a ledger row with a person, a reason and a time |
| Staff should not see purchase costs, and only the owner manages people | Three roles, enforced on the server |
| Small budget | Runs on the shop's existing shared hosting. No SMS/OTP costs, no app store |

---

## 2. The solution at a glance

Three parts share one API:

1. **Android app** for staff, managers and the owner: daily counter use.
2. **Web admin panel** for the owner and managers: desk work such as categories, users, history and exports.
3. **REST API + MySQL**: the one source of truth. It enforces every rule.

**Three taps to record a sale:**

1. Tap the box's photo in the stock grid.
2. Tap **OUT**. The quantity starts at 1 and the reason at "Sale". Use − / + or quick chips to change them.
3. Tap **Remove 1**. The phone vibrates and the new quantity shows at once.

---

## 3. Architecture

```mermaid
flowchart LR
  subgraph Phone["Android app (Expo / React Native)"]
    UI["Screens"] --> Cache[("Saved items + meta")]
    UI --> Queue[("SQLite write queue")]
    Queue -- "sync engine" --> API
  end
  Admin["Web admin panel<br/>(plain HTML + JS)"] -- "same origin, no CORS" --> API
  API["PHP API<br/>index.php router"] --> DB[("MySQL / MariaDB")]
  API --> Files[/"uploads/items<br/>JPEG photos + thumbs"/]
```

- **One entry point:** every request goes through `api/index.php`, a small router that maps method + path to a handler function. There is no framework.
- **The admin panel lives inside the API.** `index.php` serves `api/admin/`, so the panel runs on the API's own domain and needs no CORS.
- **The app is offline-first.** Reads come from a saved copy and refresh in the background. Writes go to a local SQLite queue first, then to the API.

### Tech stack

| Layer | Technology |
|---|---|
| Mobile app | React Native 0.88, Expo SDK 58, TypeScript, expo-router (file-based screens) |
| App state | TanStack Query (server data and cache), Zustand (session, queue, network state) |
| Offline storage | expo-sqlite (write queue), expo-secure-store (login token) |
| Photos | expo-image-picker, expo-image-manipulator (compress on the phone), expo-image |
| API | PHP 8.1+, plain PDO with prepared statements, `firebase/php-jwt` (the only Composer package) |
| Database | MySQL 8 / MariaDB 10.4+, InnoDB, utf8mb4 |
| Admin panel | Plain HTML + JavaScript, no build step. Poppins font, self-hosted |
| Hosting | Hostinger shared hosting (LiteSpeed + `.htaccess`), on a subdomain |
| App builds | EAS Build to an Android APK, installed directly on the shop's phones |

### Size

| Part | Approx. lines |
|---|---|
| API (`api/index.php`, `api/src/`) | 1,600 PHP |
| Admin panel (`api/admin/`) | 1,150 HTML + JS |
| App (`app/src/`) | 4,200 TypeScript |
| API smoke test (`api/tests/smoke.sh`) | 310 lines, 112 checks |

### Repository layout

```
api/
  index.php          router, security headers, CORS, serves the admin panel
  src/lib.php        env, DB, JSON output, validation, JWT, roles
  src/auth.php       login, PIN change, users
  src/items.php      items CRUD, photo upload and re-encoding
  src/stock.php      stock moves, offline batch sync, history
  src/reports.php    dashboard summary, CSV export, categories (meta), logos
  admin/             web admin panel (index.html + app.js)
  schema.sql         tables;  migrations/  one-off SQL updates
  seed.php           creates tables, first owner, demo items
  tests/smoke.sh     end-to-end API test
app/
  src/app/           screens (expo-router): login, (tabs)/stock|history|dashboard|more,
                     item/[id], item/edit, users, sync
  src/lib/           api client, auth, data (queries + offline overlay), sync engine,
                     i18n (en/hi), theme
  src/components/    UI kit, brand (logo coin, splash), history row
Namami Stock App v4.html   the approved UI design
```

---

## 4. Data model

```mermaid
erDiagram
  users ||--o{ stock_movements : "records"
  items ||--o{ stock_movements : "changes"
  locations ||--o{ stock_movements : "at"
  items {
    int id
    string name
    string kind_type_color_size "optional category values"
    json extra "owner-defined categories"
    enum unit "pcs kg g ltr"
    decimal qty "cache of the ledger, CHECK >= 0"
    decimal min_qty "low stock alert level"
    decimal cost "hidden from staff"
    string photo_thumb
    bool active "soft delete"
  }
  stock_movements {
    bigint id
    uuid client_uuid "unique: makes retries safe"
    decimal qty_delta "+ in, - out"
    enum reason
    string note
    datetime created_at "when it happened"
    datetime recorded_at "when the server got it"
  }
  users {
    int id
    string phone "unique"
    string pin_hash
    enum role "owner manager staff"
    bool active
  }
```

| Table | Purpose |
|---|---|
| `items` | One row per box or product. `qty` is a cache, kept in step with the ledger inside the same transaction |
| `stock_movements` | **The ledger and the source of truth.** Every change to stock is one row: who, what, how much, why, when |
| `users` | Phone + hashed PIN + role + active flag |
| `settings` | Small key/value store. Holds the category lists (kinds, types, colours, sizes), owner-made categories, and option logos as JSON |
| `login_attempts` | Failed logins, for rate limiting |
| `locations` | Only row 1, "Main Shop". Ready for multi-location later |
| `item_prices` | In the schema for future selling-price history. Not used yet |

**Stock reasons**

| Reason | Direction | Who can record it |
|---|---|---|
| Purchase, Return | + | everyone |
| Sale, Damage, Gift | − | everyone |
| Adjust (physical count) | ± | manager and owner, note required |
| Opening stock | + | manager and owner (set when an item is created) |

---

## 5. Features

### Android app

| Screen | What it does |
|---|---|
| **Showcase** (everyone, first screen) | The shop's boxes for customers, no login: favourites, fancy boxes and hampers up front, basic boxes under "More in the shop". Search, box page with photos and price, WhatsApp and Call buttons. Tapping a box shows its photo large with the count in stock. Never shows cost |
| **Login** | Phone number + 4–6 digit PIN. Shop-front photo and the 3D logo coin. The session survives app restarts |
| **Stock** | Grid of photo tiles. Search by name, size or colour. Filter by type, colour or "Low". LOW badge on items at or under their alert level. Offline banner and a "waiting to sync" count. A + button (manager and owner) opens New item |
| **Item** | Big photo, current quantity, alert level. **IN / OUT / Count** buttons. Recent entries for this item. Edit (manager and owner) |
| **New / Edit item** | Photo from camera or gallery. Name, Kind, Type, Colour, Size and any owner-made category, picked as logo tiles. Unit, low-stock alert, cost per unit, opening stock |
| **History** | Entries for Today, Yesterday, 7 days or All time. Managers and the owner see everyone's entries and can filter by person. Staff see only their own. Entries still waiting to sync show as "Pending" |
| **Dashboard** (manager and owner) | Pieces in stock, item count, low-stock count, stock value in ₹, today's in/out. Breakdown by item or category with bars. "Running low" list. Today's entries |
| **Admin** (manager and owner) | What customers see and in what order, shop details, category tree, option lists and logos, removed items, users and CSV export (owner) |
| **More** | Language (Hindi / English), Change PIN, Users (owner), Sync now, Sync issues, Log out, version |
| **Users** (owner) | Add a user, change role, block or unblock, reset PIN |
| **Sync issues** | Entries the server refused, with the reason (for example, stock ran out on another phone). Retry or discard each one |

### Web admin panel (`/admin/`)

For the owner and managers. Staff are sent back to the phone app.

- **Dashboard**: the same summary as the app.
- **Items**: search and filters; add and edit with a photo; In / Out / Count; remove.
- **History**: filters by date, reason, item and person.
- **Categories**: manage the Kind, Type, Colour and Size lists as chips. Add, rename, reorder or delete options.
  - Renaming an option updates every item that uses it. Renaming onto an existing name merges the two.
  - Each option can have a **logo** (PNG, JPG or WebP, saved as a 300 px JPEG). It shows as that option's tile in the app's New item screen.
  - **New category**: the owner can add a category of their own, such as Flavour or Occasion. It appears in both item forms and in the CSV export.
- **Users** (owner): the same as the app.
- **CSV export** (owner): the items list, or stock history for a date range.

### What each role can do

| | Staff | Manager | Owner |
|---|:-:|:-:|:-:|
| See the stock list, photos and quantities | ✓ | ✓ | ✓ |
| Stock in/out (purchase, return, sale, damage, gift) | ✓ | ✓ | ✓ |
| See their own history | ✓ | ✓ | ✓ |
| See everyone's history, filter by person | | ✓ | ✓ |
| See cost and stock value | | ✓ | ✓ |
| Dashboard | | ✓ | ✓ |
| Physical count (adjust) | | ✓ | ✓ |
| Add, edit and remove items and photos | | ✓ | ✓ |
| Manage the showcase (app), categories and logos (app and admin panel) | | ✓ | ✓ |
| CSV export | | | ✓ |
| Users: add, change role, block, reset PIN | | | ✓ |

The server checks every rule. The app only hides what a role cannot use.

---

## 6. Key engineering decisions

### 6.1 A ledger, not a counter

Stock is never edited directly. Every change is a row in `stock_movements`, and `items.qty` is only a cache updated in the same database transaction. That gives:

- a full audit trail: who did what, when and why;
- correct history and reports, even for removed items (removing an item only hides it);
- `qty` that can always be rebuilt from the ledger if needed.

### 6.2 Stock can never go negative

Two phones may sell the last box at the same moment. The API:

1. locks the item row (`SELECT … FOR UPDATE`);
2. checks that the new quantity is not below zero;
3. inserts the movement and updates `qty`;
4. commits.

The database also has `CHECK (qty >= 0)` as a final guard. The losing phone gets a clear "Only 5 in stock" message.

### 6.3 Offline-first, with safe retries

```mermaid
sequenceDiagram
  participant S as Staff
  participant A as App
  participant Q as SQLite queue
  participant API
  participant DB as MySQL
  S->>A: OUT 2 boxes
  A->>Q: save the entry with a new client_uuid
  A-->>S: new quantity shows at once
  Note over A,API: online now, or later: on reconnect,<br/>on app foreground, every 30 s, or "Sync now"
  A->>API: POST /stock/sync (up to 200 entries)
  API->>DB: per entry: lock row, check stock, insert, update qty
  API-->>A: ok / duplicate / rejected for each entry
  A->>Q: ok or duplicate: delete the row<br/>rejected: move it to Sync issues
```

- **Idempotency:** each entry carries a `client_uuid`, which is unique in the database. If the reply is lost and the phone sends the entry again, the API answers `duplicate` with the first result. Stock is never counted twice.
- **Online:** the entry is sent at once and the screen shows the server's answer, including refusals.
- **Offline:** the screen already includes the entry (an "overlay" of pending changes on the saved list), and a cloud badge shows how many entries are waiting.
- **One bad entry does not block the rest.** Each entry in a batch succeeds or fails on its own.
- **Items work offline too.** New items and edits are queued, and the photo is kept in app storage until the item exists on the server. Item creates are sent before stock entries.
- **The server's quantity wins.** After a sync, the app replaces its numbers with the server's, so nothing is double-counted.
- **The queue belongs to a person.** If someone else logs in on the same phone, the first person's waiting entries are not sent under the new name.
- **Time of an offline entry:** the phone's time is used if it is within the last 7 days and no more than 5 minutes ahead. Otherwise the server's time is used. Both times are stored (`created_at` and `recorded_at`).

### 6.4 Categories without schema changes

The shop's lists (kinds, types, colours, sizes) live as JSON in the `settings` table, so the owner can change them from the admin panel with no developer. Owner-made categories (such as Flavour) store their values per item in `items.extra` as JSON keyed by a fixed category id, so renaming a category never loses data.

### 6.5 Simple login that still logs people out

- Phone + PIN, no OTP, so there is no SMS cost. The owner resets forgotten PINs.
- The login token (JWT) lasts 7 days and carries a fingerprint of the PIN hash. When a PIN is changed or reset, every old token stops working at once.
- The user is reloaded from the database on every request, so a block or role change takes effect on the next tap.

---

## 7. Security

| Area | What is done |
|---|---|
| Passwords | PINs hashed with bcrypt (`password_hash`). A wrong phone gets the same answer, in the same time, as a wrong PIN, so the login does not reveal which phone numbers exist |
| Brute force | 5 wrong tries per phone + IP in 15 minutes, then a 429 response |
| Authorisation | Roles checked on the server for every route. Cost is removed from responses for staff. Staff history is limited to their own entries |
| SQL | Prepared statements only |
| Photo uploads | Type checked from the file bytes, not the name. Max 2 MB. Every image is re-encoded to a fresh JPEG (strips EXIF and anything hidden), saved under a random name. PHP can never run from the uploads folder |
| Headers | `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, a strict Content-Security-Policy, `no-store` caching |
| CORS | Off by default. Only listed browser origins are allowed. The Android app does not need it |
| CSV export | Cells that start with `=`, `+`, `-` or `@` are escaped so Excel cannot run them as formulas |
| Errors | Users see a generic message. Details go only to the server log |
| Last owner | The last active owner cannot be blocked, demoted or deleted |
| Secrets | `.env` and the `deploy/` folder (production JWT secret, owner PIN hash) are never committed |
| Admin panel | Token kept in `sessionStorage`, so closing the tab logs out |

---

## 8. Design

The approved look is the **"Namami Stock App v4"** design (`Namami Stock App v4.html` in the repo):

- **One light theme only.** No dark mode, even when the phone is set to dark.
- Warm neutral background `#F4EFE9`, dark teal ink `#123540`.
- Primary blue `#1D4ED8` with a blue → cyan gradient (`#06B6D4`), used only on Save, the + button and bars.
- Coral `#E2553B` only for OUT, the LOW badge and low-stock numbers.
- Flat surfaces with one soft shadow, sunken input fields, segmented controls. Poppins font.
- **Brand:** the Namami Sweets logo coin is used for the app icon, splash, header and loading spinner (a flipping 3D coin). The login screen shows the shop front.
- **Photos:** never force-cropped. The whole photo shows inside a square frame.
- Small touches: haptic feedback on entries, a bouncing tab icon, a + button that turns into ×, parallax on the dashboard, blurred placeholders while loading.

Design path: Kesar/Royal (orange and maroon) → maroon and gold (rejected) → "Clay" Forest & Blush → "Clay" Teal + Coral → v4 (final, chosen by the client in Claude Design).

The **admin panel still uses the earlier Teal + Coral colours** (`#0F5C70` teal sidebar, coral accents). It has not been moved to v4 yet.

---

## 9. API summary

All responses are JSON: `{"ok":true,"data":…}` or `{"ok":false,"error":{"code","message","details?"}}`. Every route except health, login and `GET /showcase` needs `Authorization: Bearer <token>`.

| Group | Routes |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `PUT /auth/pin` |
| Items | `GET/POST /items`, `GET/PUT/DELETE /items/{id}`, `POST /items/{id}/photo` |
| Stock | `POST /stock/move`, `POST /stock/sync` (offline batch, up to 200), `GET /stock/history` |
| Reports | `GET /reports/summary` (manager+), `GET /reports/export.csv` (owner) |
| Users | `GET/POST /users`, `PUT/DELETE /users/{id}` (owner) |
| Categories | `GET/PUT /meta`, `POST /meta/rename`, `POST/DELETE /meta/logo` |
| Showcase | `GET /showcase` (public), `PUT /showcase` (manager+) |
| Health | `GET /health` |

The full reference, with parameters and who can call what, is in [README.md](README.md#4-api-reference).

---

## 10. Deployment

**Live setup (Hostinger shared hosting, no SSH):**

1. A subdomain, `inventory.forestsafarisindia.com`, on the shop's existing Hostinger website.
2. Database created in hPanel. Schema and first owner imported in phpMyAdmin.
3. API files uploaded as a zip through File Manager. LiteSpeed reads the same `.htaccess` rules as Apache: front controller, source files denied, no PHP in uploads.
4. **Updates:** run any new file from `api/migrations/` once in phpMyAdmin, then upload `api-update.zip` (`index.php`, `src/`, `admin/`). `.env` and photos are not touched.

**Android app:**

- Built with EAS Build into an APK and installed directly on the shop's phones (no Play Store).
- The API address is baked in at build time (`app/eas.json`, `production` profile).
- `android.versionCode` is raised for every APK so phones install it as an update. Current: v1.0.9, build 10.

**Development workflow:** UI changes are reviewed live in the browser (Expo web) and on a phone with Expo Go, with no APK builds in between. One APK is built only when the client approves the UI.

A VPS setup (nginx + php-fpm + MySQL) is also documented in the README.

---

## 11. Testing and quality

- **API:** `api/tests/smoke.sh` runs 213 end-to-end checks against a real database. It covers login and rate limiting, roles, cost hiding, the sign rules for each reason, no negative stock, duplicate `client_uuid`, sync batches, photo validation and resizing, option logos, reports, CSV and the last-owner guard. All pass.
- **App:** TypeScript (`tsc --noEmit`) and lint are clean. `expo-doctor` passes 20/20. The Android bundle builds.
- **Checked by hand in the Android emulator:** login and session restore; the stock grid with search and filters; a three-tap OUT; an IN made offline that synced by itself on reconnect and kept its offline time; dashboard and history; a new item with a camera photo; staff login with owner-only parts hidden.
- **Not tested yet:** the Users, Sync issues and Change PIN screens tapped through on a device (only through the API test); true concurrent writes from many phones (row locks and the `qty >= 0` constraint are there for that case).

---

## 12. Limits and what is next

**Out of scope for version 1:**

- billing and point of sale;
- hampers as bundles of other items (bill of materials);
- orders and suppliers;
- barcodes;
- push or WhatsApp alerts for low stock;
- more than one shop location (the database is ready, the screens are not).

**Known gaps:**

- The admin panel still uses the old Teal + Coral colours, not v4.
- The README's theme section describes Teal + Coral; the app itself is on v4.
- The logo coin file still carries the designer's "VERIFY" watermark. The app icons must be regenerated when the clean file arrives.
- APKs are sideloaded. The Play Store would need the shop's own signing setup.

**Natural next steps:**

1. Low-stock alerts by push notification or WhatsApp.
2. Barcode scanning as a second way to find a box.
3. Selling prices (the `item_prices` table is already there) and margin reports.
4. Hampers built from other items, so selling a hamper removes its parts from stock.
5. Multi-location stock and transfers.
