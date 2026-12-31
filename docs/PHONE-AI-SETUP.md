# Phone AI: Nano and the Qwen fallback

These instructions describe Dishweaver's Android setup controls. Installing the
APK installs the app and SDK, **not Gemini Nano's model data**. That data must be
downloaded before Nano recipe analysis can run. If Phone AI already says
**Installed and ready**, the required data is present; skip the download.

## Set up Nano on the phone

1. Connect to the internet, preferably Wi-Fi, with enough free storage for model
   data. Download size and time vary. Keep Dishweaver open during setup.
2. Tap the chip icon (**Phone AI settings**) in the top bar. It checks readiness
   when opened; **Check again** refreshes the result.
3. If **Model download needed** / **Not downloaded** is shown, tap **Download model**
   under **Gemini Nano download**. Dishweaver starts its download request only
   after this explicit action. Already-ready phones need no extra download.
4. Wait for **Installed and ready**. **Waiting for Android...**, **Downloading...**
   and **Download complete; preparing model...** are not ready states. A download
   at 100% may still need preparation. Counters appear only when Android supplies
   them. Use **Check again** if needed.
5. **Run device test** is recommended. It analyzes sample recipe text locally and
   saves nothing. A pass checks that sample, not every recipe or video.
6. Turn on **Automatic analysis** to use the ready local engine for missing or
   grouped recipe text during imports. Nano is preferred; installed Qwen is used
   when Nano is not ready. It is **off by default**. Downloading and testing do not enable
   it. This local preference can be turned off again in Phone AI.

The in-app **Help & about → Help → Phone AI** section and the expandable
**Step-by-step: set up phone AI** guide in Phone AI use the same
setup steps in 0.2.16-preview. The 0.2.15-preview APK has the Nano-only guide. The older 0.2.14-preview APK
predates the expanded help; update to see it in the app.

No Developer options, USB debugging, Gemini assistant app installation, Galaxy AI
switch or API key is required by Dishweaver's setup flow. **Automatic analysis**
is Dishweaver's opt-in, not a phone-wide Gemini switch. The Android 8 minimum
for running the app does **not** guarantee Nano support; actual readiness depends
on the phone and its Android/AICore configuration. The development browser preview
cannot run Android Nano.

## Qwen fallback when Nano is not ready

Qwen is an optional separate recipe-text model in 0.2.16-preview. In **Qwen fallback**,
tap **Download Qwen (1.12 GB)** on Wi-Fi with at least 1.4 GB free storage.
Keep Dishweaver open through download and verification until **Qwen installed
and ready**. Use **Resume Qwen download** after interruption. This model must
be downloaded even if another app already has Qwen or Gemini installed.

Tap **Test Qwen** before enabling **Automatic analysis**. Testing saves nothing
and does not enable the switch. Nano is preferred when available; otherwise
an installed Qwen model is selected. Its actual use is recorded as
`on-device Qwen2.5` in the extraction method. **Remove Qwen model** frees its
weights while keeping saved recipes. It can be downloaded again.

The preview supports Qwen on arm64-v8a and x86_64 devices with at least 6 GiB
RAM. This is eligibility, not a tested-device guarantee. **S24 Ultra testing
is pending**; the combined 0.2.16-preview build was checked on the owner's
Samsung SM-S947U. Follow [the phone acceptance checklist](QWEN-S24-TEST.md).
Qwen needs no account, cloud AI, API key, developer options or microphone
permission. It analyzes available text; it does not unlock private/blocked
videos. The one-time model download needs internet, but inference does not.

## Speech recognition has its own setup

Nano **Ready** does not prove speech **available**. In **Speech recognition**, use
**Check speech** to check Advanced and Basic independently. If needed, tap
**Download advanced speech model** or **Download basic speech model** when offered,
then check for that mode's `available` status. Both buttons are included in
0.2.15-preview. The older 0.2.14-preview had only **Download speech model** for
Advanced. Advanced is preferred when ready; Basic is the fallback. One ready
mode is sufficient; downloading both is not required.

These are separate SDK readiness controls, not a guarantee that the engines never
share Android-managed model data. The Automatic analysis switch controls Nano/Qwen
recipe-text analysis, not speech downloads or file transcription. The import
pipeline can use a ready speech engine even with Automatic analysis off.

Android may ask for audio/recording permission for file transcription. On the
tested Galaxy, the speech SDK required `RECORD_AUDIO` for file input. Dishweaver
reads the selected post/video's own audio; this import path does not capture the microphone. Separate optional dictation (experimental, 0.2.18-preview) is described in [Voice & speech](speech/README.md).
Denying permission leaves accessible captions and printed text usable; missing
speech details remain incomplete.

## What works without Nano, and what needs internet

Caption parsing, bundled image/video OCR, recipe editing and the saved cookbook
do not require Nano. In this integration Nano analyzes **text**, not raw video;
OCR and speech supply printed/spoken text through their own paths. No downloaded
model unlocks HTTP 403 responses, private posts or unavailable media. Missing
source facts remain incomplete. Review the draft against the creator's original.

Recipe AI, OCR and speech processing run locally, without a hosted AI fallback or
paid AI subscription. Getting new online posts/media and missing model data needs
internet. Once required models and content are available, local processing can
work offline; live-link imports are not an offline feature. Paired Family Command
Center sync, explicit sharing, source-platform requests and SDK diagnostic traffic
are separate from local inference. See [data and network use](../README.md#data-and-network-use).

## Troubleshooting

- **Not available on this device**: install offered Android, Google Play system
  and Android AICore updates, stay online and **Check again**. Recently set-up
  phones may need time to receive configuration. Updates do not guarantee support.
- **Download failed** / **Download request interrupted**: address the shown error,
  check internet and storage, then use **Retry download** when offered. Keep the
  app open. **Cancel** stops Dishweaver's pending Nano request; Android/AICore may
  continue managing the download. It does not remove downloaded model data.
- **Ready but test fails**: readiness means availability, not guaranteed extraction
  accuracy. Address the displayed error and retry with the app open. Basic imports
  and saved recipes remain usable.
- Do not uninstall Dishweaver or clear app data to troubleshoot Nano: this can
  erase the cookbook. Export a backup before reinstalling or changing phones.

## References and validation

Setup was checked against `on-device-ai-settings.tsx`, `phone-ai-setup-steps.tsx`,
`on-device-ai.ts`, `OnDeviceRecipeAi.java`, `QwenRecipeAi.java` and `SpeechBridge.kt` in the combined 0.2.16-preview source.
Browser checks simulate native statuses/downloads; they do not establish real
phone inference or model-download success. The combined 0.2.16-preview build,
real Qwen emulator inference and the owner's phone checks are recorded in
[Qwen validation](QWEN-VALIDATION.md) and [the 0.2.16 build notes](RELEASE-0.2.16-preview.md).
The [0.2.15 notes](RELEASE-0.2.15-preview.md) describe the earlier Nano-only build.
Google Prompt and Speech SDK versions are unchanged; Qwen adds its own native runtime.

Google documents [AICore and device support](https://developers.google.com/ml-kit/genai),
the [Nano status/download lifecycle](https://developers.google.com/ml-kit/genai/prompt/android/get-started),
and [speech modes/setup](https://developers.google.com/ml-kit/genai/speech-recognition/android).
Those live pages can describe newer SDK versions than this project's pinned
Prompt beta4 / Speech alpha2. Use the app's actual status instead of assuming
support from a device name or a successful build.
