# Release signing

Preview APKs through **0.2.18-preview** are signed with the shared debug key
(`work/android-build/debug.keystore`, certificate SHA-256
`5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`). That key is
for preview installs and updates only. Anyone who has it can sign an update, so
a proper release uses a private release key that is **never committed**.

## Configure the release key

`android/app/build.gradle` reads the release key from either:

- a properties file at `work/android-build/release-signing.properties`
  (`work/` is gitignored), or the path in `REELCIPE_RELEASE_PROPERTIES`, or
- environment variables: `REELCIPE_RELEASE_KEYSTORE`,
  `REELCIPE_RELEASE_STORE_PASSWORD`, `REELCIPE_RELEASE_KEY_ALIAS`,
  `REELCIPE_RELEASE_KEY_PASSWORD`.

Properties file format:

```properties
storeFile=/absolute/path/outside/the/repo/dishweaver-release.keystore
storePassword=use-a-strong-password
keyAlias=dishweaver-release
keyPassword=use-a-strong-password
```

A relative `storeFile` is resolved from the properties file's folder (or from
the repository root when the path comes from `REELCIPE_RELEASE_KEYSTORE`).
`.gitignore` already excludes `*.keystore`, `*.jks`, `.env*` and `work/`. Never
put the key or its passwords in the repository, release assets, issues or chat.

### Create the key once

```bash
keytool -genkeypair -v \
  -keystore "$HOME/keys/dishweaver-release.keystore" \
  -alias dishweaver-release -keyalg RSA -keysize 4096 -validity 10000
chmod 600 "$HOME/keys/dishweaver-release.keystore"
```

Use unique strong passwords, keep them in a password manager, and store at least
two offline backups of the key and passwords. If the key is lost, future APKs
cannot update phones that installed a release build.

## Build and verify

```bash
npm test
npm run android:sync
./android/gradlew -p android :app:testDebugUnitTest :app:assembleRelease
work/android-sdk/build-tools/35.0.0/apksigner verify --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
```

The release build is written to
`android/app/build/outputs/apk/release/app-release.apk`. If release signing is
not configured, `assembleRelease`, `bundleRelease` and `installRelease` fail
with a message pointing to this file; an unsigned release APK is never
produced by accident. Record the signer certificate SHA-256 with the release
notes. Keep the same key for every later release so phones can update in place.

Do not publish to Google Play as part of this process. A Play release needs its
own key and rollout plan.

## Phones that already have a debug-signed preview

Android only updates an app in place when the new APK has the same signing
certificate as the installed one. A release-key APK therefore **cannot** be
installed over a 0.2.9–0.2.18 preview; Android rejects it with
`INSTALL_FAILED_UPDATE_INCOMPATIBLE`. Keep the preview key for preview updates,
or move a phone to the release channel once:

1. In Dishweaver, tap **Back up cookbook** and wait for **Cookbook backup saved.**
   Keep that JSON file somewhere safe. It holds all recipes, favourites, notes,
   ratings and cook history.
2. Uninstall the debug-signed preview. This erases the app database and its
   Family Command Center pairing token.
3. Install the release-signed APK.
4. Open Dishweaver, tap **Restore cookbook** (upload icon), and choose the
   backup file. Existing recipes are kept. Check the recipe count.
5. Open **Family Command Center** and pair the phone again. The first sync
   merges the restored cookbook with the household server. Recipes you synced
   before are also in FCC, but the backup is what keeps ratings, cook history
   and recipes you had not synced.

Do not mix channels on one phone: a debug-signed preview also cannot update a
release-signed install. Back up before any channel change.

## What was verified for 0.2.17

- `:app:assembleRelease` with no key configured: failed with the clear
  configuration message above.
- `:app:assembleRelease` with a throwaway key in `/tmp` (deleted after the
  check): built successfully; `apksigner verify --print-certs` reported a valid
  signature with the test certificate `CN=Dishweaver Release Test` (SHA-256
  `ab213c62f22d3060dbcf8bbecef2254597acbeb43cef437a1d304ed48aaa50ff`), not the
  debug certificate. It was not installed over the preview because the key
  differs by design.
- A debug-key **0.2.17** build (versionCode 65) installed with
  `adb install -r` over the paired **0.2.16-preview** (versionCode 64) on a
  Galaxy SM-S947U (Android 17). The database hash was unchanged, the pairing
  token moved to Keystore-backed storage and sync continued without pairing
  again. Full evidence is in [safety pass notes](SAFETY-PASS-0.2.17.md).

**Still needs a real phone:** a release-signed clean install and the
backup → uninstall → install → restore → re-pair path with the real release
key. Do this before publishing the first release-signed APK (see
[the release checklist](RELEASE-CHECKLIST.md)).
