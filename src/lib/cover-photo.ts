import { LocalCookbook, native } from "./local-store";
import { readCover } from "./recipe";

/** Downloads the post's own cover photo and keeps only the phone-made thumbnail. */
export async function coverFromPost(url: string): Promise<string> {
  if (!native || !url.startsWith("https://")) return "";
  try { return readCover((await LocalCookbook.fetchCoverImage({ url })).cover); } catch { return ""; }
}

/** Lets the cook pick a cover for a recipe already in the cookbook. Null when the picker is dismissed. */
export async function chooseCover(): Promise<string | null> {
  if (!native) return null;
  const result = await LocalCookbook.pickCover();
  return result.cancelled ? null : readCover(result.cover);
}
