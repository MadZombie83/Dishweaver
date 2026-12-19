/**
 * A Facebook reel's public crawler page puts its view counts in front of the caption and the
 * page name behind it. Its description is cut short, so the longest candidate is the caption.
 */
export function facebookPostCaption(candidates: readonly string[]): { caption: string; creator: string } {
  const counts = /^(?:\s*[\d.,]+\s*[KMB]?\s+(?:views?|reactions?|comments?|shares?)\s*(?:[\u00b7|]\s*)?)+/i;
  let caption = "";
  for (const candidate of candidates) {
    const text = candidate.replace(counts, "").replace(/(?:\.{3}|\u2026)\s*$/, "").trim();
    if (text.length > caption.length) caption = text;
  }
  let creator = "";
  const split = caption.lastIndexOf(" | ");
  if (split > 0) {
    const name = caption.slice(split + 3).trim();
    const body = caption.slice(0, split).trim();
    if (name && name.length <= 80 && !name.includes("\n") && body.length > name.length) { caption = body; creator = name; }
  }
  return { caption, creator };
}

/** The reel's public embed page offers the same video file it plays, for on-device reading. */
export function facebookDownloadFromHtml(html: string): { url: string } | null {
  if (!html || html.length > 2000000) return null;
  const match = html.match(/"sd_src":"(https:[^"]+)"/) || html.match(/"hd_src":"(https:[^"]+)"/);
  if (!match) return null;
  try {
    const url = new URL(match[1].replace(/\\\//g, "/").replace(/\\u0025/gi, "%"));
    if (url.protocol !== "https:" || url.username || url.password || url.port || !/(?:^|\.)fbcdn\.net$/i.test(url.hostname)) return null;
    return { url: url.toString() };
  } catch { return null; }
}
