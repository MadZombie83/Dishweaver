import { z } from "zod";
import { recipeCollectionsWithinBounds, type Draft } from "./recipe.ts";
import { recipeWarnings } from "./recipe-warnings.ts";
import { ingredientWarnings } from "./extract.ts";
import { separateSourceIngredients } from "./ingredient-separation.ts";

const responseSchema = z.object({
  title: z.string().trim().max(180),
  servings: z.string().trim().max(60),
  time: z.string().trim().max(80),
  ingredients: z.array(z.string().trim().min(1).max(600)).max(80),
  steps: z.array(z.string().trim().min(1).max(2500)).max(60),
}).strict();
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

function statedServings(source: string, value: string): string {
  if (!value) return "";
  // An ingredient's "1" is a source excerpt, but is not evidence of one serving.
  const labels = source.matchAll(/\b(?:serves|servings?(?: size)?|yields?|makes|feeds)\b[ \t]*:?[ \t]*[^\n.!?]{1,60}/gi);
  for (const label of labels) if (normalize(label[0]).includes(normalize(value))) return value;
  return "";
}

export function draftFromAiResponse(json: string, original: Draft, engine: "nano" | "qwen" = "nano"): Draft {
  if (json.length > 24000 || !original.sourceText.trim() || original.sourceText.length > 12000) throw new Error("Phone AI returned an invalid recipe. The original text has been kept.");
  const trimmed = json.trim();
  const plain = trimmed.startsWith("```json\n") && trimmed.endsWith("```") ? trimmed.slice(8, -3).trim() : trimmed;
  let data: z.infer<typeof responseSchema>;
  try { const input = JSON.parse(plain); if (!recipeCollectionsWithinBounds(input, true)) throw new Error("Too many recipe lines"); data = responseSchema.parse(input); }
  catch { throw new Error("Phone AI returned an invalid recipe. The original text has been kept."); }
  const source = normalize(original.sourceText);
  const excerpts = [data.title, data.servings, data.time, ...data.ingredients, ...data.steps];
  if (excerpts.some(value => value && !source.includes(normalize(value)))) throw new Error("Phone AI added details that weren't in the source. The original text has been kept.");
  if (!data.ingredients.length && !data.steps.length) throw new Error("Phone AI found no recipe in this text. The original draft has been kept.");
  const unique = (values: string[]) => [...new Set(values.map(normalize))];
  const separated = separateSourceIngredients(original, data.ingredients);
  const ingredients = separated || (original.ingredients.length ? original.ingredients : unique(data.ingredients));
  const steps = original.steps.length ? original.steps : unique(data.steps);
  return {
    ...original,
    title: original.title && original.title !== "Untitled recipe" ? original.title : data.title || original.title,
    servings: original.servings || statedServings(original.sourceText, data.servings),
    time: original.time || data.time,
    // Existing fields stay protected; a source-complete ingredient partition only adds line breaks.
    ingredients,
    steps,
    method: `${original.method || "recipe text"}; on-device ${engine === "qwen" ? "Qwen2.5" : "Gemini Nano"}`,
    warnings: recipeWarnings([...(original.warnings || []), ...(separated ? ingredientWarnings(ingredients) : []), "Phone AI selected excerpts from the source text. Recognition errors and missing details may remain. Check against the original before cooking."], ingredients, steps),
  };
}
