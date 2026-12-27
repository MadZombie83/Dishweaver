# Dishweaver 0.2.17-preview — build and release notes

The verified Android APK is published as a GitHub pre-release under tag
**v0.2.17-preview**.
[Download the APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.17-preview/dishweaver-0.2.17-debug.apk)
or open the [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.17-preview).
The release also includes
[SHA256SUMS.txt](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.17-preview/SHA256SUMS.txt).
The 0.2.16, 0.2.15, 0.2.14 and 0.2.13 previews remain available as historical
releases. `main` and earlier tags were not changed.

This is the **safety pass** on top of the combined 0.2.16-preview build.
See [safety pass notes](SAFETY-PASS-0.2.17.md) for the full security and
verification record.

## Built artifact

- Filename: `dishweaver-0.2.17-debug.apk`.
- VersionName: `0.2.17`; versionCode: `65`.
- Size: **68,700,493 bytes**.
- Package: `app.reelcipe.cookbook`; app label: **Dishweaver**.
- Minimum Android: API 26 (Android 8); target/compile SDK: 36.
- Existing debug signing certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
  This is still a debug-key preview, not a Google Play release.

APK SHA-256:

```text
430f20e2c7172685428211b344f8261e53d5a818ec0dac5e1814ed1fb59750d7  dishweaver-0.2.17-debug.apk
```

## Included in this APK

- **Keystore-backed Family Command Center pairing:** the sync bearer token is
  now encrypted with AES-256-GCM under an Android Keystore key and kept in
  private SharedPreferences. Existing paired installs migrate without pairing
  again; repoint-without-re-pair keeps the same token. If migration fails,
  recipes are untouched and the app asks for re-pairing with a clear message.
  Active Web Storage no longer holds the token.
- **Backup reminder and second copy:** the cookbook shows the last-backup time,
  reminds the cook when a backup is due (14 days, or immediately when none
  exists), and offers **Export backup** and **Not now** (7-day snooze). Paired
  households see that Family Command Center sync is their second copy in the
  status line, reminder and FCC dialog.
- **Native backup export fix:** a real backup of 17 recipes is about 504 KB.
  Passing that JSON through the pending Capacitor plugin call crashed Android
  with `TransactionTooLargeException` when the document picker paused the app.
  The backup is now staged in the private cache (`BackupExportFile.java`) and
  only a small file name stays in the saved plugin call. Export and cancel were
  checked on the phone.
- **Release signing configuration:** keys stay outside the repository; release
  builds fail with a clear message when unconfigured. See
  [release signing](RELEASE-SIGNING.md). Preview APKs stay debug-signed so
  installed previews can update in place.
- **ML Kit guardrails:** Speech (alpha2) and Prompt (beta4) stay pinned; SDK and
  model failures return friendly errors and keep captions, photos and printed
  text usable. The `RECORD_AUDIO` manifest explanation is current. See
  [SDK guardrails](SDK-GUARDRAILS.md).
- **Real-device release gate:** [the release checklist](RELEASE-CHECKLIST.md)
  now requires a real-phone install, one end-to-end recipe import and a
  Family Command Center sync before publishing.
- The 0.2.16-preview features remain included: **Take photo** and saved-video
  text reading, flipped cook-time addition and the optional **Qwen fallback**.
- Saved databases, backup format, preferences, package ID and Family Command
  Center endpoints are unchanged.

## Build provenance and checks

The APK was built from the 0.2.17 safety pass changes on branch
`safety/keystore-backup-signing` with version 0.2.17 / versionCode 65 in
`android/app/build.gradle`, `package.json` and `package-lock.json`. Application
source and bundled web assets match the commit tagged `v0.2.17-preview`; only
documentation changed after the APK was built.

- `npx tsc --noEmit` and the production web build passed.
- `npm test`: **267 tests passed**, 0 failed.
- Browser suites `browser`, `reliability`, `camera`, `branding`,
  `accessibility`, `categories`, `qwen`, `fcc` and `backup`: all passed.
- `npm run android:sync`: passed.
- Gradle `:app:testDebugUnitTest :app:assembleDebug`: **BUILD SUCCESSFUL**;
  **50 native JVM unit tests**, 0 failures/errors/skips (includes 3
  `SecureTokenStoreTest` tests and 2 new `BackupExportFileTest` tests).
- `apksigner verify --print-certs`: signature valid, matching the existing
  debug key above. `aapt2 dump badging`: package, label, version/code and SDK
  levels verified.
- All **15 production web files** inside the APK are byte-identical to the
  fresh `dist` output. `assets/public/` also contains Capacitor's `cordova.js`
  and `cordova_plugins.js`. No signing key, model weights or cookbook data is
  inside the APK.
- Release-signing guard checks (separate from this debug preview): an
  unconfigured `:app:assembleRelease` failed with the expected message, and a
  release APK built with a throwaway `/tmp` key passed `apksigner verify` with
  the test certificate `CN=Dishweaver Release Test` (SHA-256
  `ab213c62f22d3060dbcf8bbecef2254597acbeb43cef437a1d304ed48aaa50ff`). That
  test APK and key were deleted.

The separate `security` browser suite has the known baseline fixture failure
(private ignored paths served as SPA fallback); it was not run and is not
counted. `tests/security-validation.test.mjs` passes in `npm test`.

## On-phone verification

Device: Samsung **SM-S947U** (Galaxy S26+), Android **17** / API 37, app
package `app.reelcipe.cookbook`.

- **Upgrade:** debug-key **0.2.17** (versionCode 65) installed with
  `adb install -r` over paired **0.2.16-preview** (versionCode 64), then the
  final build was reinstalled the same way. Both returned `Success`. Before the
  release-gate test, the database SHA-256 stayed
  `6f0659ea64a805bcf91575e60f6656abb773348c8d850db903231e305de293ee` with
  **17 recipes**.
- **Pairing migration:** `shared_prefs/dishweaver_secure.xml` contains only
  `token_fcc_sync_token_v1` (encrypted). Live WebView state has pairing
  `{"url":"https://hilsbosfcc.duckdns.org"}` with no token field, 17 known
  recipes, 0 pending, 0 conflicts, empty `lastError` and no repair flag. Sync
  advanced from the pre-upgrade cursor `2026-12-27T05:02:42.162Z` without
  pairing again. The FCC dialog showed the second-copy note.
- **Real-device release gate:** typed a test recipe into **Add recipe →
  Add recipe text → Create recipe draft → Review your recipe → Save recipe**.
  The cookbook reached 18 recipes and sync reported `1 sent · 0 received ·
  0 waiting`; a read of FCC's pull endpoint returned 18 recipes including
  `Dishweaver release gate test toast` (external ID
  `80d621ec-7a73-4f7f-b94c-51bb39a9a550`, version 1). The recipe was then
  deleted in the app. Sync reported `1 sent · 0 received · 0 waiting`; FCC
  returned 17 active recipes with a deletion tombstone for that external ID.
  The phone is back to 17 recipes with 0 pending, 0 conflicts and no error.
- **Backup export:** the first attempt exposed the
  `TransactionTooLargeException` crash described above (504,420-byte call
  options saved twice; app process died at 01:49:43). After the staging fix,
  **Back up cookbook → SAVE** wrote `/sdcard/Download/dishweaver-backup.json`
  (247,283 bytes, format `reelcipe-backup` version 1, 17 recipes) without
  crashing. The cookbook status changed to "Last backup: 12/27/2026, 1:54:50 AM
  (17 recipes). Family Command Center is your second copy." and the reminder
  hid. Cancelling the picker left the app alive, kept the previous backup
  info, and left no staged cache file. No app crash was logged after the fix.
  The exported 17-recipe backup file remains in the phone's Downloads folder.
- **Residual storage note:** the active sync state has no token, but raw
  WebView LevelDB history from pre-upgrade pages still contains the old
  plaintext token until Chromium compacts it. Treat the old token as exposed
  until it is replaced; re-pair to get a new token and remove the old one in
  FCC if offered.

## Update and remaining phone checks

This is a debug-key preview, not a Google Play release. Back up first, then
install over the existing app with `adb install -r` or the normal Android
update flow. Do not uninstall or clear app data. Package ID, database/backup
formats, local preferences and Family Command Center endpoints are unchanged.
A future release-key-signed APK cannot update over this debug-signed preview;
use the backup → uninstall → install → restore → re-pair path in
[release signing](RELEASE-SIGNING.md).

Remaining checks:

- Release-key-signed clean install and the channel-move restore path on a real
  phone, before publishing the first release-signed APK.
- Native **Restore cookbook** on a fresh install (export and cancel were tested
  on the S26+; restore was covered by browser tests only).
- A real alpha speech or beta prompt SDK/model failure on a phone (guard paths
  were tested with JVM and mocked browser tests).
- Physical S24 Ultra testing for the Qwen fallback remains pending with the
  owner's niece; see [the tester checklist](QWEN-S24-TEST.md).
- No phone screenshot or visual layout inspection was done; UI text was
  observed in the live WebView and in rendered browser tests.

## Publication

The source branch `safety/keystore-backup-signing` and tag `v0.2.17-preview`
were pushed to GitHub, and the GitHub pre-release was created from the tag.
Only `dishweaver-0.2.17-debug.apk` and `SHA256SUMS.txt` are attached; signing
keys, recipe databases and cookbook backups are not release assets. The
downloaded release APK and checksum were compared with the local files and
match the size and SHA-256 above.
