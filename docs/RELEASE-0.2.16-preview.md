# Dishweaver 0.2.16-preview — build and release notes

The verified Android APK is published as a GitHub pre-release under tag
**v0.2.16-preview**. [Download the APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.16-preview/Dishweaver-Android-0.2.16-preview.apk)
or open the [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.16-preview).
The release also includes [SHA256SUMS.txt](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.16-preview/SHA256SUMS.txt).
The 0.2.15, 0.2.14 and 0.2.13 previews remain available as historical releases.

This is the first combined build with recipe photo capture and the optional
Qwen fallback. The isolated Qwen-only candidate (version 0.2.16, versionCode 61)
was not published because it does not contain camera capture. Main and the
earlier preview releases were not changed.

## Built artifact

- Filename: `Dishweaver-Android-0.2.16-preview.apk`.
- VersionName: `0.2.16`; versionCode: `64`.
- Size: **68,567,144 bytes**.
- Package: `app.reelcipe.cookbook`; app label: **Dishweaver**.
- Minimum Android: API 26 (Android 8); target/compile SDK: 36.
- Existing debug signing certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.

APK SHA-256:

```text
866d26bbc67ee8312090ed7d920d250ed5c8bb8397de304169c3978cd13c7162  Dishweaver-Android-0.2.16-preview.apk
```

## Included in this APK

- **Take photo** in **Read recipe image**: opens the phone camera through the app's
  existing `CAMERA` permission, reads printed recipe text on the phone with
  ML Kit text recognition, and keeps the photo as the draft cover. Denying camera
  access leaves image selection and the rest of the import paths usable. The
  temporary camera file is deleted after reading.
- **Saved-video text reading**: a high-contrast frame view picks up white
  on-screen text, restores title words and amounts cut off by low contrast, and
  keeps repeated, conflicting or different-dish readings under the existing
  review rules.
- **Cook time with flipped food**: step 4 (2 minutes) plus step 5 ("Flip and cook
  for 1 minute more") gives `Cook: 3 minutes`. A camera-read "l minute" counts
  as 1 minute. New foods, new batches and rest steps are not added.
- **Qwen fallback for Phone AI**: Nano remains the preferred ready engine. When
  Nano is not ready, an installed Qwen2.5-1.5B-Instruct Q4_K_M model is used
  locally after an explicit download. The app keeps progress, cancel, resume
  with Content-Range checks, full SHA-256 verification, removal, **Test Qwen**,
  independent engine selection, actual-engine provenance, and the shared JS
  source-excerpt and ingredient checks for both engines. The 1.12 GB model is
  not bundled in the APK or recipe backups. Qwen needs a supported 64-bit phone
  with at least 6 GiB RAM. **Physical S24 Ultra testing is pending**; see
  [the tester checklist](QWEN-S24-TEST.md).
- Updated in-app help, Phone AI guide, credits and bundled notices for
  Qwen2.5 (Apache 2.0) and llama.cpp (MIT). Existing saved recipes, database and
  backup formats, preferences and Family Command Center sync are unchanged.

## Build provenance and checks

Built from combined source commit `2fa0df4` (camera and saved-video commit
`104ec9f` merged with the Qwen branch `c594cf0` from PR #4) and the matching
documentation changes in the commit tagged `v0.2.16-preview`. Application source,
native configuration and bundled web assets are the same in both commits; only
documentation changed after the APK was built. Version 0.2.16 / versionCode 64 is
set in `android/app/build.gradle`, `package.json` and `package-lock.json`. The
build used NDK **28.2.13676358** and CMake **3.31.6**; CMake downloaded and
checked the pinned llama.cpp archive.

- `npm test`: **258 tests passed**, 0 failed.
- `npx tsc --noEmit` and the production web build passed. `npm run android:sync`
  copied the fresh assets into Android before assembly.
- `node tests/run-browser.mjs browser camera qwen reliability`: passed (37
  checks). `branding`, `accessibility` and `categories` also passed. Native
  model and media responses in browser tests are simulated; they are not
  real-phone inference or platform-access proof.
- Gradle `:app:testDebugUnitTest :app:assembleDebug`: **BUILD SUCCESSFUL**;
  **45 native JVM unit tests**, 0 failures/errors/skips.
- Gradle `:app:assembleDebugAndroidTest`: **BUILD SUCCESSFUL**; the on-phone test
  APK compiles, including `RecipePhotoReaderTest` and `QwenInferenceTest`. No
  connected instrumentation run was started, because `connectedDebugAndroidTest`
  uninstalls the app and clears its data.
- `apksigner verify --print-certs`: signature valid, matching the existing key.
  `aapt2 dump badging`: package, label, version/code and SDK levels verified.
- All **15 production web files** inside the APK are byte-identical to the fresh
  `dist` output. The APK's `assets/public/` also contains Capacitor's
  `cordova.js` and `cordova_plugins.js`. The bundled JavaScript contains the
  0.2.16 About version, **Take photo**, **Qwen fallback**, the phone AI setup
  guide and the Qwen license notices.
- Qwen native libraries are present for arm64-v8a and x86_64, with
  `libc++_shared.so`; the arm64 Qwen library's load segments use 16 KB alignment
  (`0x4000`). ML Kit OCR libraries remain for arm64-v8a, armeabi-v7a, x86 and
  x86_64; the rest of the app keeps its existing architecture support. No model
  weights, partial download, signing key or cookbook data is inside the APK.
- Packaged permissions remain Internet, vibration, audio access, optional camera,
  AICore service binding, network state and the app's protected receiver
  permission.

The separate security browser suite has a known baseline fixture failure: it
expects a nonexistent ignored private-file path to return 403/404, while Vite
returns its SPA fallback with 200. It was not run for this build and is not
counted among the passing suites. That fixture does not establish that a real
signing key was served. Existing bundle-size and Gradle deprecation advisories
remain.

## On-phone verification

The combined APK was installed over versionCode 63 on the owner's Samsung
SM-S947U (Android 17/API 37, 11.3 GB RAM) with `adb install -r`. The app kept
version 0.2.16 / versionCode 64. The cookbook database SHA-256 stayed
`6f0659ea64a805bcf91575e60f6656abb773348c8d850db903231e305de293ee`
through every check (17 saved recipes, 0 pending sync changes), and a saved
recipe opened with its ingredients and steps.

- **Photo capture:** **Read recipe image → Take photo** opened Samsung Camera;
  the shutter and confirm returned the photo to Dishweaver. The phone was lying
  flat, so the photo was dark and the app showed "No readable text was found in
  that photo. Try again in good light, or choose an image instead." No draft was
  saved, and the temporary photo was deleted.
- **Camera permission:** with camera permission revoked through adb, **Take
  photo** opened Android's camera permission prompt. After permission was
  granted, the camera opened; cancelling returned with no draft and no error.
- **Photo recipe extraction:** three real recipe screenshots chosen with
  **Choose images** produced three drafts; the first held OCR'd ingredients and
  the second held OCR'd instructions (`Steps: 1 minute`). They were cancelled
  and nothing was saved.
- **Card text extraction:** the exact OCR text from the printed HONEY OAT
  PANCAKES card in **Add caption or transcript** showed **Review your recipe**
  with `HONEY OAT PANCAKES`, Servings `4`, Time `Cook: 3 minutes`, its
  ingredients and 11 instruction lines. The draft was cancelled with no recovery
  draft left behind.
- **Qwen fallback:** Nano showed **Installed and ready**; Qwen showed **Qwen
  model download needed**. **Download Qwen (1.12 GB)** over Wi-Fi showed progress
  (0.17 GB to 1.07 GB in about 12 seconds), verified the SHA-256 and showed
  **Qwen installed and ready**; **Automatic analysis** stayed off. **Test Qwen**
  passed (between 5 and 10 seconds; after resume it passed again at 10 seconds).
  **Cancel Qwen** during a download left `Qwen download paused: 0.22 / 1.12 GB`,
  the message "Qwen was interrupted. Keep Dishweaver open and try again." and a
  215,550,135-byte partial file. **Resume Qwen download** continued from it
  (0.43, 0.72, 0.99 GB), verified it and returned to **Qwen installed and ready**
  in 12 seconds. **Remove Qwen model** returned to **Qwen model download
  needed** and deleted the files; the model was removed again after the checks.
  No app crash was logged.
- Because Nano was ready on this phone, automatic selection preferred Nano. The
  automatic fallback to Qwen when Nano is not ready was checked with the
  JavaScript and browser tests and the earlier isolated emulator runs described
  in [Qwen validation](QWEN-VALIDATION.md), not on this phone.

Test screenshots pushed to the phone were deleted, and no test draft or model
remains in the app. A readable printed card was not re-photographed after the
merge because the phone was lying flat; camera OCR was checked before the merge
and by the Android tests, and image OCR was checked with chosen recipe images in
this build.

## Update and remaining phone checks

This is a debug-key preview, not a Google Play release. Export a cookbook backup,
then install over the existing app with `adb install -r` or the normal Android
update flow. Do not uninstall or clear app data. Package ID, database/backup
formats, local preferences and Family Command Center endpoints are unchanged.

Physical S24 Ultra validation remains pending with the owner's niece. Use
[the S24 Ultra checklist](QWEN-S24-TEST.md) for first-download timing, real-phone
inference time, offline behavior, heat/memory and source-to-draft accuracy.
Downloading Qwen cannot unlock private posts or refused media; it analyzes
available caption, text-recognition or speech text.

## Publication

The combined source branch `fix/video-ocr` and tag `v0.2.16-preview` were pushed
to GitHub; `main` and earlier tags were not changed. The tag includes the
matching version, combined source and documentation. GitHub's uploaded-asset
digest and size match the verified local APK above. Only the APK and
`SHA256SUMS.txt` are attached; signing keys and cookbook data are not release
assets. The Qwen-only candidate APK was not published.
