# Release checklist

Use this checklist before publishing any Dishweaver APK (preview or release).
Do not publish while a required item is unchecked. Record the phone result and
anything not verified in the release notes.

## 1. Real-device gate (mandatory)

For a build containing optional microphone dictation, also complete the
[speech-specific release gates](speech/README.md#release-gates-still-requiring-a-device).
The working-tree speech feature is experimental; browser doubles and desktop
CPU benchmarks do not clear its on-phone privacy or quantity-accuracy gates.

0.2.15-preview was published without a phone install. That must not repeat.
The 0.2.18-preview pre-release was published as an experimental preview at the
owner's direction with the speech device gates below still open; that does not
change this checklist for any commercial release or future preview.

- [ ] Install the candidate APK on a real Android phone with existing data.
      Use `adb install -r` over the installed app when the signing key is the
      same. If the key changed, follow the backup → uninstall → install →
      restore → re-pair steps in [release signing](RELEASE-SIGNING.md).
- [ ] Record the recipe count before and after. Confirm saved recipes,
      favourites, notes, ratings and cook history are still present (database
      hash unchanged when checking an in-place update).
- [ ] Import **one recipe end-to-end** on the phone (link, photo, or caption),
      review it and save it.
- [ ] With Family Command Center paired, confirm the imported recipe syncs to
      FCC and appears in the household cookbook. If the phone was paired before
      the update, confirm sync still works without pairing again.
- [ ] Open **Family Command Center** and confirm the second-copy note is shown.
      Export a backup and confirm the last-backup line updates.
- [ ] Check Phone AI if changed: Nano device test, speech status, and that an
      import still works when speech or its SDK is unavailable.
- [ ] Record phone model, Android version, app versionCode, date and what was
      not checked. If the real-phone check was not done, do not publish.

## 2. Code and tests

- [ ] Version and versionCode updated in `android/app/build.gradle`,
      `package.json` and `package-lock.json`.
- [ ] `npm test` passes (unit and security-validation tests, including
      fcc-sync, fcc-worker, backup-status, fcc-token and sdk-guardrails).
- [ ] `npx tsc --noEmit` passes and `npm run android:sync` builds fresh assets.
- [ ] `./android/gradlew -p android :app:testDebugUnitTest` passes, including
      `SecureTokenStoreTest`.
- [ ] Browser suites pass: browser, reliability, camera, branding,
      accessibility, categories, qwen, fcc, backup. Note the known clean-checkout
      fixture issue in the security browser suite if it is not run.
- [ ] `:app:assembleDebug` succeeds. `:app:assembleRelease` succeeds with release
      signing configured (see [release signing](RELEASE-SIGNING.md)).
- [ ] Alpha/beta ML Kit pins unchanged, or re-validated with a phone test; see
      [SDK guardrails](SDK-GUARDRAILS.md). Manifest `RECORD_AUDIO` comment is
      still accurate.

## 3. Signed artifact and docs

- [ ] APK signature checked with `apksigner verify --print-certs`; signer
      certificate matches the intended key and is recorded in the notes.
- [ ] Bundled web files in the APK match the fresh `dist` output.
- [ ] APK SHA-256 and `SHA256SUMS` file recorded; no key, password, recipe
      database or user backup is attached to the release.
- [ ] README, SUPPORT, release notes and help text match what the APK does and
      do not describe unpublished builds as published.
- [ ] No upload to Google Play unless a separate Play plan is approved.

## 4. Publish

- [ ] Create the release tag from the reviewed commit and upload only the APK
      and `SHA256SUMS.txt` as GitHub release assets.
- [ ] Download the published assets once and compare size and SHA-256 with the
      local files.
- [ ] Leave old releases and tags unchanged.
