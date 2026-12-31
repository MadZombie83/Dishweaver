# Dishweaver 0.2.18 — Galaxy speech test build (published as 0.2.18-preview)

This test build was made at the owner's request for a USB-connected Galaxy S26
Plus (Samsung SM-S947U) and published on December 31, 2026 as GitHub pre-release
[v0.2.18-preview](https://github.com/MadZombie83/Dishweaver/releases/tag/v0.2.18-preview).
See [the release notes](RELEASE-0.2.18-preview.md) for download links, checksum
and verification scope. Version 0.2.18 / versionCode 66 adds the experimental
optional offline dictation layer outlined in [the speech guide](speech/README.md).
It uses the existing application ID and original debug signing certificate so it
updates the installed preview. The 0.2.17-preview release remains available as a
historical release.

Artifact: `releases/dishweaver-0.2.18-debug.apk`. Exact checksum, packaging and
installation results are recorded below after assembly. Do not uninstall or clear
data to install it. The phone's 0.2.17 database, preferences and WebView storage
were backed up under `work/backups/0.2.18-before-*`; before updating it held 17
recipes and passed SQLite integrity checking.

## Try dictation

1. Open **Voice & speech settings** using the microphone icon in the top bar.
2. Enable optional dictation, then choose **Download speech model (141 MiB)**.
   Keep the app open; allow about 400 MiB of free storage. The model is not in
   the APK. Downloading does not start recording.
3. Choose **Add recipe** / **Add recipe text** or an existing recipe's edit form.
   Use **Dictate …**, then **Start recording**. Allow audio access if asked.
4. Say a short phrase. Choose **Stop and review**, correct any errors, then
   **Insert reviewed text**. Existing text/selection is preserved; undo is
   available. Normal Save buttons still control recipe and note writes.
5. Try Cancel and backgrounding the app, then confirm the microphone indicator
   is gone and typed text is unchanged. Check fractions, units, temperatures and
   time carefully; the synthetic CPU benchmark exposed a fraction error.

Typing, importing and FCC sync remain available with dictation disabled. The
new microphone feature is separate from Phone AI's existing Advanced/Basic
transcription of imported post audio. Cooking commands are not implemented.
No test microphone recording or model download is started automatically by ADB.

Build checks: `npm test`, `npm run build`, Capacitor sync and native debug
assembly. Existing speech implementation checks and limitations are recorded in
[speech validation](speech/VALIDATION.md). Installing this build and seeing the
home screen do not establish recognition accuracy, microphone lifecycle/privacy,
offline recognition or thermal/performance acceptance. The automated UI check
did not confirm that the Voice & speech panel opened (see the
[release notes](RELEASE-0.2.18-preview.md)). Those checks require hands-on phone
testing before any commercial speech release.

## Built and installed — December 30, 2026

- APK: `releases/dishweaver-0.2.18-debug.apk`, 72,498,465 bytes.
- SHA-256: `1eb922d055d530f26f88a8f548c48b653d2dc0d4c89ff370cf5b9ec935c99f23`.
- Application ID `app.reelcipe.cookbook`, versionCode 66, versionName 0.2.18.
- Original signer SHA-256: `5b2032e2d087141c3eff53d8a84a4d81b45d9814197292566ef1cac596a86258`.
- `npm test` (34 files), `npm run build`, Capacitor sync and native debug
  assembly pass. Packaged interface matches `dist/`; no model weights bundled.
- USB `adb install -r` reported Success on Samsung SM-S947U. Installed package
  reports 0.2.18 / code 66 and its cold launch reported Status: ok.
- All 17 recipes retained: the database was byte-identical immediately before
  and after installation, before launch. Existing shared preferences were also
  byte-identical. No uninstall, data clear or replacement signing key was used.

This is an installation/launch check. Hands-on speech recognition and lifecycle
acceptance remain for the owner; no recording was started by the agent.
