# Optional offline dictation — experimental implementation (0.2.18-preview)

This work starts from Dishweaver **0.2.17 / versionCode 65**. The 0.2.18 /
versionCode 66 build is published as GitHub pre-release **0.2.18-preview**
([release notes](../RELEASE-0.2.18-preview.md)). Its dictation feature is
experimental, disabled by default, and **not cleared for a new commercial
release** until the phone gates below pass. The 0.2.17-preview release remains
available and has no dictation controls. Dishweaver remains Android-only. There
is no new desktop, web/PWA, household-server or iOS product.

## Architecture decision and risks

The first integration path is native Android CPU inference through a separate
Capacitor plugin, `OfflineSpeech`. The app already uses JNI for Qwen and has
`RECORD_AUDIO` for Google's file-transcription SDK. The new path uses native
`AudioRecord`, not that SDK, browser SpeechRecognition or a hosted recognizer.
It neither replaces existing imported-post transcription nor changes its
Advanced/Basic models. Nano, Qwen, FCC authentication, recipe stores, backup
formats and the existing application ID stay compatible.

- `src/lib/speech-session.ts` contains provider contracts, request filtering,
  reviewed field insertion and optional conservative measurement formatting.
- `src/lib/offline-speech.ts` is the Android adapter; `voice-speech.tsx` provides
  opt-in settings, capture controls and editable review. It writes only to
  existing field state; saving recipes and notes still uses existing actions.
- `OfflineSpeechPlugin` separates capture from inference and model operations,
  admits one operation at a time, and cancels on pause/destroy or disabling.
- `SpeechModelStore` uses independent app-private `noBackupFilesDir/offline-speech`
  storage. Settings use a separate preferences file. Model removal does not
  touch recipes, notes, FCC pairing or Qwen.
- `android/speech-native` builds pinned whisper.cpp independently of the Qwen
  CMake graph. Only its JNI entry points are exported; internal GGML symbols
  are hidden to prevent version/symbol collisions. CPU baseline only; no new
  GPU, Vosk, Python, FFmpeg or network-serving runtime is shipped.

ABI eligibility is arm64-v8a or x86_64 with the native library available and at
least 3 GiB total RAM. This is a conservative capability filter, **not evidence
that every eligible phone works**. Other architectures keep manual entry and
the rest of the app; speech reports unavailable. The mic is an optional hardware
feature, not an installation requirement. Android chooses the current/default
audio input; this first implementation has no custom microphone-device picker.

The main risks are recognition errors in quantities, latency/thermal pressure,
memory pressure alongside Qwen/Nano, audio interruptions and interrupted model
downloads. The model is loaded lazily for each recognition and released after
it. Cold-start cost is intentional pending phone measurements. The capture
buffer is bounded to two minutes of mono 16 kHz PCM; decoding uses at most four
threads and an abort deadline of 180 seconds. Model loading/hash verification
also take time; cancellation closes capture immediately, while native work may
need to unwind before another session can begin.

## Model choice, provenance and licensing

The experimental default is **Base English**, not a quantized model selected
on assumptions. The smaller Q5_1 candidate is evaluation-only and cannot be
chosen/downloaded through the app. Both exact artifacts were downloaded to the
developer's `work/` cache and their length/SHA-256 checked against official
Hugging Face LFS metadata. See `BENCHMARK.md` for measured CPU outcomes and limits.
Do not change the default based only on the small synthetic quiet-English probe.

| Component | Exact pin | License / distribution |
| --- | --- | --- |
| whisper.cpp | v1.9.6, commit `96ec4d9823e9d0211944172da35f9f29134af990` | MIT; native library in the 0.2.18-preview APK |
| GGML CPU kernels | bundled in that source archive | MIT; statically linked, symbols hidden |
| Whisper Base English | `ggml-base.en.bin`, revision `5359861c739e955e79d9a303bcbc70fb988958b1` | MIT model; explicit separate download, 147,964,211 bytes |
| Base English Q5_1 | `ggml-base.en-q5_1.bin`, same revision | MIT evaluation candidate, 59,721,011 bytes; not enabled/shipped |
| Android C++ runtime | NDK 28.2.13676358 | LLVM permissive runtime notices; same runtime toolchain already used for Qwen |
| Existing bridge/download stack | Capacitor Android 8.5.2 (MIT); OkHttp 4.12.1 / Okio JVM 3.6.0 / Kotlin 2.4.0 (Apache-2.0) | Reused app dependencies; no upgrades |
| App-owned JNI/capture/UI glue | this working tree | existing Dishweaver proprietary terms |

The versioned [model manifest](../../public/speech/model-manifest.json) contains
source URLs, revisions, exact sizes, upstream SHA-256 values, license evidence
and notices. The trust root is the catalog bundled into the signed APK; it is
not downloaded from a mutable service. No external manifest or arbitrary model
URL is accepted. Upstream tag metadata, model metadata and model card are
retained beside this guide. The speech-specific CycloneDX inventory is
`speech-sbom.cdx.json`; it supplements, not replaces, the app's wider dependency
inventory. The new notices are bundled under `public/licenses/`, linked in About
and Voice & speech, and copied beside the installed model after download.

The official source/model license evidence permits commercial use and
redistribution subject to retained MIT notices. This engineering review does
not establish patent, training-data or store-policy clearance. No pricing,
app licensing, release signing, publishing or distribution policy was changed.

## Use in the 0.2.18-preview Android build

1. Open **Voice & speech settings** (microphone icon) and enable optional
   dictation. Read the experimental status and storage explanation.
2. Choose **Download speech model (141 MiB)** explicitly. Allow about 400 MiB
   free installation space; processing needs additional RAM. Downloads contact
   Hugging Face over HTTPS, can be cancelled/resumed, and never enable recording.
3. In recipe text, recipe name, ingredients, instructions, notes or search,
   choose **Dictate …**, then **Start recording**. Android requests microphone
   permission in context if necessary. The dialog identifies local processing
   and visibly announces when the microphone is on.
4. Choose **Stop and review**, edit the recognized words, and explicitly insert
   at the saved cursor/selection or append to the field. Cancel, retry and undo
   are available. Suggested fraction/unit formatting is a separate optional
   action; original recognized words remain visible. Missing or ambiguous
   amounts, temperatures and times are never invented.
5. Save the recipe/note using its normal button when ready. Dictation never
   automatically saves, syncs, starts a timer or executes cooking commands.

Typed text is kept if recognition fails, permission is denied, the session is
cancelled or the field changes while recording. Stale results and duplicate
review events are ignored. Undo only applies while the field still equals the
inserted text. Dictation is not recipe generation.

**Verify / repair model** rechecks the installed artifact and replaces a corrupt
model through a verified download. Resumes validate exact Content-Range and
length; an HTTP 200 restarts rather than appends. Installs use atomic rename
after verification. Downloads have connection/read/overall timeouts and disk,
size and cancellation checks; mismatched bytes cannot be loaded. Every inference
hashes the actual model again. Removal is refused while an operation is active;
cancel and let it finish first. Disable hides dictation controls and preserves
the model for later reuse; removal frees the model independently of recipes.

No pantry editor or manual grocery input exists in this app, so no duplicate
stores or new FCC endpoints were added. Cooking commands, TTS, always-on/wake-word
recognition, household-server transcription, additional models/languages and
other platform deployments are deferred. English is the only configured language.

## Privacy and security boundary

Only Start recording can request/capture microphone input. There is no background
service, wake word or automatic capture. Cancel, navigation that unmounts the
control, page hiding, native activity pause/lock and shutdown stop/cancel the
session. Results identify their request; final words have no privileged action
path. The app does not log audio/transcripts or create raw recording files.
Audio stays in bounded memory and is discarded when processing/cancellation
finishes. The default input may change with Android audio routing; interrupted
or revoked access fails without changing a field.

The recognition core has no network endpoint, API key, subscription, analytics
or cloud fallback. Once the model is installed, the core can run without network.
This does **not** mean the whole app makes no network requests: existing online
imports, SDK diagnostics/model setup and authorized FCC sync retain their own
behavior. Reviewed text later saved to a recipe follows the existing backup and
optional household sync rules. No microphone audio is attached to those writes.

## Reproduce checks

Run from the authoritative root:

```sh
npm test
npm run build
npm run test:speech
npm run test:browser:all
npx cap sync android
cd android
JAVA_HOME="$PWD/../work/jdk" ANDROID_HOME="$PWD/../work/android-sdk" \
  GRADLE_USER_HOME="$PWD/../work/android-build/gradle-cache" \
  ./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest
```

Requires JDK 21, SDK 36, NDK 28.2.13676358 and CMake 3.31.6. No new SDK terms
were accepted by this change. First native build downloads the pinned source
archive and checks its SHA-256. Native caches for the speech module live in
`work/speech-native-*`. Use `FETCHCONTENT_SOURCE_DIR_WHISPER` only with the
verified source cache for an offline developer build. Model weights are excluded
from the APK. The two added speech shared libraries total 3,878,240 bytes before
APK/container overhead, plus the small UI/catalog/notices. The 0.2.18-preview
APK is debug-signed and includes the existing Qwen and Google runtimes; its size
is recorded in the [release notes](../RELEASE-0.2.18-preview.md). See `tools/speech/benchmark.py` for the developer-only probe;
FFmpeg/libflite generates synthetic test input and is **not an app dependency**.

## Release gates still requiring a device

- Actual Galaxy S26 Plus and intended lower-resource Android/Fire behavior:
  cold/warm latency, peak RAM, battery/thermal impact, accents, kitchen noise,
  numerical correctness, silence and foreground responsiveness alongside FCC.
- Real microphone permission denial/revocation, audio focus/interruption,
  navigation, locking/backgrounding and process death; zero capture after stop.
- On-device download cancel/resume, checksum failure, disk-full, repair, removal,
  upgrade/model reuse and disabling, without changing recipes or pairing.
- Network-blocked Android recognition after installation, with capture/traffic
  inspection. Developer-core CPU and mocked browser checks are not this test.
- TalkBack/keyboard/focus and actual small-screen layout, including review,
  cursor replacement, undo, ambiguous measurements and error recovery.
- Final APK/SBOM/notices/signing review and device install-over-existing-data
  acceptance. The 0.2.18-preview speech-enabled APK is an experimental preview;
  the earlier 0.2.17 preview remains available. See
  [release notes](../RELEASE-0.2.18-preview.md) and
  [test-build notes](../TEST-BUILD-0.2.18.md).

Do not claim the handoff's p95 latency or accuracy targets, universal Android
support, or commercial readiness until measured. No real microphone recordings
were taken for this implementation. Broader platform suggestions in the supplied
handoff are deferred to preserve the repository's Android-only scope.
