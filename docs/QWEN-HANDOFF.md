# Qwen / camera merge record

The Qwen fallback from `codex/qwen-fallback` (PR #4, based on main commit
`8199cea4b14fbdfa595c5e11b7d331b82a0ed20f`) was merged into the recipe-camera
and saved-video branch `fix/video-ocr`. The combined source is published under
tag `v0.2.16-preview` as version 0.2.16 / versionCode 64.

Shared files were resolved one by one with both features kept:

- `android/app/build.gradle`: versionCode 64 and versionName 0.2.16, plus the
  Qwen CMake/NDK block (NDK 28.2.13676358, CMake 3.31.6, arm64-v8a/x86_64
  native filters and `-O3`). The camera feature's dependencies are unchanged.
- `LocalCookbookPlugin.java`: camera permission, `captureImage` and photo result
  handling remain, with the Qwen worker methods and pause/resume/destroy cleanup.
- `src/lib/local-store.ts`: the camera `captureImage` bridge method and result
  shape remain, with the Qwen status, download, analyze and listener methods.
- `tests/browser.mjs`: the native mock lists the camera and Qwen methods, with
  photo mocks, Qwen status and the renamed "Step-by-step: set up phone AI" text.
- `src/components/help-dialog.tsx`: the camera photo text and the Qwen Phone AI
  text and credits both remain.
- `README.md`, `SUPPORT.md` and `docs/`: updated for the combined 0.2.16-preview
  build, camera controls and Qwen fallback.

The isolated Qwen-only candidate APK (version 0.2.16, versionCode 61) was not
published; it does not contain camera capture. Physical S24 Ultra validation
remains pending with the owner's niece. See [the tester checklist](QWEN-S24-TEST.md),
[runtime/build details](QWEN-DEVELOPMENT.md) and [validation](QWEN-VALIDATION.md).
