import { extractCaption, recipeTime, slideRecipeTitle } from "./extract.ts";
import { recipeWarnings } from "./recipe-warnings.ts";
import { partialExtractionDraft } from "./speech-completeness.ts";
import type { Draft } from "./recipe.ts";
import { mergeIngredientEvidence, mergeStepEvidence } from "./merge-evidence.ts";

export type VideoFrameText = { startMs: number; text: string };
export type VideoEvidence = { videoFrames?: VideoFrameText[]; videoTextIncomplete?: boolean; videoTextMessage?: string };
type Range = { startMs: number; endMs: number };

/** Keeps each frame's headings while parsing, so later ingredients aren't mistaken for steps. */
export function mergeVideoEvidence(draft: Draft, evidence: VideoEvidence, range?: Range): Draft {
  const frames = (Array.isArray(evidence.videoFrames) ? evidence.videoFrames : [])
    .filter(frame => Number.isFinite(frame.startMs) && frame.startMs >= 0 && typeof frame.text === "string"
      && (!range || frame.startMs >= range.startMs && frame.startMs < range.endMs))
    .sort((a, b) => a.startMs - b.startMs);
  let limited = frames.length > 24;
  let characters = 0;
  const usable: VideoFrameText[] = [];
  for (const frame of frames.slice(0, 24)) {
    if (frame.text.length > 8000 || characters + frame.text.length > 24000) { limited = true; break; }
    characters += frame.text.length; usable.push(frame);
  }
  let result = draft;
  const warnings = [...(draft.warnings || [])];
  if (usable.some(frame => frame.text.trim())) {
    const unique = (lines: string[]) => [...new Set(lines.map(line => line.trim()).filter(Boolean))];
    const text = unique(usable.flatMap(frame => frame.text.split("\n"))).join("\n");
    const parsed = usable.map(frame => extractCaption(frame.text));
    const slideTitles = unique(usable.map(frame => slideRecipeTitle(frame.text)));
    // A title-only opening card can name a dish that is not in the built-in dish list.
    const titleOnly = slideTitles.length ? "" : usable
      .map((frame, index) => ({ frame, value: parsed[index] }))
      .find(({ frame, value }) => !value.ingredients.length && !value.steps.length && value.title !== "Untitled recipe"
        && frame.text.trim() && !frame.text.includes("\n") && frame.text.trim().split(/\s+/).length <= 12)?.value.title || "";
    const titles = [...new Map(unique(titleOnly ? [...slideTitles, titleOnly] : slideTitles)
      .map(title => [title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), title])).values()];
    // Separate visible dishes need a known spoken section or an explicit window.
    // Without that boundary, do not pool one dish's amounts with another dish's method.
    const ambiguous = titles.length > 1;
    const foundIngredients = unique(parsed.flatMap(value => value.ingredients));
    const foundSteps = unique(parsed.flatMap(value => value.steps));
    const protectComplete = !!(draft.ingredients.length && draft.steps.length);
    const ingredientMerge = !ambiguous && !protectComplete ? mergeIngredientEvidence(draft.ingredients, foundIngredients, "video text") : undefined;
    const stepMerge = !ambiguous && !protectComplete ? mergeStepEvidence(draft.steps, foundSteps, "video text") : undefined;
    const ingredients = ingredientMerge?.lines ?? draft.ingredients;
    const steps = stepMerge?.lines ?? draft.steps;
    const mergeWarnings = [...(ingredientMerge?.warnings || []), ...(stepMerge?.warnings || [])];
    if (ingredientMerge?.limited || stepMerge?.limited) limited = true;
    if (foundIngredients.length > 80 || foundSteps.length > 60) limited = true;
    const source = [draft.sourceText, `On-screen video text (sampled on this phone)\n${text}`].filter(Boolean).join("\n\n");
    if (source.length > 24000) limited = true;
    warnings.push("Printed recipe text was read from sampled video frames on this phone. Brief text and recognition errors may remain; compare with the video before cooking.");
    result = {
      ...draft,
      title: !draft.title || draft.title === "Untitled recipe" || /^Recipe \d+$/i.test(draft.title) ? titles.length === 1 ? titles[0] : draft.title : draft.title,
      ingredients, steps,
      time: draft.time || recipeTime(text, steps),
      sourceText: source.slice(0, 24000),
      method: `${draft.method || "public post"}; on-device video text`,
      warnings: recipeWarnings(warnings, ingredients, steps),
    };
    for (const warning of mergeWarnings) result = partialExtractionDraft(result, warning);
    if (ambiguous) result = partialExtractionDraft(result, "Several recipe titles appear in this video. Their printed ingredients and methods were kept separate from the draft; choose one recipe's time range.");
  }
  if (evidence.videoTextIncomplete || limited) result = partialExtractionDraft(result,
    limited ? "The video text reached a text or recipe limit. Some printed ingredients or steps may be missing."
      : evidence.videoTextMessage || "Some video frames couldn't be read; printed ingredients or steps may be missing.");
  return result;
}

export function withCookingTime(draft: Draft): Draft {
  return draft.time ? draft : { ...draft, time: recipeTime("", draft.steps) };
}
