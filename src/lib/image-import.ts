import { extractCaption } from "./extract.ts";
import { parseRecipeUrl } from "./platforms.ts";
import { readCover, type Draft } from "./recipe.ts";

export const maxImages = 6;

export function draftFromImageText(text: string, url = ""): Draft {
  const source = url.trim() ? parseRecipeUrl(url.trim()) : undefined;
  const draft = extractCaption(text, source ? { sourceUrl: source.url, platform: source.platform } : {});
  draft.method = "on-device image text recognition";
  draft.warnings = [...(draft.warnings || []), "Text was read from one image, not from audio or cooking actions. Multi-column layouts and amounts may be misread. Compare with the original image before saving."];
  return draft;
}

/** One draft per readable image, in the order the images were chosen; each keeps its own photo. */
export function draftsFromImages(texts: readonly string[], covers: readonly string[], url = ""): Draft[] {
  const readable = texts
    .map((text, index) => ({ text: typeof text === "string" ? text.trim() : "", cover: readCover(covers[index]) }))
    .filter(item => item.text)
    .slice(0, maxImages);
  if (!readable.length) throw new Error("No readable text was found. Choose clearer recipe images or screenshots.");
  return readable.map((item, index) => {
    const draft = draftFromImageText(item.text, url);
    draft.image = item.cover;
    if (readable.length > 1) draft.warnings = [...(draft.warnings || []), `Read from image ${index + 1} of ${readable.length}. Check the original before saving.`];
    return draft;
  });
}
