# Galaxy speech diagnostic — November 18, 2026

These historical speech results do not establish Nano Prompt readiness or recipe
accuracy. Use [Phone AI setup](../../docs/PHONE-AI-SETUP.md) for current model
downloads and enablement. USB debugging was used for development diagnostics,
not as a requirement for normal user setup.

Actual USB-connected user phone, not an emulator. Package tested first:
`app.reelcipe.speechprobe`, `0.0.1-probe` / code 1, SHA-256
`F4E0A84360D79AE446D60DEEDC604957E8CF37F7A7049513BB6D8A9060299883`.
Reelcipe itself was not replaced, uninstalled or cleared.

## Device and service observations

- Samsung SM-S947U (user's Galaxy S26+), Android 17 / API 37.
- `ro.soc.model`: SM8850.
- AICore package dump active version: code 545578,
  `26.10.15.11.release.qc.prod_aicore_20261015.00_RC11`.
- Google speech package dump active version: code 210693705,
  `googletts.google-speech-apk_20261014.00_p0.999754440`.
- Package dumps also list older system copies; those are not separate tests.

## Observed results

| Test | Actual result |
| --- | --- |
| Initial launch while screensaver was active | Check interrupted; app reported cancelled/interrupted, not complete. |
| Advanced preference, fresh foreground status | `DOWNLOADABLE (1)` |
| Basic preference, fresh foreground status | `AVAILABLE (3)` |
| Basic, bundled speech WAV / file input | `GenAiException code=0: Speech recognition engine is closed due to internal error: ERROR_TYPE_INSUFFICIENT_PERMISSION` |
| Advanced model download | User explicitly tapped Download on phone. SDK reported total **60,313,253 bytes**, progress 0 then 24,927,784 bytes, then DownloadCompleted. Do not infer that last reported byte counter was the full transfer size. |
| Advanced, post-download status | `AVAILABLE (3)` |
| Advanced, bundled speech WAV / file input | Same `GenAiException code=0` / `ERROR_TYPE_INSUFFICIENT_PERMISSION`; no finalized transcript. |

Neither file test in that no-permission APK passed. Readiness and download success
alone did not establish working recognition. A subsequent controlled permission
test is recorded below. Real-audio accuracy and automatic shared-link
transcription have not been validated.
Requested modes are labels, not an independently observed executed-model identity.

## Permission investigation

The first diagnostic does not declare or request RECORD_AUDIO. Google speech's
own package dump shows its RECORD_AUDIO permission granted. Internet and network
state are granted to the diagnostic. No permission was granted through ADB and
no microphone, AICore or security setting was changed.

Google's current sample requests RECORD_AUDIO on activity creation, before input
selection, including when the later test uses AudioSource.fromFile. This suggests
an Android audio-permission prerequisite may apply beyond the microphone path on
this SDK/service combination; it is **a hypothesis**, not yet a proven cause.

Primary source:
https://github.com/googlesamples/mlkit/blob/master/android/speech/app/src/main/java/com/google/mlkit/genai/speech/demo/SpeechRecognitionActivity.kt

A separate optional `app.reelcipe.speechprobe.permissioncheck` diagnostic was
built, signature/permission checked, installed and opened. It declares RECORD_AUDIO
and provides an explicit Request Android audio permission button. It still supplies
bundled files to fromFile, with no fromMic or AudioRecord implementation.

- Version: `0.0.1-permissionprobe` / code 1; size 5,922,469 bytes.
- SHA-256: `3386385781D5CCAC8EBE6BF9C94F6BFC40B88394CD2A9C876D1A44AD040C656A`.
- Same debug signer as the original diagnostic; independent package/data.
- Packaged permissions: Internet, network state, RECORD_AUDIO and its own
  signature receiver permission. No storage/camera permission.
- Before grant: both preferences AVAILABLE; Advanced file test reproduced the
  same insufficient-permission error. Merely declaring permission did not fix it.
- The owner then chose **Only this time** in Android's permission UI and confirmed
  that choice in chat. The agent did not select Allow or use an ADB grant command.

| Test after that temporary grant | Actual result |
| --- | --- |
| Advanced preference, speech WAV | COMPLETED, 2 finalized segments, 4.576 seconds. Correct milk, sugar and salt quantities, plus 20-minute instruction. |
| Advanced preference, silence WAV | Empty final segment followed by `ERROR_TYPE_NO_SPEECH_DETECTED`; no invented words. Not labelled a completed transcript. |
| Basic preference, speech WAV | COMPLETED, 2 finalized segments, 0.563 seconds. Correct same quantities/duration, with numeric formatting such as `2 tbsp.` and `1/4 teaspoon`. |
| Basic preference, silence WAV | `ERROR_TYPE_NO_SPEECH_DETECTED`; no invented words. |

Advanced output:

```text
Use one and a half cups of milk, two tablespoons of sugar, and one quarter teaspoon of salt.
 stir then cook for 20 minutes
```

Basic output:

```text
Use one and a half cups of milk, 2 tbsp. Of sugar and 1/4 teaspoon of salt.
 Stir, then cook for 20 minutes.
```

This before/after test supports a caller RECORD_AUDIO requirement for file
recognition on this SDK/service/device combination. It is not proof that all
Android speech implementations require it. Silence returned a normal no-speech
condition through the SDK error path; the future importer should handle that
without inventing a recipe.

## Offline repeat

The owner turned on Airplane mode, disabled Wi-Fi and returned to the diagnostic.
Read-only checks reported `airplane_mode_on=1`, `wifi_on=3`, and **Active default
network: none**. The last condition was checked again after the final test. No
connectivity setting was changed by the agent.

| Offline test, same temporary permission | Actual result |
| --- | --- |
| Basic preference, speech | COMPLETED; 2 finalized segments; 0.563 s; same correct quantities and 20-minute instruction. |
| Basic preference, silence | NO_SPEECH_DETECTED; no invented words. |
| Advanced preference, speech | COMPLETED; 2 finalized segments; 3.336 s; same correct quantities and 20-minute instruction. |
| Advanced preference, silence | Empty final segment, then NO_SPEECH_DETECTED; no invented words. |

The speech WAV is PCM mono, 22,050 Hz, 16 bit, 450,174 data bytes, **10.208 s**.
Elapsed includes private-file copy/open and inference, excluding the preceding
readiness check and following client cleanup. Initial real-time ratios were
0.448 (Advanced requested) and 0.055 (Basic requested); the offline Advanced
repeat was 0.327. These are single synthetic-file measurements, not a production
benchmark. Offline recognition of these fixtures is demonstrated; long clips,
music, accents and actual shared-link input remain untested.

The optional diagnostic's cache also had no leftover `probe-*.wav` files after
the completed/error tests. The production app remained installed as
`app.reelcipe.cookbook`, **0.1.7 / code 8**, as confirmed by a read-only package
query. The owner was told the offline tests had ended and to restore their usual
connections; the agent did not alter them.

The original no-permission diagnostic's private cache had no leftover `probe-*.wav`
files after the failures. No production permission change has been made or
assumed approved.

The production brief's no-RECORD_AUDIO requirement is not satisfied by merely
making this optional diagnostic work. If permission is required, discuss that
product decision before adding it to Reelcipe. Source access for Facebook and
Instagram is a separate unresolved gate.
