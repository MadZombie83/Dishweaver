import { ingredientKey } from "./duplicate.ts";
import { isGroupedIngredient } from "./recipe-warnings.ts";

const clean = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}¼½¾⅓⅔⅕⅛/.-]+/gu, " ").replace(/\s+/g, " ").trim();
const small: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const fractions: Record<string, number> = { "¼": .25, "½": .5, "¾": .75, "⅓": 1/3, "⅔": 2/3, "⅕": .2, "⅛": .125, half: .5, quarter: .25 };
const digits = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?[¼½¾⅓⅔⅕⅛]?|[¼½¾⅓⅔⅕⅛])`;
const words = String.raw`(?:(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+and\s+(?:a\s+)?(?:half|quarter)|(?:a|an|one|two|three)\s+(?:half|quarter)s?|half|quarter|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)`;
const amount = new RegExp(String.raw`^(${digits}|(?:${words})\b)(?:\s*[-–—]\s*(${digits}|(?:${words})\b))?(?=\s|[a-z]|$)`, "i");
const unitAliases: Record<string, string> = {
  cup: "cup", cups: "cup", tbsp: "tbsp", tbsps: "tbsp", tbs: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
  tsp: "tsp", tsps: "tsp", teaspoon: "tsp", teaspoons: "tsp", g: "g", gram: "g", grams: "g",
  kg: "kg", kilogram: "kg", kilograms: "kg", ml: "ml", milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  l: "l", liter: "l", liters: "l", litre: "l", litres: "l", oz: "oz", ounce: "oz", ounces: "oz",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb", can: "can", cans: "can", clove: "clove", cloves: "clove",
  packet: "packet", packets: "packet", jar: "jar", jars: "jar", stick: "stick", sticks: "stick", slice: "slice", slices: "slice",
};

function value(raw: string): number {
  const text = raw.toLowerCase().trim();
  const mixedWords = text.match(/^(\w+) and (?:a )?(half|quarter)$/);
  if (mixedWords) return small[mixedWords[1]] + fractions[mixedWords[2]];
  const fractionWords = text.match(/^(\w+) (half|quarter)s?$/);
  if (fractionWords) return small[fractionWords[1]] * fractions[fractionWords[2]];
  if (text in small) return small[text];
  if (text in fractions) return fractions[text];
  const mixed = text.match(/^(\d+) (\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2])/Number(mixed[3]);
  const ratio = text.match(/^(\d+)\/(\d+)$/);
  if (ratio) return Number(ratio[1])/Number(ratio[2]);
  const suffix = text.slice(-1);
  return suffix in fractions ? Number(text.slice(0, -1) || 0) + fractions[suffix] : Number(text.replace(",", "."));
}

/** Canonical comparison only: the stored ingredient wording is never rewritten or converted. */
function ingredient(line: string): { food: string; measure: string } {
  const text = line.trim();
  const match = text.match(amount);
  const remainder = (match ? text.slice(match[0].length) : text).trim().replace(/\([^)]*\)/g, " ").trim();
  const unit = remainder.match(/^([a-z]+)\.?\b/i)?.[1]?.toLowerCase() || "";
  const food = ingredientKey(remainder).replace(/^cooking\s+/, "").split(" ").map(word => {
    if (word === "tomatoes") return "tomato";
    if (word === "potatoes") return "potato";
    return word.endsWith("ies") ? `${word.slice(0, -3)}y` : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
  }).join(" ");
  const quantities = match ? [value(match[1]), ...(match[2] ? [value(match[2])] : [])] : [];
  return { food, measure: quantities.length && quantities.every(Number.isFinite) ? `${quantities.join("-")}:${unitAliases[unit] || "count"}` : "" };
}

export type MergedEvidence = { lines: string[]; added: number; warnings: string[]; limited: boolean };

/** Supplement one scoped recipe. Matching amounts never cause different foods to be dropped. */
export function mergeIngredientEvidence(existing: readonly string[], incoming: readonly string[], source: string): MergedEvidence {
  const lines = [...existing], warnings: string[] = [];
  const known = new Map(lines.map(line => [ingredient(line).food, line]));
  const seen = new Set(lines.map(clean));
  let limited = false;
  const grouped = existing.some(isGroupedIngredient);
  for (const line of incoming) {
    if (seen.has(clean(line))) continue;
    if (grouped) {
      warnings.push(`The existing ingredient list groups several foods together. Additional ${source} ingredients remain in the source text until that list can be separated without duplicating foods.`);
      continue;
    }
    const next = ingredient(line);
    if (!next.food) { warnings.push(`An amount in ${source} did not name an ingredient. It remains in the source text; no food name was guessed.`); continue; }
    const prior = next.food ? known.get(next.food) : undefined;
    if (prior) {
      if (ingredient(prior).measure !== next.measure) warnings.push(`Ingredient details differ for "${next.food}": the draft says "${prior}" and ${source} says "${line}". The draft's wording was kept; check the original.`);
      continue;
    }
    if (!line.trim() || line.length > 600 || lines.length >= 80) { limited = true; continue; }
    lines.push(line); seen.add(clean(line)); if (next.food) known.set(next.food, line);
  }
  return { lines, added: lines.length - existing.length, warnings: [...new Set(warnings)], limited };
}

const stepKey = (line: string) => clean(line).replace(/[.!](?=\s|$)/g, "").replace(/\s+/g, " ").trim();

/** Extend directions only when the incoming sequence contains all existing steps in order. */
export function mergeStepEvidence(existing: readonly string[], incoming: readonly string[], source: string): MergedEvidence {
  const lines = [...existing];
  const candidates = incoming.filter(line => stepKey(line));
  if (!candidates.length) return { lines, added: 0, warnings: [], limited: false };
  if (candidates.length > 60 || candidates.some(line => line.length > 2500)) return {
    lines: existing.length ? lines : candidates.filter(line => line.length <= 2500).slice(0, 60),
    added: existing.length ? 0 : Math.min(60, candidates.filter(line => line.length <= 2500).length), warnings: [], limited: true,
  };
  if (!existing.length) return { lines: candidates, added: candidates.length, warnings: [], limited: false };
  let cursor = 0;
  const merged = candidates.map(line => {
    if (cursor < existing.length && stepKey(line) === stepKey(existing[cursor])) return existing[cursor++];
    return line;
  });
  if (cursor === existing.length) return { lines: merged, added: merged.length - existing.length, warnings: [], limited: false };
  let subset = 0;
  for (const line of existing) if (subset < candidates.length && stepKey(line) === stepKey(candidates[subset])) subset++;
  if (subset === candidates.length) return { lines, added: 0, warnings: [], limited: false };
  return { lines, added: 0, limited: false, warnings: [`Additional ${source} directions could not be placed in order with the existing steps. The draft's steps were kept, and the recognized directions remain in the source text.`] };
}
