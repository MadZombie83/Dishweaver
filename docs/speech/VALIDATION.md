# Speech development validation — December 30, 2026

Baseline: clean tracked 0.2.17 source at `2cf9550` before this work. The existing
untracked `screenshots/` folder was preserved. This first section records the
initial implementation session, before the 0.2.18 build and publication (see the
later sections below). At that time, this was an unpublished working-tree
implementation; the source version and application ID were unchanged, and the
then-published 0.2.17 APK was untouched.

| Check | Outcome |
| --- | --- |
| Baseline `npm test` and `npm run build` | Pass before changes |
| Final `npm test` | Pass, 34 test files, zero failed |
| Final `npm run build` | Pass; existing chunk-size advisory remains |
| `npm run test:browser:all` | Pass, all eleven suites, exit 0 |
| Android `:app:testDebugUnitTest` | Pass, 53 tests, zero failures/errors |
| Android app and instrumentation APK assembly | Pass; no device installation |
| JNI exports on arm64-v8a and x86_64 | Only three intended speech JNI entry points; no exported GGML symbols |
| Bundled interface | Matches final `dist/` files byte-for-byte |
| Model packaging | No Whisper model weights in APK |
| Model artifacts | Both official Base English and Q5_1 files match pinned upstream sizes and SHA-256 |
| Development signer | Original certificate `5B2032E2D087141C3EFF53D8A84A4D81B45D9814197292566EF1CAC596A86258` |
| Published 0.2.17 APK | Unchanged SHA-256 `430f20e2c7172685428211b344f8261e53d5a818ec0dac5e1814ed1fb59750d7` |

The browser command covers import, recovery/reliability, camera, branding,
security, accessibility, categories, Qwen, FCC, backups and speech. Native speech
services in the browser are doubles, not real recognition. The dedicated speech
suite checks default-off behavior, explicit download/cancellation, no mic request
before Start, preview without writes, saved-selection insertion, restored cursor,
undo, permission denial, stale/cancelled responses, optional measurement formatting,
changed-field rejection and disable behavior. The security fixture was updated
to wait for the current FCC token-vault hydration/request boundary; FCC application
code was not changed.

Native unit tests add exact HTTP Range/length validation, cancellation during
hash verification and detection of changed bytes with unchanged size/mtime.
New JNI instrumentation probes compile for silence, cancellation and optional
supplied-model/PCM recognition. **They were not run on a device.** A skipped or
unexecuted instrumented model test is not recognition or microphone evidence.

The native CPU proof of concept is recorded in [BENCHMARK.md](BENCHMARK.md) and
`BENCHMARK-RESULTS.json`. Base English misrecognized one fractional amount in
the tiny synthetic corpus; no commercial quantity-accuracy target is met by
this evidence. The quantized candidate stays evaluation-only. Both returned no
text for silence. No human/household microphone audio was collected.

Phone microphone permissions/lifecycle, offline traffic, download interruptions,
storage exhaustion, on-device accuracy/performance/thermal behavior, TalkBack,
and upgrade/model reuse remain release gates in [README.md](README.md).
No connected phone or emulator was available. No new APK was published, no
app was installed/uninstalled, and no recipe database or pairing was cleared.
No separate desktop/web/PWA/server product was introduced.

Full local command evidence is retained in `work/speech-*.log`,
`work/speech-validation.json` and the benchmark work directory. Source/model
pins, upstream evidence, original notices and the speech-specific CycloneDX
inventory are versioned alongside this guide. The private signing key,
recipe backups and original migration archive were not changed.

## Follow-up: local 0.2.18 phone build

At the owner's later request, 0.2.18 / code 66 was built and installed over
0.2.17 on the USB-connected Galaxy S26 Plus. The prior no-device statements above
refer to the initial implementation session. See [the 0.2.18 test-build
record](../TEST-BUILD-0.2.18.md) for signer, checksum, backup/data retention and
launch checks. A phone installation does not complete the speech accuracy,
microphone privacy/lifecycle or offline/thermal gates.

## Published as 0.2.18-preview

On December 31, 2026, the 0.2.18 / versionCode 66 test APK was published as
GitHub pre-release **v0.2.18-preview** on branch `safety/keystore-backup-signing`.
The experimental status and all release gates above still apply. See
[the release notes](../RELEASE-0.2.18-preview.md) for the published checksum and
the on-phone installation/launch result. The 0.2.17-preview APK is unchanged.
