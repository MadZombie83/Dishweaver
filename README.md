# Dishweaver

Developed by **Chezburber Studios**. Support: **chezburbermerch@gmail.com**.

Dishweaver is an **Android-only** cookbook app for recipes found in short videos and posts. It runs on Android 8.0 or newer. There is no iPhone/iOS, Windows, macOS or web app release. The `src/` folder is the web-based interface bundled inside the Android app, not a separate web product.

Paste a TikTok, Instagram or Facebook link, or choose screenshots, images or a saved video, and Dishweaver reads the recipe, keeps it in a local cookbook and can sync it with Family Command Center.

## Install

Download the [0.2.14 public preview APK](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.14-preview). This is a testing release; back up your recipes before updating the app.

Dishweaver is an update to the existing Android app (package `app.reelcipe.cookbook`). Install it over the old version with `adb install -r`. Do not uninstall the app or clear its data, or your saved recipes will be lost.

Most users do not need source code or build tools.

## Features

- Import recipes from TikTok, Instagram and Facebook links, or from screenshots, images and saved videos on the phone.
- Read printed recipe text in video frames and slides, and read spoken steps from the video's sound.
- Read saved-video captions frame by frame. Each timed frame keeps its own headings, so an ingredients card does not turn later captions into ingredients, and a title-only card can name the dish.
- Choose a recipe photo from three saved-video frames; frames with less on-screen text come first.
- Save, edit, sort and filter recipes by category in a local cookbook that works offline.
- Optional sync with Family Command Center for households that use it.
- Optional Phone AI with on-device Gemini Nano; no account or cloud AI service is needed.

## Phone AI and permissions

Phone AI is optional and off until you turn it on. It uses Gemini Nano on the phone to help with run-together ingredient lists. Nothing is sent to a cloud service.

1. Tap the chip icon (**Phone AI settings**) in the top bar.
2. Tap **Check again**. If the model is downloadable, tap **Download model** and keep Dishweaver open. The download may be large; Wi-Fi is recommended. Some phones need Android and Google AICore updates first.
3. When the status says **Ready**, tap **Run device test**, then turn on **Automatic analysis**.

If Phone AI is not available on your phone, importing still works. The same dialog has a separate **Speech recognition** section for the on-phone speech model.

Dishweaver declares these Android permissions:

- **Internet**: imports, model downloads you start, and optional Family Command Center sync.
- **Audio access** (`RECORD_AUDIO`): requested only when speech transcription uses Google's speech engine on a post's own audio. The app never records from the microphone.
- **Camera**: optional, for the Family Command Center QR scanner. You can deny it and type the pairing code instead.
- **Vibrate**: used for cook timers; no runtime prompt.

No account, contacts, location or storage permission is needed.

## License

Dishweaver-owned code is **source-available proprietary software**, not open source. The app is free to use for households, churches, schools and organizational cookbooks. You may inspect source and build the app for your own permitted use. Redistribution, resale and rebranding require separate permission. See [LICENSE.txt](LICENSE.txt). Third-party components remain under their own licenses.

## Current preview

Current public preview: **0.2.14-preview**, with the Android APK on the release page. See [release notes](docs/RELEASE-0.2.14-preview.md). This is not a Google Play release.

Changes in this preview:

- TikTok photo posts now read their printed recipe cards from the post's public slide images on the phone with on-device OCR, without depending on TikTok's embedded player. If the slides hold no recipe text, the existing player reader is still tried.
- "Procedure" is accepted as a steps heading alongside Instructions, Directions, Method, Steps and Preparation.
- Title-only slides no longer become recipe drafts, including a cover whose wrapped last word is a cooking verb.

The APK is signed with the existing debug key so it can update an installed copy. The database format, preferences and Family Command Center sync are unchanged. On the owner's phone, the update kept the cookbook database unchanged.

### Source changes after the 0.2.14-preview APK

The `main` branch includes later source changes that are not in the 0.2.14-preview APK:

- Saved-video imports keep the title card and each caption as separate timed frames. A title-only opening card can name a dish that is not in the built-in list, and later captions are not misread as ingredients.
- The saved-video recipe photo picker offers three distinct frames and ranks frames with little or no on-screen text first.
- If some sampled frames cannot be read, the draft keeps the readable text and warns that printed ingredients or steps may be missing.

## Questions and bug reports

Use [Issues](https://github.com/MadZombie83/Dishweaver/issues/new/choose) for reproducible bugs and [Discussions](https://github.com/MadZombie83/Dishweaver/discussions) for questions and feedback. Start with [Support](SUPPORT.md). Never post recipes you did not write, private links, passwords, pairing codes, database backups or signing keys. Report suspected security problems privately using [Security](SECURITY.md).

## Developers and testers

The current source version is **0.2.14** (versionCode 59). The public **0.2.14-preview** APK was built from commit `32aef10`; `main` also contains the later source fixes listed above.

Requirements: Node.js, npm, JDK 21 and the Android SDK (Platform 36, Build-Tools 35.0.0). Set `JAVA_HOME`, `ANDROID_HOME` and `ANDROID_USER_HOME` to your local tools. See [Android SDK setup](docs/SDK-SETUP.md).

```
npm ci
npm test
npm run build
npx cap sync android
./android/gradlew -p android :app:assembleDebug
```

Browser checks need local Chrome: `npm run test:browser:all`. They test the app's web interface; they do not build a web release. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Testing on a phone uses `adb install -r` over the existing app. Keep signing keys, recipe databases and backups out of Git; the `.gitignore` already excludes them.

Historical build and validation records are kept locally and are not part of the public repository.
