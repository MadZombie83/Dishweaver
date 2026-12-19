import type { Draft } from "./recipe";
import type { RecipeSource } from "./platforms.ts";
import { extractCaption, findStructuredRecipes, structuredSteps } from "./extract.ts";
import { safeImageUrl } from "./platforms.ts";
import { missingIngredientsWarning, missingStepsWarning } from "./recipe-warnings.ts";

export type PageSource = Pick<RecipeSource, "url" | "platform">;

const entities: Record<string, string> = {
  nbsp: " ", amp: "&", quot: "\"", apos: "'", lt: "<", gt: ">",
  "#39": "'", "#x27": "'", "#8217": "\u2019", "#x2019": "\u2019", "#8211": "\u2013", "#8212": "\u2014", "#8230": "\u2026", "#233": "\u00e9",
};

/** Turns a marked-up recipe value into plain lines. Page markup is never kept or executed. */
export function plainText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|div|h[1-6]|section|tr)>/gi, "\n")
    .replace(/<[^>]{1,300}>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => entities[name.toLowerCase()] ?? (name.startsWith("#") ? "" : whole))
    .replace(/[ \t\u00a0]+/g, " ")
    .split("\n").map(line => line.trim()).filter(Boolean).join("\n");
}

/** schema.org durations are ISO 8601 ("PT1H20M"); cooks read "1 hr 20 min". */
export function isoDuration(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (!text) return "";
  const match = text.match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!match) return /^\d{1,4}\s*(?:min|mins|minutes|hr|hrs|hour|hours)\b/i.test(text) ? text.slice(0, 80) : "";
  const days = Number(match[1] || 0), hours = Math.round(Number(match[2] || 0)), minutes = Math.round(Number(match[3] || 0)), seconds = Number(match[4] || 0);
  const parts: string[] = [];
  if (days) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  if (hours) parts.push(`${hours} hr`);
  if (minutes) parts.push(`${minutes} min`);
  if (!days && !hours && !minutes && seconds > 0) parts.push(`${Math.max(1, Math.round(seconds / 60))} min`);
  return parts.join(" ").slice(0, 80);
}

export function yieldText(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  const text = typeof first === "number" && Number.isFinite(first) ? String(first) : typeof first === "string" ? first : "";
  // Site plugins often include their own label ("Servings: 3 to 4"); the form already has one.
  return text.replace(/\s+/g, " ").trim().replace(/^(?:servings?|serves|yields?|makes)\s*:?\s*/i, "").slice(0, 60);
}

function name(value: unknown): string {
  if (typeof value === "string") return plainText(value).replace(/\s+/g, " ").trim().slice(0, 180);
  if (Array.isArray(value)) return name(value[0]);
  if (value && typeof value === "object") return name((value as Record<string, unknown>).name);
  return "";
}

/** schema.org images appear as a string, an ImageObject, or a list of either. */
function imageUrl(value: unknown, base: string): string {
  if (typeof value === "string") {
    try { return safeImageUrl(new URL(value, base).toString()); } catch { return ""; }
  }
  if (Array.isArray(value)) {
    for (const item of value) { const url = imageUrl(item, base); if (url) return url; }
    return "";
  }
  if (value && typeof value === "object") return imageUrl((value as Record<string, unknown>).url, base);
  return "";
}

function recipeText(title: string, ingredients: string[], steps: string[]): string {
  return `${title || "Recipe"}\nIngredients\n${ingredients.join("\n")}\nInstructions\n${steps.join("\n")}`.slice(0, 24000);
}

/** Builds a draft from one schema.org Recipe node, without needing a page around it. */
export function structuredRecipeDraft(node: unknown, source: PageSource, fallbackTitle = ""): Draft | null {
  if (!node || typeof node !== "object") return null;
  const data = node as Record<string, unknown>;
  const raw = Array.isArray(data.recipeIngredient) ? data.recipeIngredient : typeof data.recipeIngredient === "string" ? [data.recipeIngredient] : typeof data.ingredients === "string" ? [data.ingredients] : [];
  const ingredients = raw.filter((value): value is string => typeof value === "string")
    .flatMap(value => plainText(value).split(/\n+/)).map(value => value.trim()).filter(Boolean)
    .slice(0, 80).map(value => value.slice(0, 600));
  const steps = structuredSteps(data.recipeInstructions).flatMap(value => plainText(value).split(/\n+/))
    .map(value => value.trim()).filter(Boolean).slice(0, 60).map(value => value.slice(0, 2500));
  if (!ingredients.length && !steps.length) return null;
  const title = name(data.name) || fallbackTitle || "Untitled recipe";
  const total = isoDuration(data.totalTime), cook = isoDuration(data.cookTime), prep = isoDuration(data.prepTime);
  const warnings = ["Read from the site's structured recipe data on this phone. Check the original page before cooking."];
  if (!ingredients.length) warnings.push(missingIngredientsWarning);
  if (!steps.length) warnings.push(missingStepsWarning);
  return {
    title, ingredients, steps,
    servings: yieldText(data.recipeYield),
    time: total || (cook ? `Cook: ${cook}` : prep ? `Prep: ${prep}` : ""),
    sourceUrl: source.url,
    platform: source.platform,
    creator: name(data.author),
    image: imageUrl(data.image, source.url),
    sourceText: recipeText(title, ingredients, steps),
    warnings,
    method: "the page's recipe data",
  };
}

function meta(document: Document, property: string): string {
  return document.querySelector(`meta[property="${property}"], meta[name="${property}"]`)?.getAttribute("content") || "";
}

/** The page's own recipe markup, used by plugins (Jetpack, WP Recipe Maker) that skip JSON-LD. */
function microProp(document: Document, property: string): string {
  const element = document.querySelector(`[itemprop="${property}"]`);
  return (element?.getAttribute("content") || element?.getAttribute("datetime") || element?.textContent || "").trim();
}

function pageTitle(document: Document): string {
  const site = meta(document, "og:site_name");
  const clean = (value: string) => {
    let text = value.replace(/\s+/g, " ").trim();
    if (site) text = text.replace(new RegExp(`\\s*[|\\-\u2013\u2014:]\\s*${site.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "").trim();
    return text.slice(0, 180);
  };
  return clean(document.querySelector("h1")?.textContent || "") || clean(meta(document, "og:title") || meta(document, "twitter:title")) || clean(document.title);
}

/** Inline markup such as "<span>1</span><span>cup</span>" must not run its words together. */
function spacedText(element: Element): string {
  let text = "";
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === 3) text += node.nodeValue || "";
    else if (node.nodeType === 1) text += ` ${spacedText(node as Element)} `;
  }
  return text.replace(/\s+/g, " ").trim();
}

/** The block a recipe plugin marks with a class, chosen by how many items it holds. */
function classBlock(document: Document, word: string): Element | undefined {
  return Array.from(document.querySelectorAll(`[class*="${word}" i], [id*="${word}" i]`))
    .sort((a, b) => b.querySelectorAll("li, p").length - a.querySelectorAll("li, p").length)[0];
}

function microdataDraft(document: Document, source: PageSource, title: string): Draft | null {
  let ingredients = Array.from(document.querySelectorAll('[itemprop="recipeIngredient"], [itemprop="ingredients"]'))
    .map(element => plainText(element.textContent || "").replace(/\n+/g, " ").trim()).filter(Boolean);
  if (!ingredients.length) {
    // Plugins such as WP Recipe Maker mark ingredients with classes, not itemprops.
    const block = classBlock(document, "ingredients");
    const items = block ? Array.from(block.querySelectorAll("li")) : [];
    ingredients = (items.length ? items.map(spacedText) : [block ? spacedText(block) : ""])
      .map(value => value.replace(/\s+/g, " ").trim()).filter(Boolean);
  }
  ingredients = ingredients.slice(0, 80).map(value => value.slice(0, 600));
  let steps = Array.from(document.querySelectorAll('[itemprop="recipeInstructions"]'))
    .flatMap(element => plainText(element.textContent || "").split(/\n+/)).map(value => value.trim()).filter(Boolean);
  if (!steps.length) {
    // Recipe plugins put the method in a class-marked block rather than an itemprop.
    const block = classBlock(document, "instructions") || classBlock(document, "direction");
    const parts = block ? Array.from(block.querySelectorAll("li, p")) : [];
    steps = (parts.length ? parts.map(element => element.textContent || "") : [block?.textContent || ""])
      .flatMap(value => plainText(value).split(/\n+/)).map(value => value.trim()).filter(Boolean);
  }
  steps = steps.slice(0, 60).map(value => value.slice(0, 2500));
  if (!ingredients.length && !steps.length) return null;
  const cook = isoDuration(microProp(document, "cookTime"));
  const warnings = ["Read from the page's own recipe markup on this phone. Check the original page before cooking."];
  if (!ingredients.length) warnings.push(missingIngredientsWarning);
  if (!steps.length) warnings.push(missingStepsWarning);
  return {
    title: title || "Untitled recipe",
    ingredients, steps,
    servings: yieldText(microProp(document, "recipeYield")),
    time: isoDuration(microProp(document, "totalTime")) || (cook ? `Cook: ${cook}` : ""),
    sourceUrl: source.url,
    platform: source.platform,
    creator: microProp(document, "author").slice(0, 180),
    image: "",
    sourceText: recipeText(title, ingredients, steps),
    warnings,
    method: "the page's recipe markup",
  };
}

/**
 * Reads one recipe page. The page's structured recipe data is preferred, because it is the
 * site's own declaration of ingredients and steps; microdata and the public summary are fallbacks.
 * A roundup holds several recipes, so every one is returned in page order for the picker.
 * An empty list means the page publishes no recipe at all.
 */
export function pageDrafts(html: string, source: PageSource): Draft[] {
  if (html.length > 2000000) throw new Error("That page is too large to read. Paste the recipe text instead.");
  const document = new DOMParser().parseFromString(html, "text/html");
  const title = pageTitle(document);
  const image = safeImageUrl(meta(document, "og:image") || meta(document, "twitter:image"));
  const structured: Draft[] = [];
  const seen = new Set<string>();
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0, 20)) {
    const raw = script.textContent || "";
    if (!raw.trim() || raw.length > 400000) continue;
    try {
      for (const node of findStructuredRecipes(JSON.parse(raw))) {
        const draft = structuredRecipeDraft(node, source, title);
        // A title-only node is not a recipe; roundups sometimes include those.
        if (!draft || !draft.ingredients.length) continue;
        const key = `${draft.title.toLowerCase()}|${draft.ingredients.length}|${draft.steps.length}`;
        if (seen.has(key)) continue;
        seen.add(key);
        structured.push({ ...draft, image: draft.image || image });
        if (structured.length >= 20) break;
      }
    } catch { /* Page data is untrusted JSON and is never executed. */ }
    if (structured.length >= 20) break;
  }
  // Collection pages publish one page-level Recipe whose "ingredients" are the titles of the
  // recipes they link to, and no method. A recipe needs a method, so a lone node without
  // instructions is a placeholder; among several, a partial one is still offered to the cook.
  const recipes = structured.length > 1 ? structured : structured.filter(draft => draft.steps.length);
  if (recipes.length) return recipes;
  const markup = microdataDraft(document, source, title);
  if (markup) return [{ ...markup, image }];
  // The page did declare a recipe, just without a method: its blurb describes the page, not a recipe.
  if (structured.length) return [];
  const summary = meta(document, "og:description") || meta(document, "description") || meta(document, "twitter:description");
  const draft = extractCaption(summary, { title, sourceUrl: source.url, platform: source.platform, image });
  // The page's heading names the dish; summary prose must not become the recipe name.
  if (title) draft.title = title;
  draft.method = "the page's public summary";
  draft.warnings = [...(draft.warnings || []), "This page didn't publish structured recipe data, so only its public summary was read. Check the page, or paste the recipe text."];
  return [draft];
}
