type RecordValue = Record<string, unknown>;
function object(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : undefined;
}

const mediaHosts = ["tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "tiktokv.com", "tiktokv.us", "ibytedtos.com", "byteoversea.com", "tiktok.com"];

/** TikTok serves either the legacy detail scope or the reflow one; both carry the same item. */
function postItem(value: unknown): RecordValue | undefined {
  const scope = object(object(value)?.__DEFAULT_SCOPE__);
  const detail = object(scope?.["webapp.video-detail"]) || object(scope?.["webapp.reflow.video.detail"]);
  return object(object(detail?.itemInfo)?.itemStruct);
}

function tiktokMediaUrl(input: unknown): string {
  if (typeof input !== "string" || input.length > 2000) return "";
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    const host = url.hostname.toLowerCase();
    if (!mediaHosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`))) return "";
    return url.toString();
  } catch { return ""; }
}

/** A public post item whose id belongs to this link; photo links must name a photo post. */
function publicItem(value: unknown, sourceUrl: string, kind: "photo" | "any"): RecordValue | undefined {
  const item = postItem(value);
  if (!item || item.privateItem || item.forFriend || item.isProhibited || item.takeDown) return undefined;
  let expected = "";
  try { expected = new URL(sourceUrl).pathname.match(kind === "photo" ? /\/photo\/(\d+)/ : /\/(?:video|photo)\/(\d+)/)?.[1] || ""; } catch { return undefined; }
  if (kind === "photo" && !expected) return undefined;
  if (typeof item.id !== "string" || !/^\d{10,25}$/.test(item.id) || (expected && item.id !== expected)) return undefined;
  return item;
}

/**
 * Returns the post's creator-offered download file only. A playback address is never used:
 * TikTok includes downloadAddr only when the creator has enabled downloads for the post.
 */
export function publicTikTokDownload(value: unknown, sourceUrl: string): { url: string; durationMs?: number } | null {
  const item = publicItem(value, sourceUrl, "any");
  if (!item) return null;
  const video = object(item.video);
  const url = tiktokMediaUrl(video?.downloadAddr);
  if (!url) return null;
  // The page states the post's length in seconds; carrying it lets the caller refuse
  // a long post before spending its bandwidth (this offer can be hundreds of MB).
  const seconds = video?.duration;
  const durationMs = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? Math.round(seconds * 1000) : 0;
  return durationMs ? { url, durationMs } : { url };
}

/** Public slide images of a TikTok photo post, in carousel order. */
export function publicTikTokSlides(value: unknown, sourceUrl: string): string[] {
  const item = publicItem(value, sourceUrl, "photo");
  if (!item) return [];
  const images = object(item.imagePost)?.images;
  if (!Array.isArray(images)) return [];
  const urls: string[] = [];
  for (const entry of images.slice(0, 20)) {
    const list = object(object(entry)?.imageURL)?.urlList;
    if (!Array.isArray(list)) continue;
    for (const candidate of list) {
      const url = tiktokMediaUrl(candidate);
      if (url) { if (!urls.includes(url)) urls.push(url); break; }
    }
  }
  return urls;
}

export function publicTikTokCaption(value: unknown, sourceUrl: string): { text: string; creator: string } | null {
  const item = publicItem(value, sourceUrl, "any");
  if (!item || typeof item.desc !== "string") return null;
  const author = object(item.author);
  return { text: item.desc.slice(0, 24000), creator: typeof author?.uniqueId === "string" ? author.uniqueId.slice(0, 180) : "" };
}
