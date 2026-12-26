# TikTok shared-link failure — November 18, 2026

> Historical reproduction note from 0.1.8 / code 9. It does not describe the current Android app. See [README.md](../README.md) and [SUPPORT.md](../SUPPORT.md) for current behavior.

Downloading Nano cannot resolve an HTTP 403 or make unavailable media accessible.
For model downloads and the separate recipe-analysis opt-in, see
[Phone AI setup](PHONE-AI-SETUP.md).

User-reported link: https://www.tiktok.com/t/ZPNRdMhkS/

The user is testing the latest build. The current local source and build record
are 0.1.8 / code 9; the screenshots do not independently show the installed
version. Treat this as a real user failure, not a passing end-to-end import.

## Evidence

The review screenshot at 15:47 shows an Untitled recipe, no ingredients/steps,
and the literal warning:

> The post's media wasn't available (HTTP 403).

It also says the caption was read, not the video's audio, and Phone AI found no
recipe in that text. An earlier screenshot showed the cookbook and this link.

A read-only anonymous metadata probe on this PC returned public HTML HTTP 200,
a 42-character caption, no parsed ingredients/steps, and nonempty public download
and playback address fields. No media URL was printed and no video was downloaded
by that probe. Address-field presence does not prove that this phone's download
request will succeed, nor independently prove creator settings.

## What the current code establishes

- `createDraft` reads page/caption evidence, then the public player where needed,
  then attempts the offered download as an audio fallback.
- `LocalCookbookPlugin.transcribeMedia` checks source, runtime audio permission
  and SDK readiness before calling `SourceAudio.download`.
- `SourceAudio.download` emits the exact screenshot message for a non-200 media
  response. `SpeechBridge.transcribe` is called only after download succeeds.
- Thus this attempt reached media retrieval, received HTTP 403 and did not reach
  file transcription. The screenshot is not evidence of a playback timeout.
- The official player is intentionally configured with user-gesture playback.
  Audio retrieval runs independently of on-screen playback; waiting for that
  video to start would not resolve this HTTP rejection.

## Next investigation / acceptance

1. Reproduce this exact public link through the same native resolver/download
   path. Record sanitized stage, HTTP status, redirect count, elapsed time and
   destination hostname; never log signed URLs or cookies.
2. Verify canonical source association, whether the offered download is still
   valid when used, redirect handling, and the supported request context. Current
   HTTP requests send User-Agent and Accept but no source/referrer context.
   That is an observation, not a proven explanation of the 403.
3. Distinguish an expired offered URL from a persistent access refusal. A bounded
   fresh lookup may be evaluated where permitted; do not borrow login cookies,
   bypass access controls, switch to a playback-only source or loop on refusals.
4. Keep available text and show a clear media-download failure. Do not describe
   this as AI failing to understand the actual video or as successful transcription.
5. Verify a real shared-link import on the S26+ after any fix. Synthetic speech,
   caption tests, compilation and a longer wait do not establish that this media
   request works. Mark the test partial/blocked while the request is refused.

Separately, the current public reader starts its 15-second caption/slide wait
before `onPageFinished` and has a 30-second total video-reader timeout. Late
loading can consume that wait budget. Investigate readiness-based timing with
a delayed-load regression, but do not claim it explains or fixes this 403.

This note changes no application code and produces no new APK. The cause of the
server refusal is not established by the screenshot alone.

## Findings — November 18, 2026, evening

Read-only probes from this PC. No signed URLs, query values or cookies are
recorded here; no account, session or login context was used.

**Association.** The short link answers `301` and resolves to
`/@us_easyrecipes_cook/video/7702313703869369630`. The page data under
`webapp.reflow.video.detail` carries the same item id, a 42-character caption,
and a `downloadAddr` that differs from `playAddr` on the same TikTok CDN host.
The reported link is therefore canonically resolved, and the offered download
exists at request time.

**Refusal.** A direct GET of that offered download returns HTTP 403 with a
519-byte CDN `Access Denied` document. That happened for every tested request
shape, on two independent client stacks:

| Request | Result |
| --- | --- |
| App shape: WebView User-Agent + `Accept: video/*,audio/*` | 403 |
| + `Referer: https://www.tiktok.com/` | 403 |
| + the exact post URL as `Referer` | 403 |
| + `Origin` and `Sec-Fetch-Dest/Mode/Site` | 403 |
| Desktop User-Agent, `Accept: */*` | 403 |
| No headers at all | 403 |
| `Range: bytes=0-1023` | 403 |
| Same URL retried seconds later | 403 |
| `curl`/Schannel (separate TLS and HTTP stack) | 403 |
| Second post (`@itsqcp/video/7592662145909722382`) | 403 |

The signatures were fresh (`expire` roughly 48 hours in the future), so this is
not an expired offer, and it is not specific to the reported post.

**The gate.** The same URL returns `206` only when the request also carries the
anonymous cookies the public page sets (`tt_csrf_token`, `ttwid`,
`tt_chain_token`, `msToken`) together with a `Referer`. That is page session
state carried into the media request: a CDN hotlink/session gate, not a creator
download setting. Reusing it was initially not implemented, both because it works around an access
gate the brief forbids circumventing and because the post that failed is out of
bounds anyway (below). The owner reviewed that evidence and authorized this exact
route on November 18, 2026 - the anonymous session the public page issues, no
account and no login - which is what 0.1.11 implements.

**Size and length.** The reported post is `1971` s (32:51) and its offered file
is `357,585,980` bytes — past both the five-minute and 40 MB limits, so even a
permitted download could not be transcribed as designed. The 58-second
`@itsqcp` candidate is `13,345,200` bytes and within both limits, but its direct
fetch is refused in exactly the same way.

**Conclusion.** The 403 is a persistent CDN refusal, not a bug in the header
shape, redirect handling, expiry check or the screenshot's reading of events.
Caption and slide text are the only public evidence this app can obtain; audio
for TikTok posts cannot currently be retrieved without session state the app
must not borrow. The device acceptance test remains blocked, not passed.

## Changes made for 0.1.9 / code 10

- The post's stated duration now travels with the offered download, and a post
  longer than five minutes is refused before any media request. The reported
  32:51 link now says it is too long instead of producing a misleading HTTP 403.
- The download's post-id cross-check now uses the resolved URL, so a short `/t/`
  link can no longer associate an address from a different item.
- A 403 now reads as TikTok refusing the download, and says the caption and
  slides were still used, instead of "media wasn't available".
- The public reader starts its 15-second caption budget and its 30-second total
  budget when the player page finishes loading, not when navigation starts.

Not verified on the phone: `adb devices -l` was empty throughout, so 0.1.9 could
not be installed and no shared-link import has been run on the S26+.

## Changes made for 0.1.10 / code 11

- The owner set the audio bound to ten minutes: the pre-fetch check, the native
  duration constant and the speech timeout now agree on 600 s, with a 150 MB file
  bound and a 360 s download deadline.
- Imports can now name a recipe window. Start and end (`0:45`, `2:30`, or bare
  seconds) are validated against the post's stated duration, only that span of the
  audio track is copied out without re-encoding, and only that span is read.
- A video holding several recipes is no longer merged. Finalized speech segments
  keep their start times, phone AI proposes recipe boundaries, a spoken-cue
  detector is the fallback, and each detected recipe becomes a draft from its own
  window with the caption left out, so recipes cannot mix.

This does not unlock the reported link. Its offered file is 357,585,980 bytes
(over the 150 MB bound) and the CDN still refuses it with 403, so no start or end
value makes that audio retrievable. The honest path for this post remains the
caption and any slides. The phone test for 0.1.10 is blocked, not passed.

## Changes made for 0.1.11 / code 12

Owner-authorized: the media request now carries the anonymous session that the
public post page itself hands to any visitor, with that post as the referrer.

**Newly reported link** (`https://www.tiktok.com/t/ZTPmakuWd/`, resolving to
`/@tay_hoop/video/7709269937243606303`). The page returns HTTP 200, states a
162 s duration, and offers a download address - so the creator allows downloads
and the app was picking the right field. Probes from this PC, none of which
record a signed address or a cookie value:

| Request | Result |
| --- | --- |
| App shape: WebView UA + `Accept: video/*,audio/*` | 403 |
| No headers at all | 403 |
| `Range: bytes=0-1023`, app shape | 403 |
| `playAddr`, same shape | 403 |
| `downloadAddr` + that page's own cookies + post referrer | **206**, `video/mp4` |

So the refusal was never about the request shape, the UA, the redirect handling
or the post itself: it was the missing page session, and this post has the same
gate as the earlier one.

**What the app now sends.** `SourceAudio.pageSession` reads this app's own WebView
cookie jar for `https://www.tiktok.com` - the session created when the app opened
that same public post in `PublicPostActivity`. If the jar is empty, one bounded
(15 s, 4 hops, tiktok hosts only) public page fetch collects just the
`name=value` pair from each `Set-Cookie`. `cleanCookies` drops attributes,
control characters, nameless/valueless pairs and non-ASCII, and caps the header
at 4096 bytes. `referer` sends the canonical post page, or TikTok's public origin
for anything that is not a resolved post. On a 403 the download retries once with
a freshly fetched session before the refusal is reported, so a stale stored
session is not mistaken for a block.

**Not changed.** Host allowlist, HTTPS-only and port checks, redirect validation,
the 150 MB byte bound, the 360 s deadline, the private cache file, deletion after
use, and the silence about signed addresses and cookies. No account, login, or
other person's session is used or stored.

**Unverified.** No phone was on ADB, so the device path - a populated WebView
jar, the refresh-on-403 retry, and the actual transcription - has not been run.
If TikTok tightens the gate again the import will say so and keep the caption and
slides, exactly as 0.1.9-0.1.10 did.
