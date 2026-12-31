# SDK guardrails: ML Kit Prompt (beta) and Speech (alpha)

Dishweaver uses two Google ML Kit GenAI SDKs that Google still marks as preview
software. Their APIs and behavior can change between releases. The rules below
keep builds repeatable and keep recipe imports working when a model or SDK fails.

## Pinned versions

| Library | Version | Used for |
| --- | --- | --- |
| `com.google.mlkit:genai-prompt` | `1.0.0-beta4` | Gemini Nano recipe analysis and recipe-section suggestions |
| `com.google.mlkit:genai-speech-recognition` | `1.0.0-alpha2` | On-phone transcription of a post's own audio file |
| `com.google.mlkit:text-recognition` | `16.0.1` | Bundled photo and video on-screen text recognition |
| `org.jetbrains.kotlin:kotlin-gradle-plugin` | `2.4.0` | Minimal Kotlin bridge for the alpha speech Flow API |
| `org.jetbrains.kotlinx:kotlinx-coroutines-android` | `1.11.0` | Coroutine runtime for the speech bridge |

The exact versions are declared in `android/app/build.gradle` and
`android/build.gradle`. Do not use dynamic versions (`+` or version ranges) for
these libraries. `tests/sdk-guardrails.test.mjs` fails if the pinned versions
drift or if a failure guard is removed.

### Upgrading an unstable SDK

1. Change one pinned version at a time in a separate branch.
2. Run `npm test`, the browser suites, `:app:testDebugUnitTest` and
   `:app:assembleDebug`.
3. Install on a real phone and repeat the review-manifest item in
   [the release checklist](RELEASE-CHECKLIST.md): run the Nano device test,
   check speech status/download/transcription, and confirm an import still
   works when speech is unavailable.
4. Update this table and the `RECORD_AUDIO` manifest comment if the SDK's
   permission or behavior changes.

## Graceful degradation

- **Prompt SDK (beta4, Nano).** `OnDeviceRecipeAi` runs on a worker thread.
  It maps input, timeout, cancellation and `GenAiException` failures to clear
  messages and keeps the original recipe text. A broken or missing SDK class
  (`LinkageError`) rejects with `AI_SDK_UNAVAILABLE` and a friendly message
  instead of crashing the worker. The Qwen fallback and bundled text parsing
  do not use this SDK, and Automatic analysis stays off until the cook enables
  it.
- **Speech SDK (alpha2).** `SpeechBridge` checks status, downloads and
  transcription on a worker thread. Timeouts, cancellation, model failures and
  `LinkageError` return an `unavailable` or `error` outcome with a friendly
  message (`SPEECH_SDK_UNAVAILABLE` or `SPEECH_ERROR`). The plugin catches the
  same failures around status, download and transcription so a missing SDK
  cannot hang or crash an import. If speech fails, printed video text, photo
  OCR, captions and saved recipes still work; a failed speech step in
  `transcribeMedia` keeps any video text already read.
- **Text recognition (stable).** Photo, screenshot and saved-video text reading
  run on the bundled ML Kit recognizer and do not need a downloaded model.

## `RECORD_AUDIO` explanation for Play review

The pinned ML Kit speech SDK requires `android.permission.RECORD_AUDIO` even
for **local file** transcription. That import path does not call `fromMic()`.
The separate optional dictation module in 0.2.18-preview uses `AudioRecord` after
explicit Start recording, with foreground cancellation and in-memory audio;
see [the speech guide](speech/README.md). The 0.2.17 APK predates it.

- Android asks for audio access in context before transcribing a post's own
  audio file. Denying it leaves captions, photo OCR, video text and the rest of
  the app usable.
- Audio is downloaded only when it is creator-offered, transcribed on the
  phone, and the temporary file is deleted afterwards. Transcripts stay on the
  device.
- The current explanation is kept in the permission comment in
  `android/app/src/main/AndroidManifest.xml`, next to the `RECORD_AUDIO`
  declaration. Keep it in step with the pinned SDK and the code before any Play
  review or release.
- `tests/sdk-guardrails.test.mjs` checks that the manifest comment still names
  the pinned alpha version, the file-transcription path, explicit recording and
  the fallback behavior.

See [Phone AI setup](PHONE-AI-SETUP.md) for the cook-facing controls and
[SDK setup](SDK-SETUP.md) for build tools.
