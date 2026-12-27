# Qwen fallback validation — combined 0.2.16-preview

The Qwen fallback from PR #4 (`codex/qwen-fallback`) is merged with the
recipe-camera and saved-video work in the combined 0.2.16-preview build
(versionName `0.2.16`, versionCode `64`). The isolated Qwen-only candidate
(versionCode 61) was never published because it does not contain camera capture.
Main and the published 0.2.15-preview, 0.2.14-preview and 0.2.13-preview
releases were not changed. **No physical S24 Ultra test has been performed; it
remains pending with the owner's niece.**

## Checks for the combined build

- 258 JavaScript unit tests pass (`npm test`), including camera and video-text
  extraction, flipped cook times, provider selection, actual-provider
  provenance, source grounding and rejection of ingredient counts as servings.
- 45 Android JVM unit tests pass (`:app:testDebugUnitTest`), including model
  checksum, cancellation, exact resume ranges and refusal to mark
  partial/unverified files ready.
- Seven browser suites pass: browser, reliability, camera, qwen, branding,
  accessibility and categories. They cover the camera dialog and permission
  fallback, image and video text flows, recipe extraction, and the focused Qwen
  checks below. Browser tests use native doubles and do not prove inference.
- The focused Qwen browser suite passes explicit download, progress, verification,
  interruption/resume, sample test, automatic opt-in, source grounding, removal,
  closing cleanup and a 320px screen.
- TypeScript, the production web build, Capacitor sync and
  `:app:assembleDebug` pass with NDK **28.2.13676358** and CMake **3.31.6**.
  CMake downloads and verifies the pinned llama.cpp archive at build time.
- `:app:assembleDebugAndroidTest` compiles the on-phone tests, including
  `RecipePhotoReaderTest` and `QwenInferenceTest`. No connected instrumentation
  run (`connectedDebugAndroidTest`) was started, because it uninstalls the app
  and clears its data.
- The combined build was installed over versionCode 63 on the owner's Samsung
  SM-S947U (Android 17/API 37, 11.3 GB RAM). The database SHA-256 stayed
  `6f0659ea64a805bcf91575e60f6656abb773348c8d850db903231e305de293ee`
  (17 saved recipes, 0 pending sync changes) through all checks, and a saved
  recipe opened with its ingredients and steps.
- **Photo capture:** **Read recipe image → Take photo** opened Samsung Camera;
  the shutter and confirm returned the photo to Dishweaver. The phone was lying
  flat, so the captured photo was dark and the app showed its empty-text message
  ("No readable text was found in that photo. Try again in good light, or choose
  an image instead."). No draft was stored, and the temporary photo was deleted.
  With camera permission revoked through adb, **Take photo** opened Android's
  camera permission prompt; after permission was granted the camera opened, and
  cancelling returned with no draft and no error.
- **Photo recipe extraction:** three real recipe screenshots chosen with
  **Choose images** made three drafts. The first held OCR'd ingredients; the
  second held OCR'd instructions and a time of `Steps: 1 minute`. The drafts
  were cancelled and nothing was saved.
- **Card text extraction:** the exact 645-character OCR text from the printed
  HONEY OAT PANCAKES card was pasted into **Add caption or transcript**.
  **Review your recipe** showed `HONEY OAT PANCAKES`, Servings `4`, Time
  `Cook: 3 minutes`, its ingredients and 11 instruction lines. The draft was
  cancelled and no recovery draft remained.
- **Qwen on the phone:** Nano showed **Installed and ready**; Qwen showed
  **Qwen model download needed**. **Download Qwen (1.12 GB)** over Wi-Fi showed
  progress (0.17 GB to 1.07 GB in about 12 seconds), verified the SHA-256 and
  showed **Qwen installed and ready**. **Automatic analysis** stayed off.
  **Test Qwen** passed (between 5 and 10 seconds; a second run after resume also
  passed at 10 seconds). **Cancel Qwen** during a download left
  `Qwen download paused: 0.22 / 1.12 GB`, the message "Qwen was interrupted.
  Keep Dishweaver open and try again." and a 215,550,135-byte partial file.
  **Resume Qwen download** continued from that file (0.43, 0.72, 0.99 GB),
  verified it and returned to **Qwen installed and ready** in 12 seconds.
  **Remove Qwen model** returned to **Qwen model download needed** and deleted
  the files. The model was removed again after the checks. No app crash was
  logged.
- Because Nano was ready on this phone, automatic selection preferred Nano. The
  automatic fallback to Qwen when Nano is not ready is covered by the JavaScript
  and browser tests with native doubles, not by this phone session.

## Earlier Qwen-candidate checks (before the camera merge)

- Real Qwen inference passed on an isolated x86_64 Android API 37 emulator with
  8 GB configured RAM, using the official checksum-verified weights. The final
  egg-toast sample returned its exact title, two ingredients, two steps and
  `2 minutes`, with unstated servings empty. That generation took about
  44 seconds in the emulator; this is not an S24 Ultra performance estimate.
- Real cancellation passed before inference and during an active request.
- The production HTTPS downloader resumed the last 1 MiB of a preseeded real
  model, verified the complete SHA-256, marked it ready, invalidated a changed
  file timestamp, and recovered by re-verifying the intact file without a new
  download. The combined-build phone check above also exercised cancel, resume,
  verification and removal through the app.
- Real inference and cancellation passed again with Wi-Fi disabled, mobile
  service unregistered and airplane mode enabled in the isolated emulator.
  Connectivity reported **Active default network: none** before and after.

The initial unoptimized debug inference timed out. The native build now applies
`-O3` to all inference units, including debug/test APKs. A guessed serving count
seen in the initial model output led to an explicit-yield check shared by both
engines. Missing serving information stays blank even if its number occurs
among the ingredients.

## Combined APK verification

- Local file: `releases/Dishweaver-Android-0.2.16-preview.apk`.
- Package `app.reelcipe.cookbook`, label `Dishweaver`, versionName `0.2.16`,
  versionCode `64`, minSdk `26`, targetSdk `36`.
- Size: 68,567,144 bytes.
- SHA-256: `866d26bbc67ee8312090ed7d920d250ed5c8bb8397de304169c3978cd13c7162`.
- Signed with the existing debug key; certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
- All 15 files from the fresh `dist` build match the APK's `assets/public/`
  files byte for byte. The other two packaged files there are Capacitor's
  `cordova.js` and `cordova_plugins.js`. The bundled JavaScript contains the
  0.2.16 About version, **Take photo**, **Qwen fallback**, the phone AI setup
  guide and both Qwen license notices.
- Qwen native libraries are present for arm64-v8a and x86_64, with
  `libc++_shared.so`. The arm64 Qwen library's load segments are 16 KB aligned
  (`0x4000`). ML Kit OCR libraries remain for arm64-v8a, armeabi-v7a, x86 and
  x86_64. No model weights, partial download, keystore or signing material is
  bundled; the 1.12 GB model is a separate explicit download.

The known baseline security-browser fixture issue remains: it expects 403/404
for a nonexistent ignored key path while Vite serves its SPA fallback with 200.
That suite was not run for this build and is not part of the passing-suite list
above. Existing bundle-size and Gradle deprecation advisories remain; the build
adds only the pinned Qwen native integration and the NDK/CMake tools.

## Still required

Use [the S24 Ultra checklist](QWEN-S24-TEST.md) for first-download timing, real
S24 Ultra inference time, offline behavior, heat/memory and source-to-draft
accuracy. Real imports also depend on access to the original caption, slides or
audio; Qwen cannot unlock blocked media. The owner's niece will test the S24
Ultra. A readable printed card was not re-photographed with the merged camera
after the merge because the phone was lying flat; image OCR was checked with
chosen recipe images in this build, and camera OCR was checked before the merge
and by the Android tests.
