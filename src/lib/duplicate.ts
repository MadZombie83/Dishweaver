import type { Recipe } from "./recipe.ts";
import { isSitePlatform, sameRecipeUrl } from "./platforms.ts";

export type SavedRecipe = Recipe & { id: string; createdAt: number };
export type DuplicateMatch = { recipe: SavedRecipe; reason: "link" | "content" };

const words = (list: string) => new Set(list.split(" "));

/** Words in a title that say how the dish is sold, not which dish it is. */
const titleFillers = words("a an the my our easy quick simple best perfect homemade recipe recipes");

/** Units and connectors that sit between an amount and the ingredient itself. */
const measureWords = words("g gram grams kg kilo kilos mg oz ounce ounces lb lbs pound pounds ml l litre litres liter liters cup cups tbsp tablespoon tablespoons tbs tsp teaspoon teaspoons pinch pinches dash dashes clove cloves can cans jar jars packet packets package packages pkg stick sticks slice slices bunch bunches sprig sprigs handful handfuls of x");

/**
 * How an ingredient is prepared, or how a site pads its list ("butter, very soft", "chips or
 * chunks", "sugar for rolling"). None of it changes which ingredient is being called for.
 */
const prepWords = words("and or for to of plus more optional divided taste as needed soft softened very melted partially packed chopped diced minced grated shredded sliced finely thinly roughly room temperature cold warm hot chunk chunks large medium small fresh freshly unsalted salted plain rolling garnish serving dusting");

/** A leading amount: "1", "1.5", "1/2", "5 1/2", "¼", "3-4". */
const amount = /^[\d.,/¼½¾⅓⅔⅕⅛-]+$/;

/** Lower case, without accents, so "Café" and "cafe" are the same word. */
function plain(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export function titleKey(title: string): string {
  const words = plain(title).replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const kept = words.filter(word => !titleFillers.has(word));
  return (kept.length ? kept : words).join(" ");
}

/** "200 g spaghetti", "7 oz. spaghetti" and "Spaghetti" all compare as "spaghetti". */
export function ingredientKey(line: string): string {
  const words = plain(line)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s/.-]/g, " ")
    .split(" ")
    .filter(word => word && !prepWords.has(word));
  let start = 0;
  while (start < words.length && (amount.test(words[start]) || measureWords.has(words[start].replace(/[.,]+$/, "")))) start++;
  return words.slice(start).join(" ").replace(/[\s,.;:-]+/g, " ").trim();
}

export function ingredientKeys(lines: string[]): Set<string> {
  const keys = new Set<string>();
  for (const line of lines) {
    const key = ingredientKey(line);
    if (key) keys.add(key);
  }
  return keys;
}

/**
 * The same dish name, or close enough: "chocolate chip cookies" and "double chocolate chip
 * cookies" share four words out of five. Names that only rhyme ("chicken" / "chickpea curry")
 * fall below the bar.
 */
function titleMatches(left: string, right: string): "same" | "part" | null {
  if (!left || !right) return null;
  const a = new Set(left.split(" ")), b = new Set(right.split(" "));
  const shared = [...a].filter(word => b.has(word)).length;
  if (shared === a.size && shared === b.size) return "same";
  // One word alone cannot be compared loosely: "chicken" and "chickpea" are different dishes.
  if (a.size < 2 || b.size < 2) return null;
  return shared / (a.size + b.size - shared) >= 0.6 ? "part" : null;
}

/** A name that only partly overlaps has to agree about more of the ingredients. */
const bars = { same: { shared: 2, overlap: 0.5 }, part: { shared: 3, overlap: 0.75 } } as const;

/**
 * A video post and the creator's own recipe page never share a link, so the dish itself is
 * compared: the name has to agree and the ingredients have to overlap. A name alone is not
 * enough, because many cooks publish a "chocolate chip cookies" that is a different recipe.
 * The score is how strong that evidence is, so the closest saved dish wins when several fit;
 * null means the two are not the same dish.
 */
function dishScore(saved: Recipe, incoming: Recipe): number | null {
  const title = titleMatches(titleKey(saved.title), titleKey(incoming.title));
  if (!title) return null;
  const savedKeys = ingredientKeys(saved.ingredients), draftKeys = ingredientKeys(incoming.ingredients);
  // Two or three lines are too little evidence: almost any pair of cakes would agree.
  if (savedKeys.size < 3 || draftKeys.size < 3) return null;
  const shared = [...draftKeys].filter(key => savedKeys.has(key)).length;
  const overlap = shared / Math.min(savedKeys.size, draftKeys.size);
  if (shared < bars[title].shared || overlap < bars[title].overlap) return null;
  // How much of the shorter list agrees decides; the number of shared lines breaks ties.
  return Math.round(overlap * 100) + shared;
}

/**
 * The saved recipe this import belongs to, if any. A page import matches the recipe saved from
 * its own page, or — when the dish agrees — the closest one saved from the post it was cooked
 * from. A multi-recipe post and an edit are never matched.
 */
export function findDuplicate(recipes: SavedRecipe[], draft: Recipe, batchCount: number): DuplicateMatch | undefined {
  if (draft.id || batchCount > 1 || !draft.sourceUrl) return undefined;
  const linked = recipes.find(recipe => sameRecipeUrl(recipe.sourceUrl, draft.sourceUrl));
  if (linked) return { recipe: linked, reason: "link" };
  // Only a recipe page is matched by content, and only against a post or typed recipe. Two
  // different blogs publishing the same dish are separate recipes, and a post's thin title
  // never replaces a full page someone already saved.
  if (!isSitePlatform(draft.platform)) return undefined;
  let best: { recipe: SavedRecipe; score: number } | undefined;
  for (const recipe of recipes) {
    if (isSitePlatform(recipe.platform)) continue;
    const score = dishScore(recipe, draft);
    if (score !== null && (!best || score > best.score)) best = { recipe, score };
  }
  return best ? { recipe: best.recipe, reason: "content" } : undefined;
}
