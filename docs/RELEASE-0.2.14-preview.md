# Dishweaver 0.2.14-preview — release notes

Dishweaver 0.2.14-preview is the second public preview. It is an Android-only cookbook app that imports recipes from TikTok, Instagram and Facebook posts, screenshots, images and videos.

## Downloads

- `Dishweaver-Android-0.2.14-preview.apk` — versionCode 59, versionName 0.2.14, 53,342,405 bytes, signed with the existing app key.
- `SHA256SUMS.txt` — checksums for the APK.

SHA-256 of the APK:

```
17241b61002a454a09d11f67aac561378f87745a5f47d21245171df0c203a1bd  Dishweaver-Android-0.2.14-preview.apk
```

## Changes since 0.2.13

- **TikTok photo posts.** The app reads the public slide image addresses from the post page data and runs on-device ML Kit OCR on them through a new `readPostImages` phone call, without depending on TikTok's embedded player (which can show its "Watch now" app card). Only TikTok CDN hosts over HTTPS are accepted. Downloads are bounded (8 MB per slide, 20 slides, 12 s each, 120 s total). If the page offers no slides or slide OCR finds no recipe text, the existing public-player reader is still tried.
- **"Procedure" heading.** "Procedure" is accepted as a steps heading alongside Instructions, Directions, Method, Steps and Preparation. The slide OCR formatter also ignores sidebar text left of the recipe column and accepts more cooking verbs that start steps.
- **Title-only slides.** A slide with no ingredients now needs two steps or a steps heading to become a recipe. A bare verb on its own line (such as a wrapped "Bake" at the end of a title) is not read as an instruction. This stops title slides from adding extra drafts.

## Update and data

Install over the existing app with `adb install -r`. Do not uninstall the app or clear its data. The package name is `app.reelcipe.cookbook`, the database format, preferences, backup format and Family Command Center endpoints are unchanged.

On the owner's phone, 0.2.14 installed over 0.2.13 and the `reelcipe.db` database file stayed unchanged (same size and time; 13 saved recipes).

## Checks for this build

- `npx tsc --noEmit`: clean.
- `npm test`: 235 pass, 0 fail.
- `npm run build`: passes.
- `npm run test:browser` and `npm run test:reliability`: pass.
- Gradle `:app:testDebugUnitTest :app:assembleDebug`: BUILD SUCCESSFUL, 30 Java unit tests, 0 failures.
- APK inspected: package `app.reelcipe.cookbook`, versionCode 59, versionName 0.2.14, signer certificate SHA-256 `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
- All 7 live slide images of the reported post answered 200 `image/jpeg` with the app's request headers.

## On-phone check

On the connected phone, the first 0.2.14 build read all 7 slides of `https://www.tiktok.com/t/ZT5p3AYDj/` with ML Kit OCR. Slides 3, 5 and 7 gave the three recipe cards (MUSHROOM SWISS PATTY MELT, Cheesy Beef & Rotini Bake, Bacon Fried Potatoes & Onions). Title slide 4 also produced a junk fourth draft (`CheesyBeef & Rotini` with step `Bake`); the extractor fixes above were made after that run. A test using the exact captured phone OCR text of all 7 slides gives exactly the three drafts on slides 3, 5 and 7.

Limits: the fixed APK's import was not rerun in the app, because the phone locked during the rebuild. The "Procedure" layout was not seen on a real card; this post uses "Instructions". The browser tests use simulated OCR text.

This is a debug-key build for preview testing. It is not a Google Play release.
