import type { StoredRecipe } from "./local-store";

/** FCC accepts PNG, JPEG or WebP photos up to 512 KB, sent as a data address. */
const MAX_PHOTO_BYTES = 512 * 1024;
const MAX_PHOTO_CHARS = 720000;
const PHOTO_PREFIX = /^data:image\/(?:jpeg|png|webp);base64,/;

export type FccRecipeLine = { name: string; quantity: string; unit: string };

/** A time such as "Cook: 50 min" becomes a whole number of minutes for FCC's filters. */
export function fccMinutes(time: string): { prepMinutes: number | null; cookMinutes: number | null } {
  const value = (time || "").toLowerCase();
  let total = 0;
  for (const match of value.matchAll(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/g)) {
    const amount = Number(match[1]);
    if (!Number.isFinite(amount)) continue;
    total += /^(h|hr|hour)/.test(match[2]) ? amount * 60 : amount;
  }
  const minutes = total > 0 ? Math.min(10080, Math.round(total)) : null;
  if (minutes === null) return { prepMinutes: null, cookMinutes: null };
  return /^\s*prep/i.test(time) ? { prepMinutes: minutes, cookMinutes: null } : { prepMinutes: null, cookMinutes: minutes };
}

function photoFor(recipe: StoredRecipe, warnings: string[]): string | null {
  const image = recipe.image || "";
  if (!image) return null;
  if (!PHOTO_PREFIX.test(image)) { warnings.push("The cover is left behind: FCC accepts PNG, JPEG or WebP photos."); return null; }
  const base64 = image.replace(PHOTO_PREFIX, "");
  const bytes = Math.floor((base64.replace(/=+$/, "").length * 3) / 4);
  if (image.length > MAX_PHOTO_CHARS || bytes > MAX_PHOTO_BYTES) {
    warnings.push("The cover is left behind: FCC accepts photos up to 512 KB, and this one is larger.");
    return null;
  }
  return image;
}

export type FccDraftJson = {
  title: string;
  description: string;
  ingredients: FccRecipeLine[];
  instructions: string[];
  servings: string;
  prepMinutes: number | null;
  cookMinutes: number | null;
  category: string;
  dietaryLabels: string[];
  sourceUrl: string;
  sourceAttribution: string;
  photo: string | null;
  notes: string;
  favorite: boolean;
};

/** The Family Command Center recipe body for one saved Reelcipe recipe. */
export function fccDraft(recipe: StoredRecipe): { draft: FccDraftJson; warnings: string[] } {
  const warnings: string[] = [];
  const { prepMinutes, cookMinutes } = fccMinutes(recipe.time || "");
  const attribution = recipe.platform === "Text" ? "Dishweaver" : [recipe.platform, recipe.creator].filter(Boolean).join(" · ");
  const draft: FccDraftJson = {
    title: recipe.title.slice(0, 200),
    description: "",
    ingredients: recipe.ingredients
      .map(line => line.trim())
      .filter(Boolean)
      .slice(0, 200)
      .map((name): FccRecipeLine => ({ name: name.slice(0, 500), quantity: "", unit: "" })),
    instructions: recipe.steps.map(step => step.trim()).filter(Boolean).slice(0, 200).map(step => step.slice(0, 3000)),
    servings: (recipe.servings || "").slice(0, 100),
    prepMinutes,
    cookMinutes,
    category: (recipe.category || "").slice(0, 60),
    dietaryLabels: [] as string[],
    sourceUrl: recipe.sourceUrl || "",
    sourceAttribution: attribution.slice(0, 300),
    photo: photoFor(recipe, warnings),
    notes: (recipe.extractionStatus === "partial"
      ? ["Partial extraction — needs review.", recipe.notes || "", ...(recipe.extractionWarnings || ["Some ingredients or steps may be missing."])].filter(Boolean).join("\n\n")
      : recipe.notes || "").slice(0, 10000),
    favorite: recipe.favourite === true,
  };
  return { draft, warnings };
}

export function fccPayload(recipe: StoredRecipe): { json: string; warnings: string[] } {
  const { draft, warnings } = fccDraft(recipe);
  return { json: JSON.stringify(draft), warnings };
}

/** Recipes saved from the same page — the rest of a roundup the household already picked from. */
export function fccSiblings(recipe: StoredRecipe, recipes: StoredRecipe[]): StoredRecipe[] {
  if (!recipe.sourceUrl) return [];
  return recipes.filter(other => other.id !== recipe.id && other.sourceUrl === recipe.sourceUrl);
}

/** Everything implied by a selection: the chosen recipes plus the other recipes from their pages. */
export function fccWithSiblings(selected: StoredRecipe[], recipes: StoredRecipe[]): StoredRecipe[] {
  const byId = new Map(selected.map(recipe => [recipe.id, recipe]));
  for (const recipe of selected) for (const sibling of fccSiblings(recipe, recipes)) byId.set(sibling.id, sibling);
  return [...byId.values()];
}
