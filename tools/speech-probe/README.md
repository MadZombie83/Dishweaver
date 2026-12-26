# Dishweaver Speech Test

This is a development diagnostic, not the user setup flow for Nano. Follow
[Phone AI setup](../../docs/PHONE-AI-SETUP.md) in the main app to download missing
model data and enable Automatic analysis. Speech status/tests do not establish
Nano recipe-analysis readiness. Normal user setup does not need USB debugging.

An isolated diagnostic in the canonical source tree. Package
`app.reelcipe.speechprobe`, version `0.0.1-probe` / code 1. Installs beside
Dishweaver, has no cookbook/database access and does not change the production
0.1.7 app. This is not the 0.1.8 feature release.

## What it tests

- Checks Advanced and Basic separately, with literal SDK statuses and error codes.
  Labels identify the requested `preferredMode`; this SDK's public responses do
  not expose the identity of the executed model. Do not claim Gemini Nano ran
  solely because Advanced was selected or returned AVAILABLE.
- Downloads the selected speech model only after an explicit confirmation.
- Runs bundled synthetic speech and two seconds of silence through the selected
  engine's `AudioSource.fromFile()` / ONE_SHOT path. Never requests microphone
  input or reads personal recordings.
- Keeps finalized segments distinct from provisional output. Requires a
  CompletedResponse to label a transcript complete. Shows elapsed processing time.
- Cancels on backgrounding; releases clients/audio sources and deletes temporary
  fixture copies. Rotation preserves existing displayed output, not active work.
- Has no automatic export or transcript logging; results are visible on screen.

It does **not** download social media, import a recipe or prove performance on
music, accents, real speech or all quantities. It has no cloud inference client.
Google's SDK handles model setup and may emit its own operational telemetry.

## Build

Run in PowerShell 7 with the existing signing key and tools. No execution-policy
change, SDK license acceptance or production version bump is performed.

```powershell
# Run from the current project root with JAVA_HOME set to your JDK 21.
.\tools\speech-probe\Build-Probe.ps1 -SdkPath 'C:\path\to\Android\Sdk'
```

The script generates standard WAV fixtures using local Windows SAPI speech and
a local silence generator, then builds via the production project's Gradle
wrapper with `-p tools/speech-probe`. Assets/cache/key stay in the existing work
directory. Output:

```text
releases/reelcipe-speech-probe-debug.apk
```

The fixture sentence is authored for this diagnostic:
"Use one and a half cups of milk, two tablespoons of sugar, and one quarter
teaspoon of salt. Stir, then cook for twenty minutes."

## Galaxy test steps

1. On the Galaxy, enable Developer options if needed: Settings → About phone →
   Software information → tap Build number seven times and complete the phone's
   own confirmation. Then Settings → Developer options → USB debugging.
2. Connect with a data-capable USB cable, unlock the phone, and approve the
   phone's **Allow USB debugging** prompt. Approval must be given on the phone.
   Do not disable Samsung security controls or change unrelated phone settings.
3. Once ADB lists the intended device as `device`, install this separate test APK
   and open **Dishweaver Speech Test**. Never uninstall/clear Dishweaver to run this.
4. **Check both engines** runs automatically on first open. Record each literal
   Advanced and Basic status/error separately. UNAVAILABLE in one mode says
   nothing about readiness of the other.
5. Select a mode. If DOWNLOADABLE, tap **Download selected engine**, review the
   on-screen consent and approve if desired. Recheck until AVAILABLE; do not
   assume recipe AI readiness means speech is ready.
6. With that same mode selected, tap **Test bundled speech**, then **Test bundled
   silence**. Record finalized text, completion/error and seconds. Check fractions,
   units and twenty-minute duration against the expected sentence. Silence should
   produce no words. Repeat for the other available mode.
7. After setup succeeds, enable airplane mode yourself, then repeat speech and
   silence to check offline operation. Restore your preferred connection setting
   afterward. No model or media should need downloading for this repeat.
8. Cancel a running test or background the app; it must say interrupted rather
   than complete. Reopen/recheck and retry. Results are diagnostic only.

Developer commands after checking the serial (replace DEVICE_SERIAL deliberately):

```powershell
$adb = 'C:\Users\dwhil\AppData\Local\Android\Sdk\platform-tools\adb.exe'
& $adb devices -l
& $adb -s DEVICE_SERIAL install -r 'releases/reelcipe-speech-probe-debug.apk'
& $adb -s DEVICE_SERIAL shell am start -n app.reelcipe.speechprobe/.MainActivity
```

Do not automatically approve the phone's USB trust prompt or the model download.
If no device appears, check the cable/USB port and the phone's prompt before
changing drivers. Report the actual error rather than resetting AICore/app data.

## Build verification — November 18, 2026

This section describes the original no-permission APK. The optional permission
comparison below is a separate package and build.

- Gradle assembleDebug succeeded; Kotlin compiles against the actual alpha2 AAR.
- APK size: 5,944,373 bytes.
- SHA-256: `F4E0A84360D79AE446D60DEEDC604957E8CF37F7A7049513BB6D8A9060299883`.
- Signature verified. Certificate SHA-256:
  `5B2032E2D087141C3EFF53D8A84A4D81B45D9814197292566EF1CAC596A86258`.
- Packaged permissions: Internet, network state and package-specific signature
  receiver permission. No microphone, camera or broad storage permission.
- Galaxy engine results: Advanced downloaded with user approval; both preferences
  now AVAILABLE, but both bundled-file tests failed with insufficient permission.
  See [GALAXY-RESULTS.md](GALAXY-RESULTS.md) for literal results and limitations.
- Temporary read-only emulator (Android API 37): installation and cold launch
  succeeded; both requested modes independently returned `UNAVAILABLE (0)`.
  No model was downloaded and no inference ran. This is not Galaxy evidence.
- Basic speech test stopped at the unavailable-status guard. Download displayed
  its confirmation dialog; Cancel returned to the diagnostic without starting
  setup. No phone model download was approved by the agent.

Primary SDK guide: https://developers.google.com/ml-kit/genai/speech-recognition/android

## Optional permission comparison

The Galaxy's file-only SDK calls returned insufficient permission in both modes,
despite AVAILABLE status. Google's sample requests Android audio permission even
when the selected input is a file. A controlled diagnostic variant was therefore
prepared; this does not add permissions to Dishweaver or to the original APK.

```powershell
# Run from the current project root with JAVA_HOME set to your JDK 21.
.\tools\speech-probe\Build-Probe.ps1 -SdkPath 'C:\path\to\Android\Sdk' -PermissionProbe
```

Output: `../reelcipe-speech-permission-probe-debug.apk`, package
`app.reelcipe.speechprobe.permissioncheck`, label **Dishweaver Permission Test**.
It declares RECORD_AUDIO and exposes **Request Android audio permission**.
The owner must decide on Android's own prompt; never grant it through ADB or
click Allow for the owner. It uses the same bundled files, with no fromMic or
AudioRecord implementation. Denial starts no test and changes no cookbook data.

On the actual Galaxy, Advanced failed before a grant in this variant too. The
owner approved **Only this time**, after which Advanced and Basic both completed
the speech fixture with the expected quantities and duration. Both silence tests
reported NO_SPEECH_DETECTED with no words. Both preferences passed the same checks
with no active default network: Basic speech 0.563 s, Advanced speech 3.336 s.
See [GALAXY-RESULTS.md](GALAXY-RESULTS.md) for exact outputs, times, APK identity and
limitations. These tests do not validate automatic social-link imports.

The speech fixture is standard PCM WAV, mono, 22,050 Hz, 16 bit, 10.208 seconds.
Initial elapsed time included fixture copying/opening and inference: 4.576 s
(ratio 0.448) with Advanced requested, 0.563 s (ratio 0.055) with Basic requested.
These are single synthetic-speech observations, not real-video performance or
engine-identity proof. The two-second silence fixture is 16 kHz mono PCM WAV.

The approved production brief currently excludes RECORD_AUDIO. If this SDK needs
that permission in Dishweaver, discuss and explicitly settle that product change
before integrating it. The diagnostic's temporary grant is not production consent.
