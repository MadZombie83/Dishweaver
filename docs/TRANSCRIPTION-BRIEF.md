> Scope update: this historical brief concerns transcription of imported media.
> Optional microphone dictation is a separate experimental module (0.2.18-preview);
> see [Voice & speech](speech/README.md). Its explicit foreground recording
> controls supersede app-wide no-microphone statements here, not the file-import
> policy.

# Reelcipe: Automatic Shared-Link Imports With Local Transcription

> Historical planning brief from the 0.1.x series. Dishweaver is now an Android-only app; see [README.md](../README.md) for the current 0.2.16 preview and setup.

Current model downloads and the separate Nano/speech readiness controls are
explained in [Phone AI setup](PHONE-AI-SETUP.md). A speech diagnostic pass is not
proof of Nano recipe-analysis readiness or of access to a particular video.

## Current continuation: source-only 0.1.43

Owner direction, November 26: Codex edits/tests/packages source and Freebuff builds
the APK. Codex must not run APK assembly unless the owner changes this instruction.
Version 0.1.43 / code 44 is prepared source; no APK for it was built by Codex.

The original 0.1.8 target and gates below record the first milestone. Subsequent
approved source work is already implemented through 0.1.42. Continue that working
project; preserve its approved file-only audio permission amendment below.
The owner reaffirmed that normal imports should require no typed recipe input.
0.1.40's recovery stores unfinished work locally and restarts interrupted link
imports. It does not autosave a draft as a finished cookbook recipe; explicit Save
remains. Incomplete audio recognition must stay marked partial after saving,
backup/restore and sharing. No new cloud processing or invented source facts.

0.1.41 adds automatic on-device OCR from the already downloaded permitted source
video, including its opening frame. Printed evidence fills missing caption fields;
known recipe sections and selected windows bound which frames can contribute.
Complete printed recipes can finish without speech setup/permission. Native
validation now permits a bounded recipe window inside a longer source. See the
newest BUILD-STATUS.md section for the tested limits and remaining access blockers.

0.1.42 uses the existing opt-in phone AI automatically for grouped ingredient
lists even when the other recipe fields are filled. Only inserting line breaks
while retaining every original word/amount is accepted; omissions and invented
quantities keep the original list. Attempts follow the current source text so a
failed model is not repeatedly invoked for unchanged evidence. No new model,
download, cloud service or permission. Real Nano boundary selection still needs
Galaxy testing; see the newest BUILD-STATUS.md section for the exact proof.

0.1.43 supplements originally incomplete captions with additional scoped video/
speech ingredients, preserving original quantities and complete-caption protection.
Equivalent amount wording does not duplicate a food; different foods sharing an
amount are not dropped. Directions expand only with supported ordering; conflicts
stay reviewable and survive saving. This is a tested source handoff for Freebuff,
not a newly built or device-verified APK.

## Original milestone and later amendments

User-approved direction, November 18, 2026. This supersedes the saved-file-only
proposal in the extracted 0.1.7 snapshot. Implementation is not yet complete.

Access-gate progress and an isolated phone speech diagnostic are recorded in
`SOURCE-ACCESS-REPORT.md` and `tools/speech-probe/README.md`. These are preliminary
results, not completion of the automatic-import requirements below.

## One Working Project

```text
C:\Users\dwhil\Documents\Codex\2026-10-04\i\outputs\reelcipe-android
```

Codebuff / Freebuff must edit and build only this folder. The extracted
`outputs/reelcipe-android-0.1.7` folder and versioned ZIPs are snapshots, not
parallel workspaces. The 98 compared implementation/config/asset files match;
the extracted copy has no additional implementation/test/asset files. Do not
extract an old ZIP over current work, edit both copies, or overwrite user edits.

Baseline: 0.1.7 / versionCode 8. Target for the completed next feature build:
0.1.8 / versionCode 9. Do not bump versions or rename an old APK as a substitute
for implementing the agreed feature. Preserve `app.reelcipe.cookbook`, the current
signing key, SQLite and JSON backup formats. Never uninstall or clear app data.

## Required User Experience

Share an Instagram, TikTok or Facebook post to Reelcipe, or paste its link.
After explicitly approved one-time model setup, the app automatically obtains
permitted recipe evidence, performs necessary OCR/transcription on the phone,
and opens an editable draft for review and explicit Save.

The normal successful path must not require opening the original post manually,
tapping Read caption or Transcribe audio, saving a video by hand, or choosing a
file. Saved-media pickers remain fallbacks and diagnostic tools, not acceptance
criteria for this milestone. Do not autosave or fabricate missing recipe facts.

This is an accessibility-qualified goal, not a promise to import every link.
Blocked, partial, failed and complete results must be distinguished honestly.

## First Gate: Permitted Source Access

Before a large feature build, establish a permitted access method for caption,
slides/images and needed video/audio on each platform. Then prove an actual
audio-dependent shared-link import on the S26+, not just a saved-MP4 demo.

- Reuse existing caption retrieval and TikTok player/slideshow support first.
- Evaluate documented mechanisms and selected-post resources the app is allowed
  to retrieve. A media CDN is neither a blanket prohibition nor automatic proof
  of permission; verify the access method. Do not use private authenticated APIs,
  borrowed cookies/credentials, login/CAPTCHA bypass, protected-media decryption
  or a workaround for disabled creator downloads.
- No cloud scraper, hosted proxy/browser, cloud ASR, AI API key, new account,
  subscription or app-owned server. Fetching posts and approved model downloads
  need Internet; AI processing and cookbook storage stay on device.
- Bound transfer bytes, clip duration, redirects, memory and request time.
  Validate HTTPS, every redirect/destination and media type. Reject credentials,
  localhost/private-network requests and arbitrary URL-fetch instructions in
  captions. Do not log signed media URLs. Use private temporary storage and
  clean it safely after completion, cancellation or interruption.
- If a permitted audio path is unavailable, report the exact platform blocker,
  retain the source/available text, and mark the result partial or blocked.
  Do not quietly redefine success as manual file selection.

## Automatic Pipeline

1. Receive shared/pasted text using the existing import entry point; retain the
   existing queuing behavior when another recipe is being edited.
2. Resolve supported short links securely. Preserve canonical source and creator
   and avoid accidental duplicate jobs.
3. Read captions/structured recipe text and relevant slides/images. Preserve
   automatic multi-slide traversal and separate drafts for separate dishes.
4. If needed evidence is missing, obtain permitted source media within the app,
   run local speech recognition and reuse that media for OCR. Do not ask the user
   to pick it again or transcribe when complete evidence already exists.
5. Merge supported evidence with source labels, flag conflicts and open review.

Report real job stages: opening post, reading caption/slides, loading media,
reading video text, transcribing, preparing draft, needs review, blocked, failed
or cancelled. Show byte sizes/percentages only where actually reported. Speech
model setup, recipe-AI setup and import-job progress are different states.

## Speech Engine Evaluation

First candidate: ML Kit GenAI Speech Recognition `1.0.0-alpha2`. Check current
official API/dependency compatibility before committing:
https://developers.google.com/ml-kit/genai/speech-recognition/android

- Probe Advanced and Basic modes separately on the actual S26+. Record literal
  status/errors and the engine that really runs. Advanced unavailable does not
  prove Basic unavailable. Emulator results do not prove phone support.
- Reuse download UI patterns, not one shared readiness flag. Recipe AI ready
  does not imply speech ready. Downloads require explicit initial consent.
- The SDK is alpha. Use a small adapter and verify Java interoperability or the
  minimal Kotlin/coroutine bridge needed for its Flow-based interface.
- Check audio codec/container compatibility before remuxing to M4A. PCM fallback
  requires actual decode, downmix and resampling to the SDK's required format.
  Close audio sources, descriptors, codecs and clients reliably.
- No microphone capture or RECORD_AUDIO permission for file/media processing.
  Inspect merged permissions rather than assuming dependencies are unchanged.
- Keep the first implementation to clips no longer than five minutes. Reject
  longer input clearly and preserve other evidence; do not silently omit the
  ending. Defer long-file chunking. Respect ONE_SHOT word-timing restrictions.
- A second local engine needs an explicit packaging, binary-provenance, license,
  memory and measured-performance review. Do not silently add a large model,
  third-party prebuilt AAR, or cloud fallback.

## Merge, Accuracy And Cancellation

- Existing ai-recipe.ts protects any nonempty ingredient/step list. Nonempty is
  not complete. Distinguish partial extraction, trusted complete fields and
  manual edits; safely add genuinely missing supported details without replacing
  deliberate edits or a complete caption with noisy speech.
- Detect duplicates and conflicting amounts/settings. Show disagreements for
  review; never average or choose a quantity silently.
- Retain source-excerpt validation. Matching an ASR transcript does not prove
  the amount was heard correctly. Identify transcript-derived details and test
  numeric words, fractions, units and music/no-speech false positives.
- Keep evidence boundaries and recipe-to-slide association. Do not merge several
  dishes or apply one transcript to every recipe card. Preserve working slideshow
  OCR; do not assume a photo post can never contain audio.
- Respect JS/native 12,000-character AI input checks, real model token limits,
  and the 24,000-character sourceText schema. Raising only one limit will fail.
  Design bounded evidence handling before allowing larger transcripts; do not
  silently discard late ingredients or steps.
- Accumulate finalized segments; provisional speech text may change. Keep
  partial/cancelled work separate from complete transcripts. Cancel, timeout,
  rotation and backgrounding must preserve the prior draft/cookbook. Partial
  evidence may be retained locally for deliberate review, not applied silently.

## Sequence And Acceptance

1. Report a per-platform access matrix with exact permitted retrieval mechanisms.
   Probe both speech modes; a local-file diagnostic validates only the engine.
2. Connect a permitted selected-post media path to shared-link import. Prove
   `https://www.facebook.com/reel/1086847237377266` end to end if access permits;
   otherwise report the blocker before building UI around an unusable path.
3. Add safe merge, stage/status/retry and lifecycle behavior; preserve edit/share
   queuing and explicit review/save. Avoid unrelated UI rewrites.
4. Exercise real shared and pasted Instagram, TikTok and Facebook links. Test
   caption-only, title-slide plus caption, multi-recipe slides, audio-dependent
   recipe, music/silence, no-audio track, blocked post, unsafe redirects,
   conflicting quantities, over-five-minute input and interrupted jobs.
5. Report pass/partial/blocked separately by platform. Manual captions, saved
   files, browser mocks and successful compilation are not automatic-import proof.
   Never hardcode sample recipes or mark incomplete data as a complete recipe.
6. Confirm offline transcription after media/model are ready; retrieving a new
   remote post itself requires connectivity. Verify no cloud inference/uploads.
7. Preserve package/key/data and inspect permissions. Existing 44 JS and eight
   native unit tests must pass with new resolver, speech, merge and UI coverage.
   After implementation, set package.json/package-lock.json/versionName to
   0.1.8 and versionCode to 9, then build using the existing signing WorkPath.
8. Record actual phone statuses/error codes, observed model sizes, accuracy on
   real speech and music-heavy examples, elapsed time/real-time factor, resource
   behavior and APK size. Update README/BUILD-STATUS with verified vs unverified
   behavior. Keep media/transcripts local and diagnostic exports explicit.

## Owner Decisions, November 18, 2026

These amend the sequencing above. The owner chose each one explicitly after the
access gate and the S26+ speech diagnostic were reported.

- **Android audio access is approved for file-only transcription.** On the S26+
  the alpha SDK returns `ERROR_TYPE_INSUFFICIENT_PERMISSION` even for
  `AudioSource.fromFile`, although its documentation lists the permission only
  for the microphone; the AAR itself declares nothing. Reelcipe therefore
  declares RECORD_AUDIO and asks for it once, with on-screen text stating that no
  microphone recording is used. There is no `fromMic()` or `AudioRecord` code,
  audio and transcripts stay in private app storage, and nothing is uploaded.
  The "No microphone capture or RECORD_AUDIO" rule is replaced by this narrower
  one: no microphone capture, and audio access only for the post's own file.
- **The pipeline may be built before every platform proves media access.** Only
  the creator-offered download file is used (`downloadAddr` in the post's own
  page data). A playback address alone is never treated as permission, and a
  disabled creator download ends that path. Instagram and Facebook keep whatever
  caption or summary text is publicly available and report audio as unavailable;
  their audio is never simulated, proxied or captured from playback.
- **Acceptance stays open until a real shared-link import passes on the S26+.**
  Passing unit tests, a successful compile, a saved-file transcript or the
  isolated speech diagnostic never count as that proof. Caption-only and
  slideshow imports must keep working throughout.
- **Speech setup is a separate, explicit consent.** The speech model is never
  downloaded automatically, and recipe-AI readiness does not imply speech
  readiness. The Phone AI dialog shows both engines (Advanced and Basic)
  independently and offers its own download button.

Implementation status for this build: 0.1.8 / versionCode 9. Bounded media
retrieval, the Kotlin speech adapter, staged import, transcript merge with
conflict flags and the consent UI are implemented; real shared-link acceptance
remains pending on the device.
