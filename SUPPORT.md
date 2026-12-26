# Dishweaver support

Dishweaver is an **Android-only** app for Android 8.0 or newer. There is no iPhone/iOS, Windows, macOS or web app release. Dishweaver is free to use and is currently a public preview. Support is provided by Chezburber Studios as available; there is no guaranteed response time.

## Get started

1. Download the APK from the [0.2.14 preview](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.14-preview). Most people do not need to build source code.
2. Install it over the existing app with `adb install -r`. Do not uninstall the app or clear its data.
3. Back up your recipes before updating. The app stores them in a local database on the phone.
4. Paste a TikTok, Instagram or Facebook link, or choose screenshots, images or a saved video of the recipe.
5. For a saved video, use **Read video text**. After the scan, choose a recipe photo from three frames; frames with less on-screen text come first.

## Phone AI (optional)

Phone AI uses Android's on-device Gemini Nano to help split a run-together ingredient list. It is off until you turn it on, and recipe text stays on the phone.

1. Tap the chip icon (**Phone AI settings**) in the top bar.
2. Tap **Check again**. If the model is downloadable, tap **Download model** and keep Dishweaver open. The download may be large; Wi-Fi is recommended. Android and Google AICore may need updates first.
3. When the status says **Ready**, tap **Run device test**, then turn on **Automatic analysis**.

If Phone AI is not available on your phone, imports still work without it. The same dialog has a separate **Speech recognition** section for the on-phone speech model. Transcribing a post's own audio asks Android for audio access because Google's speech engine requires it for a file. Dishweaver never records from the microphone.

## Android permissions

- **Internet**: used for imports, requested model downloads and optional Family Command Center sync.
- **Audio access**: requested only when speech transcription is used on a post's own audio. The app does not record from the microphone.
- **Camera**: optional; used only for the Family Command Center QR scanner. You can deny it and type the pairing code instead.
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
