# Qwen / camera coordination

Qwen work is isolated in `codex/qwen-fallback`, based on main commit
`8199cea4b14fbdfa595c5e11b7d331b82a0ed20f` (0.2.15-preview).
Local checkout name: `Dishweaver-qwen`, separate from the camera checkout.

Buffy is implementing camera capture for recipe pictures in parallel. This
branch does not change camera capture, image selection/OCR, Android permissions,
the manifest or recipe-photo handling. Keep it separate until both changes can
be merged and tested together. Do not replace Buffy's checkout with this folder.

Shared files modified for AI only:

- `LocalCookbookPlugin.java`: initializes/delegates the Qwen worker and cancels it
  on pause/destroy. No camera methods are changed.
- `src/lib/local-store.ts`: adds Qwen bridge methods and download/status types.
- `help-dialog.tsx`, README and Phone AI help: AI setup and license notices.
- `android/app/build.gradle`: CMake/NDK integration; tentative version 0.2.16,
  versionCode 61. This number is not reserved for a combined public release.
- `package.json` / lockfile: same tentative version and one Qwen browser script.
- `tests/browser.mjs`: adds Qwen status to the native mock and renames the AI
  setup summary. Existing camera-related checks are retained.

Merge with Git rather than copying these shared files wholesale. Reconcile the
next version/code against Buffy's changes, then sync web assets, run unit/native
and browser checks for both features, and build a single combined APK. Do not
publish the Qwen-only test APK as though it contains Buffy's camera changes.

Physical S24 Ultra validation remains pending with the owner's niece. See
[the tester checklist](QWEN-S24-TEST.md) and [runtime/build details](QWEN-DEVELOPMENT.md).
