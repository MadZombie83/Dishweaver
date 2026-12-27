# Dishweaver

Developed by **Chezburber Studios**. Support: **chezburbermerch@gmail.com**.

Dishweaver is an **Android-only** cookbook app for recipes found in short videos and posts. It runs on Android 8.0 or newer. There is no iPhone/iOS, Windows, macOS or web app release. The `src/` folder is the web-based interface bundled inside the Android app, not a separate web product.

Paste a TikTok, Instagram or Facebook link, take a photo of a printed recipe, or choose screenshots, images or a saved video, and Dishweaver reads the recipe, keeps it in a local cookbook and can sync it with Family Command Center.

## Install

**[Download the 0.2.17-preview APK](https://github.com/MadZombie83/Dishweaver/releases/download/v0.2.17-preview/dishweaver-0.2.17-debug.apk)**, or open the [release page and checksum](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.17-preview). The APK includes the safety pass below, plus **Take photo**, the **Qwen fallback** and the updated help. See [build notes](docs/RELEASE-0.2.17-preview.md) for verification and limitations. Back up your recipes before updating.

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
- Back up the whole cookbook to a file you keep. Dishweaver shows the last backup time and reminds you when a backup is due. Family Command Center sync is a second copy for synced recipes.
- Keep the Family Command Center pairing token in Android Keystore-backed storage, not in WebView storage.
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

The Google ML Kit SDKs used for Nano (beta) and speech (alpha) are pinned to tested versions. If a model or SDK fails, the import keeps its text and captions, photos and printed text still work. See [SDK guardrails](docs/SDK-GUARDRAILS.md).

Dishweaver declares these Android permissions:

- **Internet**: imports, model downloads you start, and optional Family Command Center sync.
- **Audio access** (`RECORD_AUDIO`): requested only when speech transcription uses Google's speech engine on a post's own audio. The app never records from the microphone. If you deny it, or speech is unavailable, captions and readable text still import.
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

Android backup is off, so uninstalling Dishweaver erases the cookbook unless
you exported a backup file. Dishweaver shows the last backup time and reminds
you when a backup is due. Family Command Center sync keeps a second copy of
synced recipes on your household server; ratings and cook history stay on the
phone. The sync pairing token is kept in Android Keystore-backed storage, not
in WebView localStorage.

## License

Dishweaver-owned code is **source-available proprietary software**, not open source. The app is free to use for households, churches, schools and organizational cookbooks. You may inspect source and build the app for your own permitted use. Redistribution, resale and rebranding require separate permission. See [LICENSE.txt](LICENSE.txt). Third-party components remain under their own licenses.

The Qwen fallback and recipe photo capture are included in **0.2.16-preview** and later previews. Build and architecture details are in [Qwen development](docs/QWEN-DEVELOPMENT.md); [Qwen validation](docs/QWEN-VALIDATION.md) records the tests and limits.

## Current preview

Current published preview: **0.2.17-preview**. The [release page](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.17-preview) provides `dishweaver-0.2.17-debug.apk` and `SHA256SUMS.txt`. See [build notes](docs/RELEASE-0.2.17-preview.md) for validation scope and [safety pass notes](docs/SAFETY-PASS-0.2.17.md) for the security work. The 0.2.16, 0.2.15 and 0.2.14 releases remain historical. This is not a Google Play release.

Changes since 0.2.16-preview:

- **Keystore-backed Family Command Center pairing:** the sync token is stored encrypted with an Android Keystore key instead of in WebView localStorage. Existing paired installs migrate without pairing again; repoint-without-re-pair keeps the same token. If migration fails, recipes stay and the app asks you to pair again.
- **Backup reminder and second copy:** the cookbook shows the last-backup time and reminds you when a backup is due, with **Not now** to wait a week. Paired households see that Family Command Center sync is their second copy in the status line, reminder and FCC dialog.
- **Native backup export fix:** backup files are staged outside the pending plugin call, so exporting a real cookbook no longer crashes Android's file picker with `TransactionTooLargeException`.
- **Release signing config:** release keys stay outside the repository and unconfigured release builds fail clearly. Preview APKs stay debug-signed so they update installed previews.
- **ML Kit guardrails:** Speech (alpha2) and Prompt (beta4) SDKs stay pinned and fail gracefully without losing captions, photos or printed text. The `RECORD_AUDIO` manifest explanation is current.
- The 0.2.16-preview features remain included: **Take photo**, saved-video text reading, flipped cook-time addition and the optional **Qwen fallback**.

The APK is signed with the existing debug key so it can update an installed preview. The database format, preferences, backup format and Family Command Center sync are unchanged. The 0.2.17 update kept all 17 recipes and the paired sync connection on the owner's phone; the real-phone release gate imported and synced a test recipe to Family Command Center and then removed it. See the [build notes](docs/RELEASE-0.2.17-preview.md) for checks and remaining phone limits. Back up before updating.

## Questions and bug reports

Use [Issues](https://github.com/MadZombie83/Dishweaver/issues/new/choose) for reproducible bugs and [Discussions](https://github.com/MadZombie83/Dishweaver/discussions) for questions and feedback. Start with [Support](SUPPORT.md). Never post recipes you did not write, private links, passwords, pairing codes, database backups or signing keys. Report suspected security problems privately using [Security](SECURITY.md).

## Developers and testers

The current source version is **0.2.17** (versionCode 65), published under tag **v0.2.17-preview** on branch `safety/keystore-backup-signing`; `main` and earlier tags are unchanged. 0.2.17 adds Keystore-backed sync pairing, release signing config, backup reminders, the native backup export fix and SDK guardrails; see [safety pass notes](docs/SAFETY-PASS-0.2.17.md) and [release notes](docs/RELEASE-0.2.17-preview.md).

Requirements: Node.js, npm, JDK 21 and the Android SDK (Platform 36, Build-Tools 35.0.0, NDK 28.2.13676358 and CMake 3.31.6). Set `JAVA_HOME`, `ANDROID_HOME` and `ANDROID_USER_HOME` to your local tools. See [Android SDK setup](docs/SDK-SETUP.md).

```
npm ci
npm test
npm run build
npx cap sync android
./android/gradlew -p android :app:assembleDebug
```

Browser checks need local Chrome: `npm run test:browser:all`. They test the app's web interface; they do not build a web release. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Testing on a phone uses `adb install -r` over the existing app. Keep signing keys, recipe databases and backups out of Git; the `.gitignore` already excludes them.

Release builds need a private signing key outside the repository: see [release signing](docs/RELEASE-SIGNING.md). Before publishing any APK, complete [the release checklist](docs/RELEASE-CHECKLIST.md), including the real-phone gate: install on a real phone, import one recipe end-to-end, and sync to Family Command Center.

Historical build and validation records are kept locally and are not part of the public repository.
