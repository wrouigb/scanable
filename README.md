# myVicRoads (Capacitor + static web)

Static myVicRoads web app wrapped in **Capacitor 6** so **iPhone App Switcher privacy** works natively, plus a **device approval gate** backed by **InfinityFree (PHP + MySQL)**.

## Why Capacitor (not pure PWA)

On iOS, Safari/WebKit **does not repaint** after the app backgrounds. A JS/CSS overlay on `visibilitychange` / `blur` usually **never appears** in the App Switcher snapshot.

Reliable privacy needs native lifecycle:

1. Show white + myVicRoads logo on **`applicationWillResignActive`** (iOS takes the multitasking snapshot after this)
2. Hide the cover on **`applicationDidBecomeActive`**

That is implemented in `ios/App/App/PrivacyCover.swift`, wired from `AppDelegate.swift`.

The existing `#app-switcher-privacy` web cover remains as a **best-effort fallback for Android/desktop**. It is **skipped inside Capacitor iOS** so it does not fight the native cover.

## Device approval gate

New installs cannot use PIN / licence / QR until an **admin device** approves them.

| Status | What the user sees |
| --- | --- |
| `pending` | Full-screen **Waiting for approval** (polls the API) |
| `denied` | Full-screen **Access denied** |
| `approved` | Normal splash → PIN → app |

**First device that ever registers** becomes admin, is auto-approved, and receives an `adminToken` stored on that device. Later devices stay pending until the admin opens **Profile → Device approvals** and taps **Approve** or **Disapprove**.

Cross-device push notifications are **not** included (no APNs/FCM). Optional email on new pending devices if you set `admin_email` in `config.php` (best-effort on free hosts).

---

## Prerequisites

- Node.js 18+
- Xcode (full app from the Mac App Store — Command Line Tools alone are not enough for `pod install` / device builds)
- CocoaPods (`sudo gem install cocoapods` or `brew install cocoapods`)
- An [InfinityFree](https://www.infinityfree.com/) account (free PHP + MySQL)
- Apple Developer account only when you want to run on a physical device / ship to TestFlight (ask before changing signing)

---

## 1. InfinityFree API setup

### Create hosting + MySQL

1. Create an InfinityFree account and a website (note your URL, e.g. `https://yourname.infinityfreeapp.com`).
2. In the control panel, create a **MySQL database**. Save host, database name, username, and password.

### Import schema

1. Open **phpMyAdmin** for that database.
2. Import [`backend/schema.sql`](backend/schema.sql) (creates the `devices` table).

### Configure secrets on the host

1. Copy [`backend/config.sample.php`](backend/config.sample.php) → **`config.php`** (do this on the server or locally then upload; **`backend/config.php` is gitignored**).
2. Fill in:

```php
'db_host' => '...',
'db_name' => '...',
'db_user' => '...',
'db_pass' => '...',
'admin_email' => 'you@example.com', // optional
'cors_origins' => [
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'ionic://localhost',
  'https://yourname.infinityfreeapp.com', // if you also host the static site here
],
```

### Upload API files

Upload the contents of [`backend/`](backend/) to your site’s **`/api`** folder (e.g. `htdocs/api/`), including:

- `register.php`, `status.php`, `pending.php`, `decide.php`
- `bootstrap.php`, `db.php`, `config.php`, `.htaccess`
- (optional) `schema.sql`, `config.sample.php` for your own reference

Do **not** commit real DB passwords. Never paste private keys into chat.

Quick smoke test (replace the host):

```bash
curl -s -X POST 'https://yourname.infinityfreeapp.com/api/register.php' \
  -H 'Content-Type: application/json' \
  -d '{"deviceId":"testdevice001","displayName":"Test","platform":"web","model":"curl"}'
```

The first successful register should return `"status":"approved","isAdmin":true,"adminToken":"..."`.

---

## 2. Point the app at your API

Edit [`device-gate-config.js`](device-gate-config.js):

```js
window.DEVICE_GATE_CONFIG = {
  API_BASE: 'https://yourname.infinityfreeapp.com/api',
};
```

No trailing slash. This file is bundled into the Capacitor app; it is not a secret.

### Upload the static website (optional, for Safari / PWA)

Into **`htdocs/`** upload:

- `index.html`, `styles.css`, `manifest.json`, `script.js`, `qr-swap.js`
- `device-gate.js`, `device-gate-config.js`
- **`assets/`** (entire folder — all images, icons, fonts)
- `vendor/` (QR libraries)

Do **not** upload `node_modules/`, `ios/`, `backend/`, or `www/`.

---

## 3. Capacitor / iOS app setup

```bash
cd /path/to/ScanCI-main
npm install
npm run copy:web          # copies static site → www/ (skips backend/)
npx cap sync ios          # or: npm run cap:sync
npx cap open ios          # opens Xcode
```

In Xcode:

1. Select the **App** target → Signing & Capabilities → your Team
2. Choose a simulator or device
3. Run (▶)

If `cap sync` fails on `pod install` because only Command Line Tools are selected, open the project in full Xcode once (or `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`) and run:

```bash
cd ios/App && pod install
```

### After editing the web UI or `device-gate-config.js`

```bash
npm run cap:sync
```

Then rebuild/run from Xcode.

### Plugins used for the gate

| Plugin | Role |
| --- | --- |
| `@capacitor/preferences` | Persist `deviceId` / admin token on device (falls back to `localStorage`) |
| `@capacitor/device` | Model / platform for the admin approvals list |

Push Notifications / APNs are **not** configured. Ask before adding Apple push cert setup.

---

## First admin bootstrap + reset

1. **Wipe** the `devices` table if you are starting fresh (phpMyAdmin → empty/truncate `devices`).
2. Launch the app (or hit `register.php`) on **your** phone/simulator first.
3. That install becomes **admin** + **approved** and stores `adminToken` locally.
4. Any later install registers as **pending** until you open **Profile → Device approvals** and Approve / Disapprove.

### Reset admin

If you lose the admin device or need to re-bootstrap:

1. In phpMyAdmin, **truncate** (or delete all rows from) `devices`.
2. Clear the app’s site data / reinstall so old `deviceId` / token are gone (or keep the same `deviceId` — either works after an empty table).
3. Launch **one** install first; it becomes the new admin.

---

## Native privacy cover

| Piece | Role |
| --- | --- |
| `PrivacyCover.swift` | Creates a high-level white `UIWindow` with `MyVicRoadsLogo` (~70% width, upper-center) |
| `AppDelegate.applicationWillResignActive` | Calls `PrivacyCover.show()` before snapshot |
| `AppDelegate.applicationDidBecomeActive` | Calls `PrivacyCover.hide()` |
| `Assets.xcassets/MyVicRoadsLogo` | Logo copied from `assets/myvicroadlogo.png` |

**Do not** expect the HTML `#app-switcher-privacy` overlay alone to protect iPhone App Switcher cards.

---

## Project layout

```
├── index.html, styles.css            # static web app (source of truth)
├── assets/                           # all images, icons, fonts (upload this folder)
├── device-gate.js                    # client register / poll / admin API
├── device-gate-config.js             # API_BASE for InfinityFree
├── backend/                          # PHP API — upload to InfinityFree /api
│   ├── schema.sql
│   ├── config.sample.php             # copy → config.php on host
│   ├── register.php / status.php
│   ├── pending.php / decide.php
│   └── bootstrap.php / db.php
├── www/                              # generated copy for Capacitor (gitignored)
├── package.json
├── capacitor.config.json
├── scripts/copy-web.mjs              # skips backend/ from www/
├── ios/                              # Xcode / Capacitor iOS shell
└── README.md
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run copy:web` | Sync root static files into `www/` (excludes `backend/`) |
| `npm run cap:sync` | `copy:web` + `npx cap sync ios` |
| `npm run cap:open` / `npm run ios` | Open the iOS project in Xcode |

## Notes

- Bundle id default: `com.myvicroads.app` (change in Xcode / `capacitor.config.json` if needed)
- Portrait only; window / splash background `#ffffff`
- Pure **Add to Home Screen** PWA still cannot guarantee App Switcher privacy on iOS — use this Capacitor build for that behavior
- CORS must allow Capacitor origins (`capacitor://localhost`, `https://localhost`) in `config.php`
