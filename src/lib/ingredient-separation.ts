import { extractCaption } from "./extract.ts";
import { isGroupedIngredient } from "./recipe-warnings.ts";
import type { Draft } from "./recipe.ts";

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const amountOnly = /^(?:[\d\s.,/\u00bc\u00bd\u00be\u2153\u2154\u215b-]+|(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|half|quarter)(?:\s+(?:and|a|half|quarter|third|fourth))*)(?:\s*(?:cups?|tbsp|tsp|oz|lbs?|grams?|kg|ml|tablespoons?|teaspoons?|ounces?|pounds?))?$/i;

/** Only importer-created ingredient lines qualify; a cook's changed wording stays protected. */
export function hasSourceIngredientGroups(draft: Pick<Draft, "ingredients" | "sourceText">): boolean {
  if (!draft.ingredients.some(isGroupedIngredient) || !draft.sourceText.trim() || draft.ingredients.some(line => line.length >= 600)) return false;
  const parsed = new Set(extractCaption(draft.sourceText).ingredients.map(normalize));
  return draft.ingredients.every(line => parsed.has(normalize(line)));
}

/** A proposed split must cover every original word, in order, inside each original line. */
export function separateSourceIngredients(draft: Pick<Draft, "ingredients" | "sourceText">, proposed: readonly string[]): string[] | null {
  if (!hasSourceIngredientGroups(draft) || proposed.length > 80 || proposed.length <= draft.ingredients.length) return null;
  let cursor = 0, separated = false;
  const result: string[] = [];
  for (const original of draft.ingredients) {
    const expected = normalize(original);
    let joined = "";
    const parts: string[] = [];
    while (cursor < proposed.length && joined !== expected) {
      const part = normalize(proposed[cursor++]);
      if (!part || part.length > 600) return null;
      // An amount by itself must not become an ingredient detached from its food.
      if (amountOnly.test(part)) return null;
      joined = joined ? `${joined} ${part}` : part;
      if (!expected.startsWith(joined)) return null;
      parts.push(part);
    }
    if (joined !== expected || parts.length > 1 && !isGroupedIngredient(original)) return null;
    if (parts.length > 1) separated = true;
    result.push(...parts);
  }
  return cursor === proposed.length && separated ? result : null;
}

export function needsAutomaticAnalysis(draft: Pick<Draft, "title" | "ingredients" | "steps" | "time" | "sourceText">): boolean {
  return !draft.ingredients.length || !draft.steps.length || !draft.time || hasSourceIngredientGroups(draft);
}

/** Retry suppression follows source text, so newly read captions/OCR/speech can still be analyzed. */
export function analysisSourceKey(text: string): string {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second, 33) ^ code;
  }
  return `${text.length}:${(first >>> 0).toString(16)}:${(second >>> 0).toString(16)}`;
}
