import { LocalCookbook, native } from "./local-store";
import { draftFromAiResponse } from "./ai-recipe";
import { parseSectionJson, type RecipeSection, type SpeechSegment } from "./recipe-sections";
import type { Draft } from "./recipe";
import { analysisSourceKey, hasSourceIngredientGroups, needsAutomaticAnalysis } from "./ingredient-separation";
import { selectPhoneAiEngine, type PhoneAiEngine } from "./phone-ai-engine";

const preference = "reelcipe-phone-ai";
export function phoneAiEnabled() {
  try { return native && localStorage.getItem(preference) === "enabled"; } catch { return false; }
}
export function setPhoneAiEnabled(enabled: boolean) {
  try { localStorage.setItem(preference, enabled ? "enabled" : "disabled"); }
  catch { throw new Error("The phone-AI preference couldn't be saved on this device."); }
}
export async function analyzeOnDevice(draft: Draft, requested: PhoneAiEngine | "auto" = "auto"): Promise<Draft> {
  if (!native) throw new Error("Phone AI is available only in the Android app.");
  if (!draft.sourceText.trim()) throw new Error("There is no readable source text to analyze yet.");
  const ingredientsOnly = draft.ingredients.length && draft.steps.length && draft.time && hasSourceIngredientGroups(draft);
  const engine = await selectPhoneAiEngine(LocalCookbook, requested);
  const options = { text: draft.sourceText,
    ...(ingredientsOnly ? { ingredientText: draft.ingredients.join("\n") } : {}),
  };
  const result = engine === "qwen" ? await LocalCookbook.analyzeQwenRecipe(options) : await LocalCookbook.analyzeRecipe(options);
  return draftFromAiResponse(result.json, draft, engine);
}
/** Phone AI proposes the recipe boundaries inside a multi-recipe transcript; invalid output is ignored. */
export async function suggestSections(segments: SpeechSegment[], durationMs: number): Promise<RecipeSection[] | null> {
  if (!native || !phoneAiEnabled() || segments.length < 4 || durationMs < 40000) return null;
  try {
    const engine = await selectPhoneAiEngine(LocalCookbook);
    const options = { segments: segments.slice(0, 120), durationMs: Math.round(durationMs) };
    const { json } = engine === "qwen" ? await LocalCookbook.analyzeQwenSections(options) : await LocalCookbook.analyzeSections(options);
    return parseSectionJson(json, segments, durationMs);
  } catch { return null; }
}
export async function analyzeIncompleteDraft(draft: Draft): Promise<Draft> {
  if (!phoneAiEnabled() || !draft.sourceText.trim() || !needsAutomaticAnalysis(draft)) return draft;
  const evidence = analysisSourceKey(draft.sourceText);
  if (draft.aiAttemptedFor === evidence) return draft;
  try { return { ...await analyzeOnDevice(draft), aiAttemptedFor: evidence }; }
  catch (error) { return { ...draft, aiAttemptedFor: evidence, warnings: [...(draft.warnings || []), (error as Error).message || "Phone AI couldn't read this recipe. The original text has been kept."] }; }
}
