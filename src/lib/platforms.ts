import type { Recipe } from "./recipe";

export const platformHosts = new Set([
  "instagram.com", "www.instagram.com", "m.instagram.com",
  "tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com",
  "facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.watch",
]);

const privateHost = /^(?:localhost|.*\.(?:local|internal|lan|home|arpa))$/i;
const ipLiteral = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/** A site recipe is labelled with the site's own host, so it is never mistaken for a platform. */
export function isSitePlatform(platform: string): boolean {
  return platform !== "Text" && !["Instagram", "TikTok", "Facebook"].includes(platform);
}

export function parseVideoUrl(input: string): { url: string; platform: Recipe["platform"] } {
  if (input.length > 2000) throw new Error("Choose a video link under 2,000 characters.");
  let value: URL;
  try { value = new URL(input); } catch { throw new Error("Paste a valid Instagram, TikTok, or Facebook video link."); }
  if (value.protocol !== "https:" || value.username || value.password || value.port || !platformHosts.has(value.hostname)) {
    throw new Error("Use a secure video link from Instagram, TikTok, or Facebook.");
  }
  const host = value.hostname;
  const platform = host.includes("instagram") ? "Instagram" : host.includes("tiktok") ? "TikTok" : "Facebook";
  const isVideo = platform === "Instagram" ? /^\/(reel|reels|p)\/[^/]+\/?$/.test(value.pathname)
    : platform === "TikTok" ? /^\/@[^/]+\/(video|photo)\/\d+\/?$/.test(value.pathname) || /^\/t\/[^/]+\/?$/.test(value.pathname) || /^(vm|vt)\.tiktok\.com$/.test(host) && value.pathname.length > 1
    : host === "fb.watch" ? value.pathname.length > 1 : /^\/reel\/\d+\/?$/.test(value.pathname) || /^\/share\/(r|v)\/[^/]+\/?$/.test(value.pathname) || /^\/watch\/?$/.test(value.pathname) && !!value.searchParams.get("v") || /\/videos\/[^/]+\/?$/.test(value.pathname);
  if (!isVideo) throw new Error("That looks like a profile or page. Paste the link to an individual video or recipe photo post.");
  const videoId = platform === "Facebook" && /^\/watch\/?$/.test(value.pathname) ? value.searchParams.get("v") : null;
  value.search = ""; value.hash = "";
  if (videoId) value.searchParams.set("v", videoId);
  return { url: value.toString(), platform };
}

export type RecipeSource = { url: string; platform: string; site: boolean };

/**
 * A pasted link is either a social post or a recipe page on any public site.
 * Website links keep their own host as the label; nothing about the page is trusted beyond its address.
 */
export function parseRecipeUrl(input: string): RecipeSource {
  const raw = input.trim();
  if (raw.length > 2000) throw new Error("Choose a link under 2,000 characters.");
  let value: URL;
  try { value = new URL(raw); } catch { throw new Error("Paste a valid https link to a recipe page or a social post."); }
  if (value.protocol !== "https:" || value.username || value.password || (value.port && value.port !== "443")) {
    throw new Error("Use a secure https link to the recipe page.");
  }
  if (platformHosts.has(value.hostname)) {
    const social = parseVideoUrl(raw);
    return { url: social.url, platform: social.platform, site: false };
  }
  const host = value.hostname.toLowerCase();
  if (!host.includes(".") || host.includes(":") || ipLiteral.test(host) || privateHost.test(host)) {
    throw new Error("Use a public recipe page, not a device or private address.");
  }
  value.hash = "";
  return { url: value.toString(), platform: host.replace(/^www\./, "").slice(0, 80), site: true };
}

/** Two links point at the same page, ignoring a trailing slash, www., and campaign tags. */
export function sameRecipeUrl(a: string, b: string): boolean {
  const key = (value: string) => {
    try {
      const url = new URL(value.trim());
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      const path = url.pathname.replace(/\/+$/, "");
      for (const name of Array.from(url.searchParams.keys())) if (/^(?:utm_|fbclid$|gclid$|igsh$|ref$|src$)/i.test(name)) url.searchParams.delete(name);
      return `${url.protocol}//${host}${path}${url.search}`;
    } catch { return ""; }
  };
  const left = key(a);
  return !!left && left === key(b);
}

export function safeImageUrl(input: unknown): string {
  if (typeof input !== "string" || input.length > 2000) return "";
  try { const url = new URL(input); return url.protocol === "https:" && !url.username && !url.password ? url.toString() : ""; } catch { return ""; }
}
