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

/**
 * Returns the post's creator-offered download file only. A playback address is never used:
 * TikTok includes downloadAddr only when the creator has enabled downloads for the post.
 */
export function publicTikTokDownload(value: unknown, sourceUrl: string): { url: string; durationMs?: number } | null {
  const item = postItem(value);
  if (!item || item.privateItem || item.forFriend || item.isProhibited || item.takeDown) return null;
  const expected = new URL(sourceUrl).pathname.match(/\/(?:video|photo)\/(\d+)/)?.[1];
  if (typeof item.id !== "string" || !/^\d{10,25}$/.test(item.id) || (expected && item.id !== expected)) return null;
  const video = object(item.video);
  const address = typeof video?.downloadAddr === "string" ? video.downloadAddr : "";
  if (!address || address.length > 2000) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (!mediaHosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`))) return null;
    // The page states the post's length in seconds; carrying it lets the caller refuse
    // a long post before spending its bandwidth (this offer can be hundreds of MB).
    const seconds = video?.duration;
    const durationMs = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? Math.round(seconds * 1000) : 0;
    return durationMs ? { url: url.toString(), durationMs } : { url: url.toString() };
  } catch { return null; }
}

export function publicTikTokCaption(value: unknown, sourceUrl: string): { text: string; creator: string } | null {
  const item = postItem(value);
  if (!item || item.privateItem || item.forFriend || item.isProhibited || item.takeDown) return null;
  if (typeof item.id !== "string" || !/^\d{10,25}$/.test(item.id) || typeof item.desc !== "string") return null;
  const expected = new URL(sourceUrl).pathname.match(/\/(?:video|photo)\/(\d+)/)?.[1];
  if (expected && item.id !== expected) return null;
  const author = object(item.author);
  return { text: item.desc.slice(0, 24000), creator: typeof author?.uniqueId === "string" ? author.uniqueId.slice(0, 180) : "" };
}
