import type { Draft } from "./recipe.ts";

export type SpeechCompletion = { transcript?: string; completed?: boolean; truncated?: boolean; status?: string };
export const transcriptLimitWarning = "Audio transcription reached its text limit. Some ingredients or steps may be missing; this is a partial transcript.";
export const transcriptInterruptedWarning = "Audio transcription ended before completion. Some ingredients or steps may be missing; only the recognized part was kept.";

/** Text alone cannot establish that the engine finished reading the selected audio. */
export function transcriptWarning(result: SpeechCompletion): string {
  if (result.truncated) return transcriptLimitWarning;
  if (result.completed !== true || result.status && result.status !== "complete") return transcriptInterruptedWarning;
  return "";
}
export function partialExtractionDraft(draft: Draft, warning: string): Draft {
  return {
    ...draft,
    extractionStatus: "partial",
    extractionWarnings: [...new Set([...(draft.extractionWarnings || []), warning])].slice(0, 12),
    warnings: [...new Set([...(draft.warnings || []), warning])],
  };
}
export const partialAudioDraft = partialExtractionDraft;
