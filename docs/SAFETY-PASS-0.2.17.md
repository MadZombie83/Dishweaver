# 0.2.17 safety pass notes

Date: December 27, 2026. Branch: `safety/keystore-backup-signing`.
Status: **published** as GitHub pre-release **v0.2.17-preview**
(`dishweaver-0.2.17-debug.apk`, versionCode 65). See
[build and release notes](RELEASE-0.2.17-preview.md). This is not a Google Play
release. `main` and the 0.2.13–0.2.16 tags/releases are unchanged.

## What changed

1. **Family Command Center pairing token -> Android Keystore**
   - New `SecureTokenStore.java` encrypts slots with AES-256-GCM using a
     non-exportable Android Keystore key and keeps the ciphertext in private
     SharedPreferences (`dishweaver_secure`). No new dependency was added.
   - `LocalCookbookPlugin` exposes `getSyncToken`, `setSyncToken` and
     `clearSyncToken`. The JS vault (`src/lib/fcc-token.ts`) reads the token at
     sync time; `saveSyncState` never writes a token to Web Storage. A paired
     address saved by an older install is migrated on first launch without
     re-pairing. Changing the server address (repoint) reads the same Keystore
     token. If migration fails, recipes stay untouched and the UI asks for
     re-pairing with a clear message and `reelcipe-fcc-sync-repair` flag.
   - The legacy `FamilyCommandCenter.java` session token also moved to the same
     store with a one-time plaintext migration.
   - A browser preview has no Keystore, so its token stays in memory only and
     is never written to localStorage.
   - Sync journal and conflict semantics were not changed.

2. **Release signing**
   - `android/app/build.gradle` reads release key settings from
     `work/android-build/release-signing.properties`,
     `REELCIPE_RELEASE_PROPERTIES`, or `REELCIPE_RELEASE_*` environment
     variables. Keys stay outside the repository (already gitignored).
   - `assembleRelease`, `bundleRelease` and `installRelease` fail with a clear
     message if no release key is configured, so an unsigned release is not
     produced by accident.
   - Setup, verification and the debug-preview -> release-key channel move are
     documented in [release signing](RELEASE-SIGNING.md). The published
     0.2.17-preview APK uses the existing debug key so installed previews
     update in place.

3. **Backup safety net**
   - New `src/lib/backup-status.ts` records the last completed full export
     (`reelcipe-backup-info`) and a 7-day snooze
     (`reelcipe-backup-reminder-snooze`).
   - The cookbook screen always shows a last-backup line when recipes exist
     ("No cookbook backup yet..." or "Last backup: ..."). A reminder banner
     appears when no backup exists or the last one is 14 days old, with
     **Export backup** and **Not now**.
   - Paired households see "Family Command Center is your second copy." and the
     reminder and FCC dialog explain that sync covers synced recipes while
     ratings and cook history stay on the phone.
   - Help text and README/SUPPORT describe the reminder and the uninstall risk
     (`allowBackup=false` was kept; no automatic file backup was added).
   - **Native export crash fix found by the real-phone gate:** the old
     `exportBackup` sent the whole cookbook JSON through the pending Capacitor
     plugin call. When the system file picker paused the activity, Android
     tried to save that call twice (504,420 bytes each) and killed the app with
     `TransactionTooLargeException`. New `BackupExportFile.java` stages the
     JSON in the app cache and only keeps the small staged filename in the
     call data. `backupResult` streams the staged file to the chosen URI and
     deletes it on success or cancel.

4. **Alpha/beta ML Kit SDK guardrails**
   - Speech (alpha2) and Prompt (beta4) ML Kit dependencies stay pinned in
     `android/app/build.gradle` with comments. Details are in
     [SDK guardrails](SDK-GUARDRAILS.md).
   - `SpeechBridge.kt` and `LocalCookbookPlugin.java` catch `LinkageError` and
     other SDK/model failures and return friendly `SPEECH_SDK_UNAVAILABLE` /
     `SPEECH_ERROR` results; `OnDeviceRecipeAi.java` returns
     `AI_SDK_UNAVAILABLE`. Captions, photos and printed text still import when
     speech or Phone AI fails.
   - The `RECORD_AUDIO` manifest comment now explains the alpha speech SDK,
     file-only use, no microphone recording, and Play review context.

5. **Real-device release gate**
   - New [release checklist](RELEASE-CHECKLIST.md) with a mandatory real-phone
     item: install on a real phone, import one recipe end-to-end, and sync to
     Family Command Center before publishing. Linked from README and
     [SDK setup](SDK-SETUP.md). It was completed on the S26+ before this
     release was published.

## Checks run

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` / `npm run build` | exit 0 |
| `npm test` | 267 tests, 267 pass, 0 fail |
| Browser suites `browser reliability camera branding accessibility categories qwen fcc backup` | all 9 pass |
| `npm run android:sync` | exit 0 |
| `./android/gradlew -p android :app:testDebugUnitTest` | 50 tests, 0 failures, 0 errors, 0 skipped (16 test files; includes 3 `SecureTokenStoreTest` and 2 `BackupExportFileTest` tests) |
| `:app:assembleDebug` | success; `dishweaver-0.2.17-debug.apk` 68,700,493 bytes, SHA-256 `430f20e2c7172685428211b344f8261e53d5a818ec0dac5e1814ed1fb59750d7`; `apksigner verify` valid with debug cert `5b2032e2…6258`; aapt2 confirms package `app.reelcipe.cookbook`, label Dishweaver, version 0.2.17 / 65 |
| APK web assets | all 15 production `dist` files byte-identical inside the APK; only `cordova.js` and `cordova_plugins.js` are extra under `assets/public/` |
| `:app:assembleRelease` with no key | failed with the expected configuration message (build script unchanged) |
| `:app:assembleRelease` with a throwaway `/tmp` key | earlier signing-config check: success; `apksigner verify` valid, signer `CN=Dishweaver Release Test`, cert SHA-256 `ab213c62f22d3060dbcf8bbecef2254597acbeb43cef437a1d304ed48aaa50ff` (not the debug cert). Test APK and key were deleted; not published. |
| `security` browser suite | not run; it has the known baseline fixture failure (private ignored paths served as SPA fallback). `tests/security-validation.test.mjs` is part of `npm test` and passes. |

The browser backup test checks the list, unpaired and paired text, **Not now**
snooze, a real export download, the saved backup info, and the paired
second-copy message. The fcc browser test covers token migration,
repoint-without-re-pair, failed migration with recipes kept, and fresh pairing
with no token in Web Storage. The native `BackupExportFileTest` covers exact
JSON staging/copy, cache cleanup and rejection of path-like staged names.

## Real-phone verification

Device: Samsung Galaxy **SM-S947U** (Galaxy S26+), Android **17** (SDK 37). App
package `app.reelcipe.cookbook`.

### Upgrade and pairing migration

- Installed debug-key **0.2.17** (versionCode 65) with `adb install -r` over
  the paired **0.2.16-preview** (versionCode 64), then reinstalled the final
  build the same way. All installs returned `Success`.
- Before the release-gate recipe test, the database SHA-256 stayed
  `6f0659ea64a805bcf91575e60f6656abb773348c8d850db903231e305de293ee` with
  **17 recipes**.
- `shared_prefs/dishweaver_secure.xml` contains only the key
  `token_fcc_sync_token_v1` (encrypted value not printed). No plaintext token
  was present in that file.
- Live WebView inspection over DevTools (`https://localhost/`):
  - localStorage keys: `reelcipe-categories`, `reelcipe-fcc-sync`
  - saved pairing: `{"url":"https://hilsbosfcc.duckdns.org"}` with **no**
    `token` field
  - pre-update cursor was `2026-12-27T05:02:42.162Z`; sync advanced on its own
    without re-pairing (for example to `2026-12-27T06:36:55.773Z`, and to
    `2026-12-27T06:54:12.700Z` after the final reinstall)
  - no `reelcipe-fcc-sync-repair` flag
- Live phone UI text checked through the same DevTools connection:
  - Family Command Center dialog shows: "Second copy: synced recipes are saved
    on your Family Command Center server. Export a backup file as well to keep
    your own copy, including ratings and cook history that stay on this phone."
    Also "Last synced 12/27/2026, 1:36:57 AM. No changes are waiting. 0 sent ·
    0 received · 0 waiting."

### Release gate: import, sync, delete

- Through the phone UI: **Add recipe → Add recipe text**, entered "Dishweaver
  release gate test toast" with 2 slices bread, 1 tsp butter and 2 steps,
  clicked **Create recipe draft**, checked the review form, then **Save
  recipe**.
- The cookbook reached **18 recipes**. Sync reported `1 sent · 0 received ·
  0 waiting`, pending 0, conflicts 0, empty `lastError`, and FCC's pull endpoint
  returned 18 recipes including the test recipe (external ID
  `80d621ec-7a73-4f7f-b94c-51bb39a9a550`, version 1).
- Deleted the test recipe in the app. Sync reported `1 sent · 0 received ·
  0 waiting`; FCC's pull endpoint returned **17 active recipes** with a
  deletion tombstone for that external ID. The phone returned to **17 recipes**,
  17 known, 0 pending, 0 conflicts, 0 waiting, no error.

### Backup export on the phone

- The first attempt with the earlier APK crashed: `TransactionTooLargeException:
  data parcel size 1012272 bytes` while the document picker was open
  (`capacitorLastPluginCallOptions` and `capacitorLastPluginCallBundle` each
  held 504,420 bytes of backup JSON). Android reported `am_crash` for PID 28096
  at 01:49:43 and the app returned to the launcher; the picker had created a
  0-byte file. The fix is `BackupExportFile.java` and the updated
  `LocalCookbookPlugin.exportBackup`/`backupResult`.
- After rebuilding and reinstalling the fixed APK:
  - **Back up cookbook → SAVE** wrote `/sdcard/Download/dishweaver-backup.json`
    (247,283 bytes, format `reelcipe-backup`, version 1, 17 recipes, test
    recipe absent). The app stayed alive (PID 1821), the picker returned to
    `MainActivity`, and no app crash was logged.
  - The cookbook status changed to "Last backup: 12/27/2026, 1:54:50 AM
    (17 recipes). Family Command Center is your second copy." and the reminder
    hid.
  - **Back up cookbook → Back** cancelled the picker. The app stayed alive,
    backup info stayed at the previous value, the status line did not change,
    and no `backup-export-*` staged cache file remained.
  - The exported 17-recipe backup file remains in the phone's Downloads
    folder.

### Residual token history in WebView storage

The active `reelcipe-fcc-sync` value no longer contains a token. However,
WebView's LevelDB files still contain the old plaintext token in raw
pre-upgrade pages (confirmed by byte scan). Chromium keeps old localStorage
pages until it compacts them. Treat the old token as exposed until it is
replaced: pairing again issues a new token (and the old device/token can be
removed in FCC if offered). Clearing app/WebView data would also erase local
drafts/categories, so it was not done automatically. A fresh install never
writes a token to Web Storage.

## Remaining real-phone checks after publishing

1. **Release-key-signed install:** build with the real release key, do the
   backup -> uninstall preview -> install release -> restore -> re-pair path,
   and confirm recipes, favourites, notes, ratings and cook history survive.
   (A release-key APK cannot update over a debug-signed preview; this was not
   done on the owner's phone to avoid erasing data.)
2. **Native Restore cookbook:** restoring a backup file on a fresh install.
   Export and cancel were tested on the S26+; restore is covered by browser
   tests only.
3. **Real SDK/model failure:** unit and browser tests cover the guard paths, but
   an actual alpha speech or beta prompt SDK/model failure was not induced on a
   phone.
4. **Qwen on S24 Ultra:** physical S24 Ultra testing remains pending with the
   owner's niece; see [the tester checklist](QWEN-S24-TEST.md).
5. **Visual check:** UI text was verified in the live WebView and rendered in
   browser tests; no phone screenshot or visual layout inspection was done.

Not done as part of this pass: Google Play upload (a debug-signed preview is
not a Play release).
