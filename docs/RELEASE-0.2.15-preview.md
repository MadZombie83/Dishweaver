# Dishweaver 0.2.15-preview — build and release notes

The verified Android APK is published as a GitHub pre-release from `main` under
tag **v0.2.15-preview**. [Download the APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.15-preview/Dishweaver-Android-0.2.15-preview.apk)
or open the [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.15-preview).
The release also includes [SHA256SUMS.txt](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.15-preview/SHA256SUMS.txt).
The 0.2.14 preview remains available as a historical release.

## Built artifact

- Filename: `Dishweaver-Android-0.2.15-preview.apk`.
- VersionName: `0.2.15`; versionCode: `60`.
- Size: **53,121,139 bytes**.
- Package: `app.reelcipe.cookbook`; app label: **Dishweaver**.
- Minimum Android: API 26 (Android 8); target/compile SDK: 36.
- Existing debug signing certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.

APK SHA-256:

```text
f749451a7f0f1aac54578eb2b3b90f2f7b5746163dac467533d86a03ff5c83a3  Dishweaver-Android-0.2.15-preview.apk
```

## Included in this APK

- Help and Phone AI share numbered setup instructions: the APK does not bundle
  Nano's model data; download missing data, wait for Installed and ready, then
  separately enable Automatic analysis. Already-ready phones skip downloading.
- Nano controls are grouped in their own section. Speech has independent status
  and download controls, with both Advanced and the existing Basic fallback path
  offered when downloadable. File transcription does not capture the microphone.
- Help describes local inference separately from platform requests, model setup,
  SDK diagnostic traffic and optional paired Family Command Center sync.
- Previously unbundled main-branch saved-video fixes are included: timed caption
  frames, title-card handling, partial-read warnings, and the three-frame cover
  chooser that ranks less text-heavy images first.

See [Phone AI setup](PHONE-AI-SETUP.md) for the actual controls. Downloading Nano
does not unlock unavailable media or supply missing source facts. The app's
Android 8 minimum does not guarantee Nano support on every device.

## Build provenance and checks

Built from reviewed source commit `798c44b4477e749d11309152be4cb1e6fc91e7ce`, plus
the 0.2.15 version/code increment and matching documentation changes in PR #3.
The UI and native source otherwise match that reviewed commit. The final build
source is recorded in [PR #3](https://github.com/MadZombie83/Dishweaver/pull/3).

- `npm ci --ignore-scripts`, `npm test`: **241 tests passed**, 0 failed.
- `npm run android:sync`: TypeScript/production web build passed and Capacitor
  copied the fresh assets into Android before assembly.
- Gradle `:app:testDebugUnitTest :app:assembleDebug`: **BUILD SUCCESSFUL**;
  **41 native unit tests**, 0 failures/errors/skips.
- Browser/import, reliability, camera, branding, accessibility and categories:
  all **six suites passed**. Native model/media responses in browser tests are
  simulated; they are not real-phone inference or platform-access proof.
- `apksigner verify --print-certs`: signature valid, matching the existing key.
  `aapt2 dump badging`: package, label, version/code and SDK levels verified.
- All **13 production web files** inside the APK are byte-identical to the fresh
  `dist` output. The bundled JavaScript contains the 0.2.15 About version, required
  Nano-download instructions, preparing/ready distinction, Automatic analysis,
  both speech-download controls and updated network/privacy explanation.
- Packaged permissions remain Internet, vibration, file-audio access, optional
  camera, AICore service binding, network state and the app's protected receiver
  permission. No new permission or SDK dependency was introduced.

The separate security browser suite has a known clean-checkout fixture failure:
it expects a nonexistent ignored private-file path to return 403/404, while Vite
returns its SPA fallback with 200. This also reproduced on unchanged main before
this work; it does not establish that a real signing key was served. That suite
was not counted among the six passing suites. The existing web bundle-size
advisory is unchanged in kind.

## Update and remaining phone checks

This is a debug-key preview, not a Google Play release. Export a cookbook backup,
then install over the existing app with `adb install -r` or the normal Android
update flow. Do not uninstall or clear app data. Package ID, database/backup
formats, local preferences and Family Command Center endpoints are unchanged.

No installation on the owner's phone, real Nano download/inference, or new live
social-post import was performed for this build. Confirm those on the phone;
building successfully and checking bundled help do not establish them.

## Publication

PR #3 was merged into `main`; the release tag includes the matching version,
source and documentation. GitHub's uploaded-asset digest and size match the
verified local APK above. Only the APK and checksum file are attached; signing
keys and cookbook data are not release assets.
