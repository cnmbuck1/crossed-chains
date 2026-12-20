# Wordlock on TestFlight

The game was called Crossed Chains until December 2026; the repository keeps that name. The iPhone app is a Capacitor wrapper around the same single-file web build (`dist/index.html`).
The setup copies Gravitor's (cnmbuck1/gravity-shift, docs/TESTFLIGHT.md).

| Item | Value |
|---|---|
| Bundle ID | `com.cnmbuckstudios.wordlock`. It must match the App Store Connect app record exactly, including letter case. If Apple makes you register a different form (Gravitor needed a capital C), change `appId` in `capacitor.config.ts` and `PRODUCT_BUNDLE_IDENTIFIER` in `ios/App/App.xcodeproj/project.pbxproj` to match |
| Home-screen name | Wordlock |
| Version / build | 1.0. CI uploads use build 100 + the run number |
| Devices | iPhone only, portrait, iOS 15+ |
| SDK | Built with Xcode 27 and the iOS 27 SDK on GitHub's `xcode-27` Apple Silicon image (Apple requires the iOS 27 SDK for uploads from April 2027). The workflow stops if the Mac has anything older |
| App icon / launch screen | Drawn from `src/brand/art.ts` (the Orb with crossing arrows; the WORDL(O)CK wordmark). `npm run ios:assets` redraws them |
| Export compliance | `ITSAppUsesNonExemptEncryption = NO` |
| Tester build | `TESTER_UNLOCK_ALL = true` in `src/main.ts` (every level open). Turn it off before an App Store release |

## One-time setup (you)

1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → App → Bundle ID (Explicit) `com.cnmbuckstudios.wordlock`.
2. App Store Connect → Apps → **+** → New App: iOS, a name. Other apps already use "Wordlock" in their names, so pick a full name such as "Wordlock: Crossed Words" (App Store names must be unique), language, that bundle ID, any SKU (for example WORDLOCK-IOS-001).
3. GitHub → cnmbuck1/crossed-chains → Settings → Secrets and variables → Actions → add the same four secrets as Gravitor: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (the whole `.p8` text). The key needs the Admin role.
4. App Store Connect → the app → TestFlight → Internal Testing → create a group and add yourself.

## Upload a build

GitHub → Actions → **Upload to TestFlight** → Run workflow (branch `main`). After 15 to 30 minutes the build shows in App Store Connect → TestFlight ("Processing" first). Add it to your internal group and install it from the TestFlight app.

The repository is public, so the macOS runner minutes are free.

Or on a Mac with Xcode 27+: `npm install`, `npm run ios:sync`, `npm run ios:open`, pick your Team under Signing & Capabilities, then Product → Archive → Distribute App → App Store Connect.

If an upload fails, see "Troubleshooting the GitHub upload" in Gravitor's docs/TESTFLIGHT.md; the same fixes apply.
