import { extractCaption, findStructuredRecipe, structuredSteps, draftFromPostParts, draftsFromSlides } from "./extract";
import { facebookDownloadFromHtml, facebookPostCaption } from "./facebook";
import { parseRecipeUrl, parseVideoUrl, safeImageUrl } from "./platforms";
import { pageDrafts } from "./website";
import { readCoverChoices, type Draft, type PostRead } from "./recipe";
import { coverFromPost } from "./cover-photo";
import { draftFromImageText, draftsFromImages } from "./image-import";
export { draftFromImageText, draftsFromImages };
import { LocalCookbook, native } from "./local-store";
import { publicTikTokCaption, publicTikTokSlides } from "./tiktok";
import { analyzeIncompleteDraft } from "./on-device-ai";
import { readSourceAudio, tikTokDownloadFromHtml, type ImportStage } from "./source-media";
import { mediaRefusedWarning } from "./recipe-warnings";
import { mergeVideoEvidence, type VideoEvidence, type VideoFrameText } from "./video-evidence";

/** A social or video page's own text; website pages are read by pageDrafts instead. */
export function draftFromHtml(html: string, url: string): Draft {
  const source = parseRecipeUrl(url);
  if (html.length > 2000000) throw new Error("That video page is too large. Paste the creator's recipe text instead.");
  const document = new DOMParser().parseFromString(html, "text/html");
  const meta = (property: string) => document.querySelector(`meta[property="${property}"], meta[name="${property}"]`)?.getAttribute("content") || "";
  const photo = safeImageUrl(meta("og:image"));
  // Facebook refuses an ordinary browser user-agent, so its public crawler page is read instead.
  if (source.platform === "Facebook") {
    const { caption, creator } = facebookPostCaption([meta("og:title"), meta("twitter:title"), document.title, meta("og:description"), meta("description"), meta("twitter:description")]);
    const draft = extractCaption(caption, { sourceUrl: source.url, platform: source.platform, creator, image: photo });
    draft.warnings = [...(draft.warnings || []), "Read from the post's public caption. Check the original recipe."];
    return draft;
  }
  if (source.platform === "TikTok") {
    const json = document.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__[type="application/json"]')?.textContent;
    try {
      const caption = json ? publicTikTokCaption(JSON.parse(json), source.url) : null;
      if (caption?.text.trim()) {
        const draft = extractCaption(caption.text, { sourceUrl: source.url, platform: source.platform, creator: caption.creator, image: photo });
        draft.warnings = [...(draft.warnings || []), "Read from the creator's public caption, not the video's audio. Check the original recipe."];
        if (/\/photo\//.test(source.url) && (!draft.ingredients.length || !draft.steps.length)) draft.warnings.push("This is a photo slideshow. The recipe may be printed inside the photos. Choose a saved recipe image or screenshot to read its text.");
        return draft;
      }
    } catch { /* Page data is untrusted JSON, not executable code. */ }
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = findStructuredRecipe(JSON.parse(script.textContent || ""));
      if (data && Array.isArray(data.recipeIngredient)) {
        const ingredients = data.recipeIngredient.filter(value => typeof value === "string") as string[];
        const steps = structuredSteps(data.recipeInstructions);
        return extractCaption(`${typeof data.name === "string" ? data.name : "Recipe"}\nIngredients\n${ingredients.join("\n")}\nInstructions\n${steps.join("\n")}`, { sourceUrl: source.url, platform: source.platform, image: photo });
      }
    } catch { /* Ignore malformed structured metadata, never execute page scripts. */ }
  }
  const title = meta("og:title") || meta("twitter:title") || document.title;
  const caption = meta("og:description") || meta("description") || meta("twitter:description");
  const draft = extractCaption(caption, { title, sourceUrl: source.url, platform: source.platform, image: photo });
  draft.warnings = [...(draft.warnings || []), "Only publicly available page text was read, not the video's audio. Check the original recipe."];
  if (source.platform === "TikTok" && /\/photo\//.test(source.url) && (!draft.ingredients.length || !draft.steps.length)) draft.warnings.push("This is a photo slideshow. The recipe may be printed inside the photos. Choose a saved recipe image or screenshot to read its text.");
  return draft;
}
/** The slide image addresses a TikTok photo post publishes in its page data. */
export function tikTokSlidesFromHtml(html: string, url: string): string[] {
  if (!html || html.length > 2000000 || typeof DOMParser !== "function") return [];
  const document = new DOMParser().parseFromString(html, "text/html");
  const json = document.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__[type="application/json"]')?.textContent;
  try { return json ? publicTikTokSlides(JSON.parse(json), url) : []; } catch { return []; }
}
export async function createDraft(url: string, text: string, onStage?: (stage: ImportStage) => void): Promise<Draft[]> {
  const source = url.trim() ? parseRecipeUrl(url.trim()) : undefined;
  if (text.trim()) return [await analyzeIncompleteDraft(extractCaption(text, source ? { sourceUrl: source.url, platform: source.platform } : {}))];
  if (!source) throw new Error("Add recipe text, a recipe link, or an individual video link.");
  if (!native) return [{ ...extractCaption("", { sourceUrl: source.url, platform: source.platform }), warnings: ["Link import is available in the Android app. Paste the recipe text here."] }];
  onStage?.(source.site ? "page" : "opening");
  let drafts: Draft[];
  let download: { url: string; durationMs?: number } | null = null;
  let photoSlides: string[] = [];
  try {
    const page = await LocalCookbook.fetchSource({ url: source.url });
    onStage?.(source.site ? "preparing" : "caption");
    // A website is read once: every recipe it publishes, in page order (a roundup lists several).
    drafts = source.site
      ? pageDrafts(page.html, { ...source, url: page.finalUrl || source.url })
      : [draftFromHtml(page.html, page.finalUrl)];
    // Only the creator-offered download file is considered; a playback address is never used.
    // The resolved address matters: a short /t/ link carries no post id to cross-check against.
    if (source.platform === "TikTok") download = tikTokDownloadFromHtml(page.html, page.finalUrl || source.url);
    if (source.platform === "TikTok" && drafts[0] && /\/photo\//.test(drafts[0].sourceUrl)) photoSlides = tikTokSlidesFromHtml(page.html, drafts[0].sourceUrl);
    // A reel keeps its method in the audio, not the caption. Its public embed page offers the
    // same file it plays, so the existing on-device speech and frame-text pass can read it.
    if (source.platform === "Facebook") {
      try {
        // The canonical reel address is already resolved and free of share/tracking queries.
        const embed = await LocalCookbook.fetchSource({ url: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(drafts[0].sourceUrl || source.url)}&show_text=false` });
        download = facebookDownloadFromHtml(embed.html);
      } catch { /* The caption is still useful when the embed isn't offered. */ }
    }
  } catch {
    drafts = [{ ...extractCaption("", { sourceUrl: source.url, platform: source.platform }), warnings: [source.site ? "That page couldn't be read. It may be offline, blocking readers, or behind a login. Paste the recipe text instead." : "This platform didn't provide accessible recipe text. Paste the creator's caption, or choose a saved recipe image or video to read its on-screen text."] }];
  }
  // A collection page links to recipes but publishes none of its own; an empty form would be junk.
  if (!drafts.length) throw new Error("That page doesn't publish a recipe. If it links to recipes, open one and import that link.");
  const first = drafts[0];
  if (canReadPublicPost(first.sourceUrl) && (/\/photo\//.test(first.sourceUrl) || !first.ingredients.length || !first.steps.length)) {
    const photo = /\/photo\//.test(first.sourceUrl);
    const complete = !!(first.ingredients.length && first.steps.length);
    const usable = (value: Draft[] | null, recipeOnly = false): value is Draft[] => !!value?.length
      && value.some(draft => draft.ingredients.length || draft.steps.length || (!recipeOnly && draft.title !== "Untitled recipe"))
      && (!complete || value.some(draft => draft.ingredients.length && draft.steps.length));
    let result: Draft[] | null = null;
    // A photo post's slides are public images in the page data. Reading them on the phone
    // works even when TikTok's embedded player shows its app card instead of the post.
    if (photo && photoSlides.length) {
      try {
        onStage?.("slides");
        const images = await LocalCookbook.readPostImages({ urls: photoSlides });
        const slides = Array.isArray(images?.slides) ? images.slides : [];
        if (slides.length) {
          const direct = draftsFromPublicPostResult({ sourceUrl: first.sourceUrl, method: "caption", text: first.sourceText, slides, slidesComplete: images.slidesComplete });
          // Skip the player only when slide OCR found recipe text; a title or caption alone can miss the cards.
          if (usable(direct, true)) result = direct;
        }
      } catch { /* The public player below is the fallback. */ }
    }
    if (!usable(result)) {
      try {
        onStage?.("slides");
        result = await readPublicPost(first.sourceUrl, true, first.sourceText);
      } catch { first.warnings = [...(first.warnings || []), "Automatic post reading was unavailable. Try a saved recipe image or caption."]; }
    }
    if (usable(result)) drafts = result;
  }
  // Audio is the last evidence source, used only when the caption and slides still lack a recipe.
  if (download && drafts.length === 1 && (!drafts[0].ingredients.length || !drafts[0].steps.length)) {
    const audio = await readSourceAudio(drafts[0], download, onStage);
    // The offered address stays on the draft so a time range can be read later without refetching the page.
    if (audio.status === "transcribed" || audio.status === "partial" || audio.status === "extracted") drafts = audio.drafts;
    else if (audio.status === "permission") drafts = [{ ...(audio.draft || drafts[0]), audioPermission: true, audioUrl: download.url, audioDurationMs: download.durationMs }];
    else {
      const kept = audio.draft || drafts[0];
      drafts = [{ ...kept, audioUrl: download.url, audioDurationMs: download.durationMs, warnings: [...(kept.warnings || []), mediaRefusedWarning(audio.message, kept)] }];
    }
  }
  onStage?.("preparing");
  const prepared = drafts.length === 1 ? [await analyzeIncompleteDraft(drafts[0])] : drafts;
  // A picker gets the drafts first and downloads the chosen recipe's cover on selection.
  if (prepared.length > 1) return prepared;
  // The cover is downloaded once and kept on this phone, because the post's own image address expires.
  const cover = await coverFromPost(prepared[0].image);
  return prepared.map(draft => ({ ...draft, image: cover }));
}
export async function scanVideo(url: string): Promise<Draft | null> {
  if (url.trim()) parseRecipeUrl(url.trim());
  const result = await LocalCookbook.scanVideo();
  if (result.cancelled) return null;
  return analyzeIncompleteDraft(draftFromVideoText(result.text, url, result.covers || [], {
    videoFrames: result.videoFrames, videoTextIncomplete: result.videoTextIncomplete, videoTextMessage: result.videoTextMessage,
  }));
}
export function draftFromVideoText(text: string, url = "", covers: readonly unknown[] = [], evidence: VideoEvidence = {}): Draft {
  const source = url.trim() ? parseRecipeUrl(url.trim()) : undefined;
  const metadata = source ? { sourceUrl: source.url, platform: source.platform } : {};
  const frames: VideoFrameText[] = (Array.isArray(evidence.videoFrames) ? evidence.videoFrames : [])
    .filter(frame => frame && Number.isFinite(frame.startMs) && frame.startMs >= 0 && typeof frame.text === "string");
  // Each timed frame keeps its own headings, so an ingredients card cannot turn later captions into ingredients.
  const draft = frames.some(frame => frame.text.trim() || (typeof frame.enhanced === "string" && frame.enhanced.trim()))
    ? mergeVideoEvidence(extractCaption("", metadata), { ...evidence, videoFrames: frames })
    : extractCaption(text, metadata);
  const coverChoices = readCoverChoices(covers);
  if (coverChoices.length) { draft.coverChoices = coverChoices; draft.coverIndex = 0; draft.image = coverChoices[0]; }
  draft.method = "on-device video text recognition";
  draft.warnings = [...(draft.warnings || []), "Only sampled on-screen text was read. Speech and briefly shown details may be missing. Correct recognition errors before cooking."];
  return draft;
}
/**
 * Turns image-reader texts and covers into review drafts, for chosen images, a camera photo and
 * recovered activity results alike. A single image gets the whole caption/AI pass; a batch stays
 * as read. `photo` picks the message used when a camera photo holds no readable text.
 */
export async function draftsFromPhotoResult(texts: readonly string[], covers: readonly string[], url = "", photo = false): Promise<Draft[]> {
  let drafts: Draft[];
  try { drafts = draftsFromImages(texts, covers, url); }
  catch {
    throw new Error(photo
      ? "No readable text was found in that photo. Try again in good light, or choose an image instead."
      : "No readable text was found. Choose clearer recipe images or screenshots.");
  }
  return drafts.length === 1 ? [await analyzeIncompleteDraft(drafts[0])] : drafts;
}
export async function scanImages(url: string): Promise<Draft[]> {
  if (url.trim()) parseRecipeUrl(url.trim());
  const result = await LocalCookbook.scanImages();
  if (result.cancelled) return [];
  return draftsFromPhotoResult(result.texts || [], result.covers || [], url);
}
/** Takes one photo with the phone's camera, reads its printed recipe text and keeps a small cover. */
export async function captureImage(url: string): Promise<Draft[]> {
  if (url.trim()) parseRecipeUrl(url.trim());
  const result = await LocalCookbook.captureImage();
  if (result.cancelled) return [];
  return draftsFromPhotoResult(result.texts || [], result.covers || [], url, true);
}
export function canReadPublicPost(url: string): boolean {
  try {
    const source = parseVideoUrl(url);
    return source.platform === "TikTok" && /^\/@[A-Za-z0-9_.-]+\/(video|photo)\/\d{10,25}\/?$/.test(new URL(source.url).pathname);
  } catch { return false; }
}
export function draftFromPublicPostText(text: string, url: string, method: "caption" | "image", slideText = ""): Draft {
  if (!canReadPublicPost(url) || !["caption", "image"].includes(method)) throw new Error("The selected TikTok post couldn't be restored. Open its source link again.");
  const source = parseVideoUrl(url);
  const draft = method === "image" ? draftFromImageText(text, source.url) : draftFromPostParts(text, slideText, { sourceUrl: source.url, platform: source.platform });
  draft.creator = new URL(source.url).pathname.match(/^\/@([^/]+)/)?.[1] || "";
  if (method === "caption") {
    if (!slideText.trim()) draft.method = "public post caption";
  }
  return draft;
}
export function draftsFromPublicPostResult(result: PostRead): Draft[] {
  if (!canReadPublicPost(result.sourceUrl) || typeof result.text !== "string" || !["caption", "image"].includes(result.method)) throw new Error("The selected TikTok post couldn't be restored. Open its source link again.");
  if (result.method === "caption" && Array.isArray(result.slides) && result.slides.length && /\/photo\//.test(result.sourceUrl)) {
    const source = parseVideoUrl(result.sourceUrl);
    return draftsFromSlides(result.text, result.slides, { sourceUrl: source.url, platform: source.platform, creator: new URL(source.url).pathname.match(/^\/@([^/]+)/)?.[1] || "" }, result.slidesComplete === true);
  }
  return [draftFromPublicPostText(result.text, result.sourceUrl, result.method, typeof result.slideText === "string" ? result.slideText : "")];
}
export async function readPublicPost(url: string, automatic = false, caption = ""): Promise<Draft[] | null> {
  if (!canReadPublicPost(url)) throw new Error("Import the TikTok link first, or choose a saved recipe image.");
  const source = parseVideoUrl(url);
  const result = await LocalCookbook.readPublicPost({ sourceUrl: source.url, automatic, caption: caption.slice(0, 20000) });
  if (result.cancelled) return null;
  const drafts = draftsFromPublicPostResult({ ...result, sourceUrl: source.url });
  // Keep slideshow extraction unchanged, including its per-recipe source boundaries.
  return drafts.length === 1 && !result.slides?.length ? [await analyzeIncompleteDraft(drafts[0])] : drafts;
}
export function sharedInput(text: string) {
  const link = text.match(/https:\/\/[^\s<>]+/)?.[0]?.replace(/[),.!?]+$/, "") || "";
  if (link) parseRecipeUrl(link);
  let caption = link ? text.replace(link, "").trim() : text.trim();
  if (link && caption) {
    const draft = extractCaption(caption);
    if (!draft.ingredients.length && !draft.steps.length) caption = "";
  }
  return { link, caption };
}
