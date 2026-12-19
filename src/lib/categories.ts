/** Recipes that fit no category go into Miscellaneous, so every recipe shows under some category. */
export const MISCELLANEOUS = "Miscellaneous";
export const ALL_CATEGORIES = "All categories";

const storageKey = "reelcipe-categories";
const maxLength = 60;
const limit = 60;

/** One clean category name: single spaces, trimmed, short enough to store. */
export function cleanCategory(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

/**
 * The names Family Command Center uses for the starter categories.
 *
 * The two cookbooks must not keep the same shelf under two names. A name from
 * this table is read as the FCC name beside it, so a recipe filed as "Desserts"
 * on this phone and "Dessert" in the household Cookbook sit together.
 */
const CATEGORY_ALIASES: Readonly<Record<string, string>> = {
  "breakfasts": "Breakfast",
  "lunches": "Lunch",
  "dinners": "Dinner",
  "desserts": "Dessert",
  "snacks": "Snack",
  "side": "Side dish",
  "sides": "Side dish",
  "side dishes": "Side dish",
  "drink": "Drink",
  "drinks": "Drink",
  "beverage": "Drink",
  "beverages": "Drink",
  "misc": MISCELLANEOUS,
  "other": MISCELLANEOUS,
  "uncategorised": MISCELLANEOUS,
  "uncategorized": MISCELLANEOUS,
};

/**
 * The one name this cookbook uses for a category.
 *
 * A name already on the list wins, so the family's own spelling is kept and
 * only the capital letters are corrected. A name the list does not have is
 * matched to its starter category through the alias table. Any other name is
 * kept as typed, so a new name is never thrown away.
 */
export function canonicalCategory(value: unknown, available: readonly unknown[] = []): string {
  const name = cleanCategory(value) || MISCELLANEOUS;
  const names = [MISCELLANEOUS, ...available.map(cleanCategory)];
  const known = names.find(option => option.toLowerCase() === name.toLowerCase());
  if (known) return known;
  const alias = CATEGORY_ALIASES[name.toLowerCase()];
  if (!alias) return name;
  return names.find(option => option.toLowerCase() === alias.toLowerCase()) || alias;
}

/** A recipe with no category belongs to Miscellaneous. */
export function categoryOf(recipe: { category?: string }): string {
  return cleanCategory(recipe.category) || MISCELLANEOUS;
}

/** Miscellaneous always comes first; names are unique without regard to case. */
export function mergeCategories(values: readonly unknown[]): string[] {
  const seen = new Set([MISCELLANEOUS.toLowerCase()]);
  const list: string[] = [MISCELLANEOUS];
  for (const raw of values) {
    const value = cleanCategory(raw);
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    list.push(value);
    if (list.length >= limit) break;
  }
  return list;
}

export function loadCategories(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return mergeCategories(Array.isArray(value) ? value : []);
  } catch { return [MISCELLANEOUS]; }
}

export function saveCategories(categories: readonly unknown[]) {
  try { localStorage.setItem(storageKey, JSON.stringify(mergeCategories(categories))); }
  catch { /* Storage full: recipes keep their own category, and the list rebuilds from them. */ }
}
