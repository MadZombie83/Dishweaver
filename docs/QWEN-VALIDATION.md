# Qwen fallback validation — 0.2.16 test candidate

This is an isolated Qwen candidate, not a combined camera/Qwen release. Main and
the published 0.2.15-preview download are unchanged. Coordinate with Buffy's
camera work before merging and choosing the combined release version/code.
**No physical S24 Ultra test has been performed.**

## Completed checks

- 248 JavaScript unit tests pass, including provider selection, actual-provider
  provenance, source grounding and rejection of ingredient counts as servings.
- 44 Android JVM unit tests pass, including checksum, cancellation, exact resume
  ranges and refusal to mark partial/unverified files ready.
- Browser, reliability, camera, branding, accessibility and categories suites
  passed. Browser/reliability/accessibility were rerun after final AI changes.
- The focused Qwen browser suite passes explicit download, progress, verification,
  interruption/resume, sample test, automatic opt-in, source grounding, removal,
  closing cleanup and a 320px screen. These use native doubles, not a real model.
- Web build, Capacitor sync, Android APK and instrumentation APK builds pass.
- Real Qwen inference passed on an isolated x86_64 Android API 37 emulator with
  8 GB configured RAM, using the official checksum-verified weights. The final
  egg-toast sample returned its exact title, two ingredients, two steps and
  `2 minutes`, with unstated servings empty. The final generation took about
  44 seconds in this emulator; this is not an S24 Ultra performance estimate.
- Real cancellation passed before inference and during an active request.
- The production HTTPS downloader resumed the last 1 MiB of a preseeded real
  model, verified the complete SHA-256, marked it ready, invalidated a changed
  file timestamp, and recovered by re-verifying the intact file without a new
  download. This was not a complete first-download test on a physical phone.
- Real inference/cancellation passed again with Wi-Fi disabled, mobile service
  unregistered and airplane mode enabled in the isolated emulator. Connectivity
  reported **Active default network: none** both before and after the test.

The initial unoptimized debug inference timed out. The native build now applies
`-O3` to all inference units, including debug/test APKs; final real-model checks
use those optimized kernels. A guessed serving count seen in the initial model
output led to an explicit-yield check shared by both engines. Missing serving
information stays blank even if its number occurs among the ingredients.

## APK verification

- Local file: `releases/qwen-test-0.2.16/Dishweaver-Qwen-test-only-0.2.16.apk`.
- Package `app.reelcipe.cookbook`, versionName `0.2.16`, versionCode `61`.
  These numbers are provisional until camera integration is reconciled.
- Size: 75,414,818 bytes.
- SHA-256: `0ec590e233f137e844b1c54126fc89af2e8c6f89715dbb62907526ee85fbf428`.
- APK signature verifies using the existing signer; certificate SHA-256:
  `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
- All 15 built web/help/license assets match the APK byte for byte.
- Qwen native libraries are present for arm64-v8a and x86_64. The arm64 Qwen
  library's load segments have 16 KB alignment.
- No model weights, partial download, keystore or private signing material is
  bundled. The 1.12 GB model is a separate explicit download.

The known baseline security-browser fixture issue remains: it expects 403/404
for a nonexistent ignored key path while Vite serves its SPA fallback with 200.
That suite is not included in the passing-suite claim above. No signing key is
in the source or APK. Existing bundle-size and Gradle deprecation advisories
remain; no dependency upgrades were made outside native integration.

## Still required

Use [the S24 Ultra checklist](QWEN-S24-TEST.md) for first download, real phone
inference time, offline behavior, heat/memory and source-to-draft accuracy.
Real imports also depend on access to the original caption, slides or audio;
Qwen cannot unlock blocked media. The user's niece will test the S24 Ultra.
Merge and retest the camera feature with Qwen before publishing a combined APK.
