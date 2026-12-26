# Shared-link access gate — November 18, 2026

> Historical research note from the 0.1.x series. It does not describe the current Android app. See [README.md](../README.md) for the current 0.2.14 preview.

For current model downloads and enablement, use [Phone AI setup](PHONE-AI-SETUP.md).
Downloading Nano does not remove a media-access blocker. The speech results below
do not establish Nano Prompt readiness.

Automatic imports remain the approved objective. At the time of this probe the gate
was **not passed** and the app was 0.1.7 / code 8. The TikTok half changed in
0.1.11 / code 12 after the owner authorized the page-session route; see
*Legal and access posture* at the end of this file and `TIKTOK-403-REPRO.md`.

## Observed on this PC

These are anonymous HTTPS metadata checks, not successful phone imports. No
cookies, sign-in, private API, media download or speech inference was used.
HTML was parsed in an inert DOM fixture with all external browser requests
blocked. Signed media addresses and entire source pages were not logged.

| Sample | Available evidence in this test | Missing evidence / status |
| --- | --- | --- |
| Facebook `reel/1086847237377266` | Public page HTTP 200; 136-character description. Documented tokenless video oEmbed HTTP 200 returns embed HTML. | Page parser found no ingredients or steps. Embed had no caption or direct media source. No permitted automatic audio path established. **Partial metadata; audio blocked at access gate.** |
| Instagram `reel/DUMTpkqE5Mw/` | Public page HTTP 200; 213-character description. Documented tokenless Instagram oEmbed HTTP 200 returns embed HTML. | Description yielded one candidate ingredient and no steps; not a complete recipe. Embed contained no caption or direct media source. No permitted automatic audio path established. **Partial metadata; audio blocked at access gate.** |
| TikTok `t/ZTyxLCtYW/` | Public caption 1,380 characters; current parser found 12 ingredients and 14 steps. Existing official-player slideshow reader remains in production. | This is text extraction, not verified recipe completeness or speech. A public download-address field exists, but explicit creator download permission was not established by this probe. **Caption available; automatic audio unresolved.** |
| TikTok `t/ZPL8dQwVg/` | Public caption 673 characters; parser grouped one ingredient and four steps. Public playback-address field exists. | No download-address field found. Playback availability is not proof that creator downloads are allowed. **Caption partial; automatic audio unresolved.** |

Other supplied TikTok examples were not rerun in this gate. The accidental
acrobatic-performance link is not a cooking acceptance test. Previous slideshow
successes and the user's phone observations remain useful baseline evidence,
but cannot be presented as this new speech feature passing.

## Mechanisms checked

- Meta public HTML: existing limited page-text retrieval, no session/cookies.
- Meta documented `graph.facebook.com/v27.0/oembed_video` and
  `instagram_oembed`, with the selected post URL and `omitscript=true`.
  Responses were HTTP 200 and included `html`, provider information, type,
  version and width. This exposes an embed, not raw/decoded audio. No benefit
  from adding an oEmbed call to the production importer was demonstrated.
- TikTok public hydration: existing `publicTikTokCaption` parser and source-ID
  checks; existing official `player/v1/{post_id}` for caption/slide reading.
  Playback/download field presence was logged only as a boolean. No CDN URL
  was fetched. Do not add a downloader based solely on a playback address.
- The documented TikTok and Facebook player controls reviewed expose playback
  controls, not an audio-file/decoded-audio interface for this speech SDK.

This is a scoped finding from the checked responses and documentation, not a
claim that every other permitted access mechanism is impossible. A verified
creator-authorized download or another documented source may change the result.
Do not bypass a disabled download setting or a sign-in wall to make a demo pass.

Primary references checked:

- [Meta oEmbed Post reference](https://developers.facebook.com/docs/graph-api/reference/oembed-post/)
- [Instagram oEmbed reference](https://developers.facebook.com/docs/graph-api/reference/instagram-oembed/)
- [Facebook embedded-player API](https://developers.facebook.com/docs/plugins/embedded-video-player/api)
- [TikTok player API](https://developers.tiktok.com/docs/en/embed-player)
- [TikTok download controls](https://support.tiktok.com/en/using-tiktok/exploring-videos/video-downloads)

## Legal and access posture (0.1.11)

What the app deliberately does **not** do, verified in this source tree:

- No sign-in, account, API key or token of any kind, and no reuse of another
  person's cookies or session. The only cookie value ever sent is the anonymous
  session the public post page issued to this app's own WebView (or to one
  bounded public page fetch), read at request time and never stored separately.
- No creator-setting override: the media field used is `downloadAddr`, which
  TikTok populates only when the creator has enabled downloads. `playAddr` is not
  read anywhere, and a playback address is never substituted for a download.
- No bypass of a sign-in wall, paywall or disabled download setting, and no
  private-API call. If a post offers no download address, no media request is made.
- No TLS or certificate weakening: there is no `TrustManager`,
  `HostnameVerifier`, `ALLOW_ALL` or custom SSL socket factory in the Android
  sources. Addresses must be HTTPS, on an allowlisted TikTok CDN host, with no
  user info and no non-standard port, and every redirect is re-checked.
- No scale: one transcription runs at a time, bounded by a 150 MB byte limit, a
  360 s download deadline, a ten-minute audio limit and a bounded speech timeout.
  The downloaded file lives in private cache and is deleted after use.
- No republishing: transcripts stay in the owner's local SQLite cookbook with the
  creator's source URL attached. Nothing is uploaded anywhere.

The honest caveat: satisfying TikTok's CDN session gate is the same request a
browser makes when it plays a file the creator offered, but automated access is
restricted by TikTok's terms of service in some readings. That is a contract
matter rather than a computer-misuse one - the request is authorized by the
session the site itself issued for a public, download-enabled post - yet a
platform can treat it as unwanted access and block or throttle it at any time.
If zero terms-of-service exposure is the priority, the fallback is unchanged and
already built: save the video where the creator allows it, then
`Choose saved video`, or use the caption and screenshots.

## Speech SDK compatibility

The official Google Maven AAR for
`com.google.mlkit:genai-speech-recognition:1.0.0-alpha2` was fetched and inspected
with `javap`. Its actual binary uses a Kotlin Continuation for `checkStatus`,
`stopRecognition` and `warmup`; recognition and download return Kotlin Flow.
Do not copy the simplified Java documentation signature as a synchronous call,
or assume the older callback reference supplies a Java overload in this AAR.

The published POM resolves `genai-common:1.0.0-beta5`, Kotlin 2.4.0 and coroutines
1.11.0. A separate diagnostic compiles with Kotlin Gradle plugin 2.4.0, AGP
8.13.0, Gradle 8.14.3 and this PC's JDK 21 / SDK 36. Production remains Java
with `genai-prompt:1.0.0-beta4`. Before integrating speech, resolve and test both
SDKs together; this separate build does not establish Prompt API compatibility.
Gradle emitted future-version deprecation warnings, not build failures.

`preferredMode` is a requested mode, not an observed model identifier. The alpha2
public result classes inspected expose text, audio levels, completion and errors,
but no executed-model identity. Keep that limitation in device reports rather
than declaring Advanced/Gemini inference from a selected radio button.

See [tools/speech-probe/README.md](../tools/speech-probe/README.md) for the phone
diagnostic and its exact scope. The S26+ was subsequently connected: Advanced
downloaded with user approval (SDK total 60,313,253 bytes), then both preferences
reported AVAILABLE. Both file tests in the no-permission APK failed with
`ERROR_TYPE_INSUFFICIENT_PERMISSION`. A separate diagnostic also failed before
the owner granted Android audio permission for this session, then both requested
modes completed synthetic-file recognition, including with no active network.
Silence produced no invented words. See `tools/speech-probe/GALAXY-RESULTS.md`.
Real-video accuracy and automatic shared-link transcription remain unproven.

The isolated diagnostic was installed and cold-launched in a temporary read-only
API 37 emulator: both requested modes independently returned `UNAVAILABLE (0)`.
This checks startup/status error handling, not S26 support or transcription.

## Next Freebuff work

Work only in the canonical `outputs/reelcipe-android` project. Do not restore
the failed Facebook video-OCR prototype from scratch files. Preserve TikTok.

1. Use the recorded S26+ speech/silence/offline results. Settle the observed
   Android audio-permission requirement before production integration: the
   approved brief currently excludes RECORD_AUDIO, and the owner's temporary
   diagnostic grant is not production consent. These tests validate the engine
   path only, not social source access or real-recipe accuracy.
2. Establish a permitted automatic media path for an audio-dependent selected
   post. The Facebook and Instagram samples remain access blockers from the
   tested mechanisms. Report the exact blocker before large import UI changes.
3. Once access works, follow `TRANSCRIPTION-BRIEF.md`: native coroutine adapter,
   bounded media handling, evidence-aware merge, lifecycle/cancel/status behavior,
   then real shared-link acceptance tests. Do not mark a saved-file test or a
   successful diagnostic as completion, or bump the release early.
### RECORD_AUDIO evidence, settled as far as this SDK allows

Checked on November 18, 2026 to close the open question before any production
change:

- Google's published `AudioSource` reference attaches RECORD_AUDIO only to
  `fromMic()`. `fromFile()` and `fromUri()` are documented as ONE_SHOT file
  input with no permission requirement, and the current guide (updated
  November 14, 2026) repeats that.
- The `genai-speech-recognition-1.0.0-alpha2` AAR does not declare RECORD_AUDIO
  in its own manifest. It declares only INTERNET and ACCESS_NETWORK_STATE and
  queries `com.google.android.tts`, so adding the dependency does not silently
  add the permission to Reelcipe.
- On the S26+ (SM-S947U, Android 17 / API 37), file-only ONE_SHOT recognition
  still returned `ERROR_TYPE_INSUFFICIENT_PERMISSION` until the calling app held
  RECORD_AUDIO, in both preferences, with the Advanced model already AVAILABLE.
  That is an undocumented runtime requirement on this SDK/service/device
  combination, not a documented API contract.
- Google Maven lists nothing newer than `1.0.0-alpha2` (metadata updated
  October 26, 2026), so there is no fixed alpha to move to.

Consequence: production speech integration needs an explicit manifest
permission, a runtime request and a matching amendment to `TRANSCRIPTION-BRIEF.md`,
or a different local engine. The diagnostic's temporary grant is not consent.
The production app is unchanged at 0.1.7 / code 8.
## Page-data change and implementation status (November 18, 2026)

- TikTok now serves the checked posts' data under `webapp.reflow.video.detail`;
  the legacy `webapp.video-detail` scope is absent. Both scopes are read now.
  Without that fix the caption silently fell back to `og:description` and no
  download address was ever found.
- With the reflow scope read, both supplied cooking posts do offer a
  `downloadAddr` (creator downloads enabled) and run 28 s and 60 s. Their captions
  already contain ingredients and steps, so audio is correctly skipped for them
  rather than replacing a complete caption with speech.
- `https://www.tiktok.com/@itsqcp/video/7592662145909722382` ("Pasta
  All'Assassina", 58 s) has a 22-character teaser caption and offers a download
  address. It is the intended audio-dependent acceptance case. The import has not
  been run on the phone: the device disconnected before installation.
- Instagram and Facebook are unchanged: public page text is kept, audio is
  reported unavailable, and nothing is captured from playback or a sign-in wall.

## TikTok media CDN gate (November 18, 2026)

Read-only probes of the reported link `https://www.tiktok.com/t/ZPNRdMhkS/`
(resolves to `@us_easyrecipes_cook/video/7702313703869369630`):

- The offered `downloadAddr` answers HTTP 403 (`Access Denied`, 519 bytes) to
  app-shape headers, origin and exact-post `Referer`, `Origin`/`Sec-Fetch-*`,
  desktop and Android user agents, no headers, `Range`, an immediate retry, and
  a separate `curl` stack. A second post is refused the same way, and the signed
  expiry is about 48 hours in the future, so this is neither stale nor specific
  to one post.
- The same address answers 206 only with the anonymous cookies the public page
  sets (`tt_csrf_token`, `ttwid`, `tt_chain_token`, `msToken`) plus a `Referer`.
  That is the CDN's session/hotlink gate. Carrying page session state into the
  media request is an access control the brief forbids working around, so it is
  not implemented in the app.
- The reported post is 1971 s (32:51) and 357,585,980 bytes, past the five-minute
  and 40 MB limits. The 58-second `@itsqcp` candidate is 13,345,200 bytes and
  within both, but is refused in the same way.

Consequence: TikTok audio is not obtainable through a public unauthenticated
request today, so caption and slide text remain the only automatic evidence for
TikTok. 0.1.9 refuses over-long posts before fetching, names a 403 honestly and
keeps the text; the device acceptance test remains blocked, not passed.
