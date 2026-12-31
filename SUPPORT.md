# Dishweaver support

Dishweaver is an **Android-only** app for Android 8.0 or newer. There is no iPhone/iOS, Windows, macOS or web app release. Dishweaver is free to use and is currently a public preview. Support is provided by Chezburber Studios as available; there is no guaranteed response time.

## Get started

1. Download the [0.2.18-preview APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.18-preview/dishweaver-0.2.18-debug.apk), or open [the release page and checksum](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.18-preview). See [release notes](docs/RELEASE-0.2.18-preview.md) for verification and limitations. This preview adds experimental, optional offline dictation to the safety pass (Keystore-backed pairing, backup reminder and second-copy note), **Take photo**, the **Qwen fallback** and the expanded help described below. Phone speech testing is still pending. Most people do not need to build source code.
2. Back up your recipes before updating. The app stores them in a local database on the phone. Tap **Back up cookbook** and keep the file safe: Android backup is off, so uninstalling erases the cookbook. Dishweaver shows the last backup time and reminds you when a backup is due.
3. Install it over the existing app with `adb install -r`. Do not uninstall the app or clear its data. **Back up first if you move from a debug-signed preview to a release-signed APK:** Android cannot update across signing keys. See [release signing](docs/RELEASE-SIGNING.md) for the backup, uninstall, install, restore and re-pair steps.
4. Paste a TikTok, Instagram or Facebook link, take a photo of a printed recipe with **Read recipe image** → **Take photo**, or choose screenshots, images or a saved video of the recipe.
5. For a saved video, use **Read video text**. After the scan, choose a recipe photo from three frames; frames with less on-screen text come first.

## Phone AI (optional)

Phone AI uses on-device Gemini Nano or the optional Qwen fallback to analyze source-supported recipe text and split run-together ingredient lists. It is off until you turn it on. **The APK does not include Nano's model data. Download it before use unless Phone AI already says Installed and ready.**

1. Tap the chip icon (**Phone AI settings**) in the top bar.
2. The dialog checks readiness when opened; **Check again** refreshes it. If **Model download needed** is shown, tap **Download model** under **Gemini Nano download** and keep Dishweaver open. Wi-Fi is recommended; allow enough storage.
3. Wait for **Installed and ready**. A 100% download can still be preparing. If already ready, skip the download.
4. **Run device test** is recommended. Then turn on **Automatic analysis** separately; downloading or testing does not turn it on.

In 0.2.16-preview, phones without ready Nano can explicitly download **Qwen (1.12 GB)** in **Qwen fallback**, wait through verification, then **Test Qwen** before enabling Automatic analysis. The 0.2.15-preview APK has no Qwen fallback. S24 Ultra validation is pending; see [the test checklist](docs/QWEN-S24-TEST.md).

See the [complete Phone AI guide](docs/PHONE-AI-SETUP.md), including separate Advanced/Basic speech setup. The expanded help and Basic download control are included in 0.2.15-preview. Caption parsing, bundled OCR and saved recipes work without Nano. Nano support depends on the phone's Android/AICore configuration, not just the app's Android 8 minimum. No Developer options, USB debugging, Gemini assistant app or API key is required.

Speech readiness is checked separately in **Speech recognition → Check speech**. Transcribing a post's own audio may ask Android for audio access; the tested Galaxy required it even for file input. This imported-post transcription path does not record the microphone. If speech is unavailable or its SDK or model fails, captions, photos and printed text still import. The unstable Google ML Kit SDKs for Nano (beta) and speech (alpha) are pinned to tested versions; see [SDK guardrails](docs/SDK-GUARDRAILS.md). Downloading Nano cannot unlock blocked video/audio. New online imports and missing models require internet even though AI processing is local; see [data and network use](README.md#data-and-network-use).

## Optional dictation (experimental, 0.2.18-preview)

The 0.2.18-preview APK adds **Voice & speech**, off by default, with an explicit
141 MiB English model download and editable review before insertion. It records
only after **Start recording**, keeps audio in memory, and processes on the
phone. See [the speech guide](docs/speech/README.md). Phone validation is
pending. This does not replace Phone AI's Advanced/Basic imported-audio
transcription.

## Backups and Family Command Center

- Tap **Back up cookbook** (download icon) to save every recipe in one JSON file. The line under **Your cookbook** shows the last backup time. Dishweaver reminds you when a backup is due, with **Not now** to wait a week.
- **Restore cookbook** (upload icon) adds recipes back from a backup and keeps the ones you already have.
- With Family Command Center paired, synced recipes are saved on your household server as a second copy. Ratings and cook history stay on the phone, so also keep a backup file.
- The Family Command Center pairing token is kept in Android Keystore-backed storage, not in WebView storage. A saved pairing moves there on the first launch after updating; if that migration cannot finish, Dishweaver keeps your recipes and asks you to pair again.

## Android permissions

- **Internet**: used for imports, requested model downloads and optional Family Command Center sync.
- **Audio access**: used for post-audio transcription (Google's SDK requires it even for files). The 0.2.18-preview APK also requests it for optional dictation only after **Start recording**. Denial leaves typing, captions and printed text usable.
- **Camera**: optional; used for the Family Command Center QR scanner and for **Take photo** in **Read recipe image** when importing a recipe from a photo. Both stay on the phone. You can deny it, choose an image from files, and type the pairing code instead.
- **Vibrate**: used for cook timers; Android does not show a prompt for it.

No account, contacts, location or storage permission is needed.

## Importing TikTok recipes

TikTok sometimes refuses to give the app the video file. When that happens and the caption has no recipe, Dishweaver tells you to take screenshots of the frames that show the recipe. Then choose the screenshots with **Choose recipe image**. A screen recording does not work as well as screenshots; the app reads printed text from pictures.

## Ask a question

Use [GitHub Discussions](https://github.com/MadZombie83/Dishweaver/discussions) for setup, troubleshooting and feedback. Mention your Dishweaver version, phone model, Android version and what you are trying to do. A GitHub account is needed to post.

If you cannot use GitHub, email **chezburbermerch@gmail.com**. Do not email passwords, keys, full backups or recipe databases.

## Report a bug

1. Check [existing issues](https://github.com/MadZombie83/Dishweaver/issues) for the same problem.
2. Choose [Bug report](https://github.com/MadZombie83/Dishweaver/issues/new/choose).
3. Describe the steps, expected result and actual result. Include the version and device/Android version.
4. Share only a short, redacted error message or screenshot. Check screenshots for private information before posting.

Never post passwords, API keys, pairing codes, private links, family data, databases, complete backups or signing files. Public posts can be copied even after deletion. Keep your original logs privately; we can ask for a safe excerpt if needed.

Suspected security vulnerabilities should be [reported privately](SECURITY.md), not as public issues.
