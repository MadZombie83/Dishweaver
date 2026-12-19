# Dishweaver

Developed by **Chezburber Studios**. Support: **chezburbermerch@gmail.com**.

An Android cookbook for recipes found in short videos and posts. Paste a TikTok,
Instagram or Facebook link, or choose screenshots, images or a saved video, and
Dishweaver reads the recipe, keeps it in a local cookbook and can sync it with
Family Command Center.

## Install

Download the [0.2.13 public preview APK](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.13-preview). This is a testing release; back up your recipes before updating the app.

Dishweaver is an update to the existing Android app (package `app.reelcipe.cookbook`). Install it over the old version with `adb install -r`. Do not uninstall the app or clear its data, or your saved recipes will be lost.

Most users do not need source code or build tools.

## Features

- Import recipes from TikTok, Instagram and Facebook links, or from screenshots, images and saved videos on the phone.
- Read printed recipe text in video frames and slides, and read spoken steps from the video's sound.
- Save, edit, sort and filter recipes by category in a local cookbook that works offline.
- Optional sync with Family Command Center for households that use it.
- Optional on-device reading help; no account is needed.

## License

Dishweaver-owned code is **source-available proprietary software**, not open source. The app is free to use for households, churches, schools and organizational cookbooks. You may inspect source and build the app for your own permitted use. Redistribution, resale and rebranding require separate permission. See [LICENSE.txt](LICENSE.txt). Third-party components remain under their own licenses.

## Current preview

Current public preview: **0.2.13-preview**, with the Android APK on the release page. See [release notes](docs/RELEASE-0.2.13-preview.md). This is not a Google Play release.

Changes in this preview:

- Importing a TikTok video whose file TikTok refuses and whose caption has no recipe now tells you to take screenshots of the recipe and choose them for printed text.
- The post reader now closes at once when TikTok shows its "Watch now" app card, instead of waiting.

The APK is signed with the existing debug key so it can update an installed copy. The database format, preferences and Family Command Center sync are unchanged. Your 9 saved recipes and the database stayed byte-identical after the 0.2.13 update.

## Questions and bug reports

Use [Issues](https://github.com/MadZombie83/Dishweaver/issues/new/choose) for reproducible bugs and [Discussions](https://github.com/MadZombie83/Dishweaver/discussions) for questions and feedback. Start with [Support](SUPPORT.md). Never post recipes you did not write, private links, passwords, pairing codes, database backups or signing keys. Report suspected security problems privately using [Security](SECURITY.md).

## Developers and testers

The current source is **0.2.13** (versionCode 58). The matching APK is published on the release page.

Requirements: Node.js, npm, JDK 21 and the Android SDK. Set `JAVA_HOME`, `ANDROID_HOME` and `ANDROID_USER_HOME` to your local tools.

```
npm ci
npm test
npm run build
npx cap sync android
./android/gradlew -p android :app:assembleDebug
```

Browser checks need local Chrome: `npm run test:browser:all`. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Testing on a phone uses `adb install -r` over the existing app. Keep signing keys, recipe databases and backups out of Git; the `.gitignore` already excludes them.

Historical build and validation records are kept locally and are not part of the public repository.
