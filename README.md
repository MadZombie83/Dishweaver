# Dishweaver

Developed by **Chezburber Studios**. Support: **chezburbermerch@gmail.com**.

Dishweaver is an **Android-only** cookbook app for recipes found in short videos and posts. It runs on Android 8.0 or newer. There is no iPhone/iOS, Windows, macOS or web app release. The `src/` folder is the web-based interface bundled inside the Android app, not a separate web product.

Paste a TikTok, Instagram or Facebook link, take a photo of a printed recipe, or choose screenshots, images or a saved video, and Dishweaver reads the recipe, keeps it in a local cookbook and can sync it with Family Command Center.

## Install

**[Download the 0.2.16-preview APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.16-preview/Dishweaver-Android-0.2.16-preview.apk)**, or open the [release page and checksum](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.16-preview). The APK includes **Take photo**, the **Qwen fallback** and the updated help below. See [build notes](docs/RELEASE-0.2.16-preview.md) for verification and limitations. Back up your recipes before updating.

Dishweaver is an update to the existing Android app (package `app.reelcipe.cookbook`). Install it over the old version with `adb install -r`. Do not uninstall the app or clear its data, or your saved recipes will be lost.

Most users do not need source code or build tools.

## Features

- Import recipes from TikTok, Instagram and Facebook links, from a photo taken with the phone camera, or from screenshots, images and saved videos on the phone.
- Take a photo of a printed recipe with **Read recipe image** → **Take photo**. Text recognition runs on the phone, and the photo is kept as the draft cover.
- Read printed recipe text in video frames and slides, and read spoken steps from the video's sound.
- Read saved-video captions frame by frame. Each timed frame keeps its own headings, so an ingredients card does not turn later captions into ingredients, and a title-only card can name the dish.
- Choose a recipe photo from three saved-video frames; frames with less on-screen text come first.
- Save, edit, sort and filter recipes by category in a local cookbook that works offline.
- Optional sync with Family Command Center for households that use it.
- Optional Phone AI with Gemini Nano and a downloadable local Qwen fallback; no account or cloud AI service is needed.

## Phone AI and permissions

Phone AI is optional and off until you turn it on. Gemini Nano or the optional Qwen fallback analyzes recipe text locally, including source-supported missing details and run-together ingredient lists. There is no hosted AI fallback. **Installing the APK does not install Nano's model data: download it before use unless Phone AI already says Installed and ready.**

1. Tap the chip icon (**Phone AI settings**) in the top bar.
2. Readiness is checked when the dialog opens; **Check again** refreshes it. If **Model download needed** is shown, tap **Download model** in the Gemini Nano section and keep Dishweaver open. Wi-Fi is recommended; model size varies.
3. Wait for **Installed and ready**; 100% downloaded can still mean the model is preparing. If already ready, skip the download.
4. **Run device test** is recommended, then turn on **Automatic analysis**. Downloading and testing do **not** enable that switch; it is a separate opt-in.

If Nano is unavailable, open **Qwen fallback**, tap **Download Qwen (1.12 GB)**, wait for **Qwen installed and ready**, then **Test Qwen** and enable **Automatic analysis**. Allow at least 1.4 GB free storage. Nano is preferred when ready; otherwise installed Qwen is used. Qwen requires a supported 64-bit phone with at least 6 GiB RAM in this preview. **S24 Ultra testing is pending**; see [the tester checklist](docs/QWEN-S24-TEST.md). Qwen is not bundled in the APK or recipe backups.

Caption parsing, bundled OCR and the saved cookbook work without either recipe-AI engine. The app's Android 8 minimum does not guarantee Nano support. No Developer options, USB debugging, Gemini assistant app or API key is required for this setup. Follow [the complete Phone AI guide](docs/PHONE-AI-SETUP.md) for troubleshooting and separate Advanced/Basic speech downloads. Nano being ready does not mean speech is ready; downloading Nano cannot unlock blocked media.

The expanded guided help and Basic speech download control are included in 0.2.15-preview. In 0.2.14-preview, the Advanced speech button was labelled **Download speech model**, and the Basic download button was absent.

Dishweaver declares these Android permissions:

- **Internet**: imports, model downloads you start, and optional Family Command Center sync.
- **Audio access** (`RECORD_AUDIO`): requested only when speech transcription uses Google's speech engine on a post's own audio. The app never records from the microphone.
- **Camera**: optional; used for the Family Command Center QR scanner and for **Take photo** in **Read recipe image** when importing a recipe from a photo. Both stay on the phone. You can deny it, choose an image from files, and type the pairing code instead.
- **Vibrate**: used for cook timers; no runtime prompt.

No account, contacts, location or storage permission is needed.

## Data and network use

Recipe AI, text recognition and speech processing run on the phone. Saved recipes
open offline, but retrieving new posts/media and missing model data needs internet.
Paired Family Command Center sync sends recipe changes to your household server;
explicit sharing exports what you choose. Online imports contact source platforms,
and Google's SDKs may send diagnostic and usage metadata. Local inference does
not mean zero network traffic or zero SDK analytics. See
[Google's ML Kit data disclosure](https://developers.google.com/ml-kit/android-data-disclosure).

## License

Dishweaver-owned code is **source-available proprietary software**, not open source. The app is free to use for households, churches, schools and organizational cookbooks. You may inspect source and build the app for your own permitted use. Redistribution, resale and rebranding require separate permission. See [LICENSE.txt](LICENSE.txt). Third-party components remain under their own licenses.

The Qwen fallback and recipe photo capture are included in **0.2.16-preview**. Build and architecture details are in [Qwen development](docs/QWEN-DEVELOPMENT.md); [Qwen validation](docs/QWEN-VALIDATION.md) records the tests and limits.

## Current preview

Current published preview: **0.2.16-preview**. The [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.16-preview) provides the APK and SHA256SUMS.txt. See [build notes](docs/RELEASE-0.2.16-preview.md) for validation scope. The 0.2.15 and 0.2.14 releases remain historical. This is not a Google Play release.

Changes since 0.2.15-preview:

- **Take photo** in **Read recipe image** opens the phone camera and reads printed recipe text on the phone. The photo stays as the draft cover. Camera access is optional: if you deny it, choose an image from files instead.
- Saved-video text reading now also checks a high-contrast frame view for white on-screen text. It restores title words and amounts cut off by low contrast, and it does not mix two different dishes.
- Cook time adds a flipped cooking stretch to the same cook. For example, 2 minutes plus "flip and cook for 1 minute more" gives **Cook: 3 minutes**. A camera-read "l minute" counts as 1 minute.
- Optional **Qwen fallback** for Phone AI: when Nano is not ready, you can explicitly download the 1.12 GB Qwen2.5 model over Wi-Fi. Nano remains preferred when ready. Progress, cancel, resume, checksum verification, removal, **Test Qwen** and shared source checks are included. Qwen is not bundled in the APK or recipe backups. **S24 Ultra testing is pending**; see [the tester checklist](docs/QWEN-S24-TEST.md).
- Phone AI help, credits and bundled license notices cover Qwen and its runtime.

The APK is signed with the existing debug key so it can update an installed copy. The database format, preferences and Family Command Center sync are unchanged. The combined build was installed on the owner's phone, and the saved recipes stayed unchanged. See the [build notes](docs/RELEASE-0.2.16-preview.md) for what was checked and what remains pending. Back up before updating.

## Questions and bug reports

Use [Issues](https://github.com/MadZombie83/Dishweaver/issues/new/choose) for reproducible bugs and [Discussions](https://github.com/MadZombie83/Dishweaver/discussions) for questions and feedback. Start with [Support](SUPPORT.md). Never post recipes you did not write, private links, passwords, pairing codes, database backups or signing keys. Report suspected security problems privately using [Security](SECURITY.md).

## Developers and testers

The current source version is **0.2.16** (versionCode 64), published under tag **v0.2.16-preview** from the combined camera and Qwen branch. The APK bundles recipe photo capture, saved-video text reading and the Nano/Qwen Phone AI controls described here. The build notes record provenance, checks and the APK checksum.

Requirements: Node.js, npm, JDK 21 and the Android SDK (Platform 36, Build-Tools 35.0.0, NDK 28.2.13676358 and CMake 3.31.6). Set `JAVA_HOME`, `ANDROID_HOME` and `ANDROID_USER_HOME` to your local tools. See [Android SDK setup](docs/SDK-SETUP.md).

```
npm ci
npm test
npm run build
npx cap sync android
./android/gradlew -p android :app:assembleDebug
```

Browser checks need local Chrome: `npm run test:browser:all`. They test the app's web interface; they do not build a web release. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Testing on a phone uses `adb install -r` over the existing app. Keep signing keys, recipe databases and backups out of Git; the `.gitignore` already excludes them.

Historical build and validation records are kept locally and are not part of the public repository.
