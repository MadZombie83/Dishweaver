import type { Recipe } from "./recipe.ts";

type Saved = Recipe & { id: string; createdAt: number };

/**
 * A re-import refreshes what the page says (title, amounts, steps, time, servings,
 * creator, source text) but never the things that belong to the cook, and never the
 * cover: the review form has no cover field, so a failed image download must not erase
 * the saved photo. A recipe the review form left in Miscellaneous keeps the category the
 * cook already gave it.
 */
export function mergeReimport(incoming: Recipe, existing: Saved): Saved {
  return {
    ...incoming,
    id: existing.id,
    createdAt: existing.createdAt,
    image: incoming.image || existing.image,
    favourite: existing.favourite,
    rating: existing.rating,
    notes: existing.notes,
    cookCount: existing.cookCount,
    lastCooked: existing.lastCooked,
    category: incoming.category || existing.category,
  };
}
