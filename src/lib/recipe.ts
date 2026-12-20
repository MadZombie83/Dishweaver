import { z } from "zod";

const coverPhoto = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
export const maxCoverLength = 160000;
/** A cover is a small JPEG made on this phone. A post's own image address expires, so it is never kept. */
export function readCover(value: unknown): string {
  return typeof value === "string" && value.length <= maxCoverLength && coverPhoto.test(value) ? value : "";
}
export const maxCoverChoices = 3;
/** Up to three distinct valid covers, such as the sampled frames offered for a saved video. */
export function readCoverChoices(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const covers: string[] = [];
  for (const item of value) {
    const cover = readCover(item);
    if (cover && !covers.includes(cover)) covers.push(cover);
    if (covers.length >= maxCoverChoices) break;
  }
  return covers;
}

// Keep the established ID contract (including older imported UUID-shaped IDs) across Zod versions.
export const recipeIdSchema = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);

export const recipeSchema = z.object({
  id: z.string().max(80).optional(),
  title: z.string().trim().min(1).max(180),
  ingredients: z.array(z.string().trim().min(1).max(600)).min(1).max(80),
  steps: z.array(z.string().trim().min(1).max(2500)).min(1).max(60),
  servings: z.string().trim().max(60),
  time: z.string().trim().max(80),
  sourceUrl: z.string().max(2000),
  // Social platforms, plain text, or the host of the recipe site a draft came from.
  platform: z.string().trim().min(1).max(80).refine(value => /^(?:Instagram|TikTok|Facebook|Text)$/.test(value) || /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/i.test(value), "Unsupported platform"),
  creator: z.string().max(180),
  image: z.string().max(maxCoverLength).refine(value => value === "" || coverPhoto.test(value)), 
  sourceText: z.string().max(24000),
  // Optional so recipes and backups written before these existed still load and restore.
  favourite: z.boolean().optional(),
  rating: z.number().int().min(0).max(5).optional(),
  cookCount: z.number().int().min(0).max(100000).optional(),
  lastCooked: z.number().int().min(0).optional(),
  notes: z.string().max(4000).optional(),
  // Optional so recipes and backups written before categories existed still load and land in Miscellaneous.
  category: z.string().trim().max(60).optional(),
  extractionStatus: z.literal("partial").optional(),
  extractionWarnings: z.array(z.string().max(2000)).min(1).max(12).optional(),
});
export type Recipe = z.infer<typeof recipeSchema>;
// warnings, cover choices and audio state are transient review state; recipeSchema strips them before saving.
export type Draft = Recipe & { warnings?: string[]; method?: string; coverChoices?: string[]; coverIndex?: number; audioPermission?: boolean; audioUrl?: string; audioDurationMs?: number; aiAttemptedFor?: string };
export type SlideText = { index: number; text: string };
export type PostRead = { text: string; slideText?: string; slides?: SlideText[]; totalSlides?: number; slidesComplete?: boolean; method: "caption" | "image"; sourceUrl: string; cancelled?: boolean };
export const sampleCaption = `Lemon & garlic pasta\nServes 2\nTotal time: 15 minutes\n\nIngredients\n200 g spaghetti\n2 tbsp olive oil\n3 garlic cloves, sliced\n1 lemon, zest and juice\n40 g parmesan, grated\nSalt and black pepper, to taste\n\nInstructions\n1. Cook spaghetti in salted water until al dente. Reserve a cup of pasta water.\n2. Warm the olive oil in a pan. Add garlic and cook gently for 1 minute.\n3. Add drained pasta, lemon zest, and lemon juice. Toss with a splash of pasta water.\n4. Stir in parmesan. Season with salt and pepper and serve.`;

/** Reject oversized collections before schema validation can allocate per-element errors. */
export function recipeCollectionsWithinBounds(input: unknown, draft = false): boolean {
  if (!input || typeof input !== "object") return true;
  const record = input as Record<string, unknown>;
  for (const [key, max] of [["ingredients", 80], ["steps", 60], ["extractionWarnings", 12], ["warnings", draft ? 30 : 12]] as const) {
    if (Array.isArray(record[key]) && record[key].length > max) return false;
  }
  return true;
}
