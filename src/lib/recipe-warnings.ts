import type { Draft } from "./recipe";

/**
 * A refused video file was never read: TikTok sent nothing. When the caption holds no recipe,
 * the frames of the video are still a way in, so the warning names that way.
 */
export function mediaRefusedWarning(message: string, draft: Pick<Draft, "platform" | "ingredients" | "steps">): string {
  if (draft.platform !== "TikTok" || draft.ingredients.length || draft.steps.length) return message;
  if (!/refused this post's media download|HTTP 403/i.test(message)) return message;
  return "TikTok refused the video file, so the recipe in the video couldn't be read, and the caption has no recipe. Take screenshots of the recipe in the video, then choose them to read their printed text.";
}

export const missingIngredientsWarning = "No ingredient list was found. Add it from the original video.";
export const missingStepsWarning = "No cooking steps were found. Add the creator's instructions.";
export const groupedIngredientsWarning = "The caption groups ingredients together. Separate them into individual lines and check each amount; missing amounts have not been guessed.";
export const ingredientAmountsWarning = "Some ingredient amounts are not specified. Check the original.";
export const isGroupedIngredient = (line: string) => line.trim().split(/\s+/).length >= 12;

export function recipeWarnings(warnings: readonly string[], ingredients: readonly string[], steps: readonly string[]): string[] {
  return [...new Set([
    ...(!ingredients.some(value => value.trim()) ? [missingIngredientsWarning] : []),
    ...(!steps.some(value => value.trim()) ? [missingStepsWarning] : []),
    ...warnings.filter(warning => warning !== missingIngredientsWarning && warning !== missingStepsWarning
      && (warning !== groupedIngredientsWarning || ingredients.some(isGroupedIngredient))),
  ])];
}
