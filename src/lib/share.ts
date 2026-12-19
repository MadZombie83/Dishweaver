import type { Recipe } from "./recipe";

/** Plain text a cook can read, and the same fields a family command center can parse later. */
export function recipeShareText(recipe: Pick<Recipe, "title" | "servings" | "time" | "creator" | "platform" | "sourceUrl" | "ingredients" | "steps" | "extractionStatus" | "extractionWarnings">): string {
  const lines: string[] = [recipe.title];
  const meta = [recipe.servings && `Serves ${recipe.servings}`, recipe.time].filter(Boolean).join(" · ");
  if (meta) lines.push(meta);
  const credit = [recipe.platform === "Text" ? "" : recipe.platform, recipe.creator && `@${recipe.creator}`].filter(Boolean).join(" · ");
  if (credit) lines.push(credit);
  if (recipe.sourceUrl) lines.push(recipe.sourceUrl);
  if (recipe.extractionStatus === "partial") lines.push("Partial extraction — needs review.", ...(recipe.extractionWarnings || ["Some ingredients or steps may be missing."]));
  lines.push("", "Ingredients", ...recipe.ingredients.map(line => `- ${line}`), "", "Method", ...recipe.steps.map((step, index) => `${index + 1}. ${step}`));
  return lines.join("\n").slice(0, 20000);
}
