# Local Qwen runtime

The optional fallback is Qwen2.5-1.5B-Instruct, Q4_K_M GGUF, from the official
Qwen repository. Weights are not in Git or the APK. It is included in the
combined 0.2.16-preview build together with recipe photo capture.

- Model revision: `91cad51170dc346986eccefdc2dd33a9da36ead9`.
- File: `qwen2.5-1.5b-instruct-q4_k_m.gguf`.
- Length: 1,117,320,736 bytes (1.12 decimal GB; this is storage, not a RAM estimate).
- SHA-256: `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`.
- Runtime: official llama.cpp v1.2.0 source commit
  `7b923e60af99239b876f33c192b736623ab573cf`, archive SHA-256
  `9e050f809e9e798aaf76231f9b991739046a5e5aff29a66a7c14d321bc398aaa`.
- Full model/runtime notices ship in `public/licenses/` and APK assets.

## Build

The combined build is version 0.2.16 (versionCode 64) and includes recipe photo
capture and saved-video text reading. In addition to the existing JDK 21,
Node/npm, Platform 36 and Build Tools, the build needs Android NDK
**28.2.13676358** and CMake **3.31.6**. Install these in Android Studio's SDK
Manager, reviewing any new SDK terms yourself.
The existing `build-apk.ps1` builds the APK and instrumentation APK. It reuses
the original signing key and must not generate a replacement.

CMake downloads and verifies the pinned llama.cpp archive at build time.
CPU inference is compiled for arm64-v8a and x86_64; there is no GPU/NPU or
cloud dependency. These are external-native-build ABI filters, not global APK
ABI filters: the rest of the app retains its existing architecture support,
and Qwen reports unavailable where its library cannot load. The preview also
requires at least 6 GiB of device RAM as a conservative eligibility check;
actual inference can still fail for memory pressure. NDK 28 and the linker
alignment support Android's 16 KB page devices.

## Runtime behavior

`QwenModelStore` stores the model in app-private `noBackupFilesDir`. Only an
explicit settings action downloads it from the pinned HTTPS URL. Interrupted
downloads retain a `.part` file. Resuming validates Content-Range and total
length; a full HTTP 200 response replaces rather than appends. Only a complete
SHA-256-verified file is renamed into place and marked ready. A file length or
modification-time change invalidates its verification marker. An explicit download action can reverify an intact existing file instead of downloading it again. The download is
bounded to 30 minutes; individual reads time out after 45 seconds.

`QwenRecipeAi` uses a dedicated worker, one operation at a time. JNI bounds the
context to 8,192 tokens, generation to 1,800 tokens and inference to 180 seconds.
Long input is rejected instead of silently discarding late ingredients. Each
call releases its model/context; cancelling or backgrounding interrupts decode
and model loading. No recipe text is sent to a server by the Qwen path.

Both engines use `RecipeAiPrompts` and the same strict JS source-excerpt,
collection-size, ingredient-conservation and section-boundary validation.
Malformed, unfinished or invented results leave the original draft intact.
Readiness chooses Nano first, then installed Qwen. It never starts a download.
A busy/interrupted Nano readiness call does not start a second engine. A Nano
generation error preserves the draft; it does not automatically run both models.
Explicit tests select their engine so a Nano test cannot accidentally pass using
Qwen, or vice versa. Extraction provenance names the engine actually used.

## Checks

Run `npm test`, `node tests/run-browser.mjs browser camera qwen reliability`,
and `:app:testDebugUnitTest :app:assembleDebug`. `:app:assembleDebugAndroidTest`
compiles the on-phone tests without installing them. Browser tests use native
doubles and do not prove model inference.
`QwenInferenceTest` is an opt-in real Android test: provide the pinned model as
`qwen-test.gguf` in the isolated target app's external files directory, then run
only `app.reelcipe.cookbook.QwenInferenceTest`. It verifies the checksum, generates
a source-only egg-toast recipe and checks cancellation. Without weights it skips;
a skipped test is not evidence of working inference. Never run destructive
setup, uninstall or clear-data commands against a tester's normal cookbook.

The combined 0.2.16-preview build was checked on the owner's Samsung SM-S947U
(Android 17): the explicit Wi-Fi download verified the model, `Test Qwen` passed,
download cancel kept the partial file, resume finished verification, and removal
freed the files. Nano was ready on that phone, so automatic selection preferred
Nano; the Qwen-when-Nano-is-not-ready path was checked with the browser tests and
the earlier isolated emulator runs described in [Qwen validation](QWEN-VALIDATION.md).
Use [the S24 Ultra checklist](QWEN-S24-TEST.md) for physical-device acceptance.
No physical S24 Ultra validation has been performed for this change.

Sources: [official Qwen weights](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF),
[llama.cpp Android documentation](https://github.com/ggml-org/llama.cpp/blob/7b923e60af99239b876f33c192b736623ab573cf/docs/android.md).
