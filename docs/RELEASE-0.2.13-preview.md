# Dishweaver 0.2.13-preview — release notes

Dishweaver 0.2.13-preview is the first public preview. It is an Android cookbook app that imports recipes from TikTok, Instagram and Facebook posts, screenshots, images and videos.

## Downloads

- `Dishweaver-Android-0.2.13-preview.apk` — versionCode 58, versionName 0.2.13, 53,117,479 bytes, signed with the existing app key.
- `SHA256SUMS.txt` — checksums for the APK.

SHA-256 of the APK:

```
bcc77ea523288433d5d46b3343154f99140e0e43a99ba42ff3a9b0e6a3ee8ac1  Dishweaver-Android-0.2.13-preview.apk
```

## Changes since 0.2.12

- **Screenshot warning.** When TikTok refuses a post's video file and the caption holds no recipe, the warning now says: "TikTok refused the video file, so the recipe in the video couldn't be read, and the caption has no recipe. Take screenshots of the recipe in the video, then choose them to read their printed text." The same warning is used when you retry the audio on the review screen.
- **Shorter TikTok reader.** The public post reader now stops as soon as TikTok's player shows its "Watch now" app card instead of the post, instead of waiting out its read budget.

## Update and data

Install over the existing app with `adb install -r`. Do not uninstall the app or clear its data. The package name is `app.reelcipe.cookbook`, the database format, preferences, backup format and Family Command Center endpoints are unchanged.

On the owner's phone the database was unchanged after this update: 9 recipes, byte-identical file, integrity check `ok`.

## Checks for this build

- `npx tsc --noEmit`: clean.
- `npm test`: 231 pass, 0 fail.
- `npm run build`: passes.
- `npm run test:browser:all`: seven suites, 40 PASS lines, exit 0.
- Android Java compile: BUILD SUCCESSFUL.
- APK inspected: package `app.reelcipe.cookbook`, versionCode 58, versionName 0.2.13, signer certificate SHA-256 `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
- The "Watch now" card check was run in headless Chrome against the reported TikTok link and against a page with a caption.

This is a debug-key build for preview testing. It is not a Google Play release. No physical-device test of the new TikTok reader or screenshot warning is recorded; the phone run confirmed install and unchanged data only.
