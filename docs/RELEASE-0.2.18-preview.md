# Dishweaver 0.2.18-preview — build and release notes

The Android APK is published as a GitHub pre-release under tag
**v0.2.18-preview**.
[Download the APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.18-preview/dishweaver-0.2.18-debug.apk)
or open the [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.18-preview).
The release also includes
[SHA256SUMS.txt](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.18-preview/SHA256SUMS.txt).
The 0.2.17, 0.2.16, 0.2.15, 0.2.14 and 0.2.13 previews remain available as
historical releases. `main` and earlier tags were not changed.

This preview adds an **experimental, optional offline dictation layer** on top
of the 0.2.17 safety pass. It is off by default and requires an explicit 141 MiB
speech model download. Speech release gates for a commercial release remain
open; see [speech architecture and release gates](speech/README.md) and
[the test-build record](TEST-BUILD-0.2.18.md).

## Built artifact

- Filename: `dishweaver-0.2.18-debug.apk`.
- VersionName: `0.2.18`; versionCode: `66`.
- Size: **72,498,465 bytes**.
- Package: `app.reelcipe.cookbook`; app label: **Dishweaver**.
- Minimum Android: API 26 (Android 8); target/compile SDK: 36.
- Existing debug signing certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
  This is still a debug-key preview, not a Google Play release.

APK SHA-256:

```text
1eb922d055d530f26f88a8f548c48b653d2dc0d4c89ff370cf5b9ec935c99f23  dishweaver-0.2.18-debug.apk
```

## Included in this APK

- **Optional offline dictation (experimental):** **Voice & speech settings**
  (microphone icon) adds an off-by-default English dictation option for recipe
  text, names, ingredients, instructions, notes and search. The model
  (Whisper Base English, 141 MiB) is not in the APK; the cook must explicitly
  download it over HTTPS from Hugging Face, with checksum verification and
  atomic install. Recording starts only after **Start recording**; audio stays
  in memory, stops on Cancel or backgrounding, and processing runs on the phone
  with no recognition request to a server. Transcripts must be reviewed and
  inserted explicitly; typed text and selections are kept, and undo is
  available. This is separate from Phone AI's Advanced/Basic transcription of
  imported post audio; no cooking commands or automatic recipe writes are added.
  Phone accuracy, microphone lifecycle/privacy, offline recognition and
  thermal/performance acceptance are still pending.
- **All 0.2.17 safety work remains included:** Keystore-backed Family Command
  Center pairing (existing paired installs migrate without pairing again),
  backup reminder and second-copy note, native backup export staging fix,
  release signing configuration with unconfigured builds failing clearly, and
  pinned ML Kit guardrails. `RECORD_AUDIO` is still used for the ML Kit file
  transcription path, and now also for optional dictation after explicit
  consent.
- The 0.2.16-preview features remain included: **Take photo**, saved-video text
  reading, flipped cook-time addition and the optional **Qwen fallback**.
- Saved databases, backup format, preferences, package ID and Family Command
  Center endpoints are unchanged. No Whisper model weights are bundled.

## Build provenance and checks

The APK was built from the 0.2.18 changes on branch
`safety/keystore-backup-signing` with version 0.2.18 / versionCode 66 in
`android/app/build.gradle`, `package.json` and `package-lock.json`. Source and
bundled web assets match the commit tagged `v0.2.18-preview`; only documentation
changed after the APK was built.

- `npm test`: **271 tests passed** across 34 test files, 0 failed (includes the
  new speech session tests).
- `npm run build`: passed; the existing chunk-size advisory remains.
- Browser suites: all **eleven** passed (`browser`, `reliability`, `camera`,
  `branding`, `security`, `accessibility`, `categories`, `qwen`, `fcc`,
  `backup`, `speech`). Native speech services are simulated in the browser.
- `npm run android:sync`: passed; the packaged web interface matches `dist/`
  byte-for-byte.
- Gradle `:app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest`:
  **BUILD SUCCESSFUL**; **53 native JVM unit tests**, 0 failures/errors. After
  the last interface-only edit, `:app:assembleDebug` was run again and
  succeeded. The instrumentation probes compile but were **not run** on a
  device.
- `apksigner verify --print-certs`: signature valid, matching the existing
  debug key above. `aapt2 dump badging`: package, label, version/code and SDK
  levels verified.
- No Whisper, Qwen or Gemini Nano model weights, signing key or cookbook data
  are inside the APK; only the app's existing bundled OCR models remain.
- A desktop CPU benchmark of the native speech core is recorded in
  [BENCHMARK.md](speech/BENCHMARK.md): Base English misrecognized one fractional
  amount in the synthetic corpus, so no quantity-accuracy target is claimed.

## On-phone verification

Device: Samsung **SM-S947U** (Galaxy S26+), Android **17** / API 37, app
package `app.reelcipe.cookbook`.

- **Upgrade:** debug-key **0.2.18** (versionCode 66) installed with
  `adb install -r` over **0.2.17** (versionCode 65). It returned `Success`.
- **Data retained:** the database SHA-256
  `71244db22c00fe5fafa0fd3fb581fbde877f3b29a10dd40498adc8ce0b71d181` with
  **17 recipes** and SQLite integrity `ok` was recorded before the update, and
  the database and shared preferences were byte-identical immediately after
  installation (before launch). No uninstall, data clear or replacement signing
  key was used.
- **Launch:** the installed package reports 0.2.18 / code 66. The cold launch
  reported `Status: ok`, logged no crash, and the home screen showed the saved
  recipes and the **Voice & speech settings** button.
- **Not confirmed on the phone:** the automated UI check did **not** confirm
  that the Voice & speech panel and its controls opened (the check matched the
  header button label; the phone was disconnected before a recheck). Opening
  that panel and every recording, download and lifecycle check still need
  hands-on phone testing. No microphone recording or model download was started
  by the agent.

## Update and remaining checks

This is a debug-key preview, not a Google Play release. Back up first, then
install over the existing app with `adb install -r` or the normal Android
update flow. Do not uninstall or clear app data. Package ID, database/backup
formats, local preferences and Family Command Center endpoints are unchanged.
A future release-key-signed APK cannot update over this debug-signed preview;
use the backup → uninstall → install → restore → re-pair path in
[release signing](RELEASE-SIGNING.md).

Speech gates still open (see
[speech release gates](speech/README.md#release-gates-still-requiring-a-device)):

- On-phone recognition accuracy (including fractions, units, temperatures and
  time), cold/warm latency, memory, battery and thermal behavior, accents and
  kitchen noise.
- Microphone permission denial/revocation, audio focus/interruption,
  lock/background/process-death behavior, and zero capture after stop.
- Download cancel/resume, checksum failure, disk-full, repair, removal,
  upgrade/model reuse and disabling, without changing recipes or pairing.
- Network-blocked Android recognition with capture/traffic inspection;
  TalkBack/keyboard/focus and small-screen layout.

Other pending checks:

- Release-key-signed clean install and the channel-move restore path on a real
  phone, before publishing the first release-signed APK.
- Native **Restore cookbook** on a fresh install.
- A real alpha speech or beta prompt SDK/model failure on a phone.
- Physical S24 Ultra testing for the Qwen fallback remains pending with the
  owner's niece; see [the tester checklist](QWEN-S24-TEST.md).
- No phone screenshot or visual layout inspection was done; UI text was
  observed in the live WebView and in rendered browser tests.

## Publication

The source branch `safety/keystore-backup-signing` and tag `v0.2.18-preview`
were pushed to GitHub, and the GitHub pre-release was created from the tag.
Only `dishweaver-0.2.18-debug.apk` and `SHA256SUMS.txt` are attached; signing
keys, recipe databases and cookbook backups are not release assets. The
downloaded release APK and checksum were compared with the local files and
match the size and SHA-256 above.
