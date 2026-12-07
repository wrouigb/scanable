# myVicRoads (Capacitor + static web)

Static myVicRoads web app wrapped in **Capacitor 6** so **iPhone App Switcher privacy** works natively.

## Why Capacitor (not pure PWA)

On iOS, Safari/WebKit **does not repaint** after the app backgrounds. A JS/CSS overlay on `visibilitychange` / `blur` usually **never appears** in the App Switcher snapshot.

Reliable privacy needs native lifecycle:

1. Show white + myVicRoads logo on **`applicationWillResignActive`** (iOS takes the multitasking snapshot after this)
2. Hide the cover on **`applicationDidBecomeActive`**

That is implemented in `ios/App/App/PrivacyCover.swift`, wired from `AppDelegate.swift`.

The existing `#app-switcher-privacy` web cover remains as a **best-effort fallback for Android/desktop**. It is **skipped inside Capacitor iOS** so it does not fight the native cover.

## Prerequisites

- Node.js 18+
- Xcode (full app from the Mac App Store — Command Line Tools alone are not enough)
- CocoaPods (`sudo gem install cocoapods` or `brew install cocoapods`)
- Apple Developer account only when you want to run on a physical device / ship to TestFlight (ask before changing signing)

## Setup

```bash
cd /path/to/ScanCI-main
npm install
npm run copy:web          # copies static site → www/
npx cap sync ios          # or: npm run cap:sync
npx cap open ios          # opens Xcode
```

In Xcode:

1. Select the **App** target → Signing & Capabilities → your Team
2. Choose a simulator or device
3. Run (▶)

### After editing the web UI

```bash
npm run cap:sync
```

Then rebuild/run from Xcode (or `npx cap run ios` if configured).

## Native privacy cover

| Piece | Role |
| --- | --- |
| `PrivacyCover.swift` | Creates a high-level white `UIWindow` with `MyVicRoadsLogo` (~70% width, upper-center) |
| `AppDelegate.applicationWillResignActive` | Calls `PrivacyCover.show()` before snapshot |
| `AppDelegate.applicationDidBecomeActive` | Calls `PrivacyCover.hide()` |
| `Assets.xcassets/MyVicRoadsLogo` | Logo copied from `myvicroadlogo.png` |

**Do not** expect the HTML `#app-switcher-privacy` overlay alone to protect iPhone App Switcher cards.

## Project layout

```
├── index.html, styles.css, assets…   # existing static web app (source of truth)
├── www/                              # generated copy for Capacitor (gitignored)
├── package.json
├── capacitor.config.json             # webDir: www, appName: myVicRoads
├── scripts/copy-web.mjs
├── ios/                              # Xcode / Capacitor iOS shell
│   └── App/App/
│       ├── AppDelegate.swift
│       ├── PrivacyCover.swift
│       └── Assets.xcassets/MyVicRoadsLogo.imageset/
└── README.md
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run copy:web` | Sync root static files into `www/` |
| `npm run cap:sync` | `copy:web` + `npx cap sync ios` |
| `npm run cap:open` / `npm run ios` | Open the iOS project in Xcode |

## Notes

- Bundle id default: `com.myvicroads.app` (change in Xcode / `capacitor.config.json` if needed)
- Portrait only; window / splash background `#ffffff`
- Pure **Add to Home Screen** PWA still cannot guarantee App Switcher privacy on iOS — use this Capacitor build for that behavior
