import type { Draft } from "./recipe";
import { LocalCookbook, native } from "./local-store";
import { publicTikTokDownload } from "./tiktok";
import { mergeSpeechTranscript } from "./transcript-merge";
import { cueSections, formatClock, sectionSpeech, type RecipeSection, type SpeechSegment } from "./recipe-sections";
import { suggestSections } from "./on-device-ai";
import { partialAudioDraft, transcriptWarning } from "./speech-completeness";
import { mergeVideoEvidence, withCookingTime, type VideoEvidence } from "./video-evidence";

export type ImportStage = "opening" | "page" | "caption" | "slides" | "media" | "preparing";

export const importStageLabels: Record<ImportStage, string> = {
  opening: "Opening the post…",
  page: "Reading the recipe page…",
  caption: "Reading the caption…",
  slides: "Reading the post's slides…",
  media: "Reading the video's printed text and audio on this phone…",
  preparing: "Preparing the draft…",
};

/** Reads the creator-offered download address from the post page already fetched. */
export function tikTokDownloadFromHtml(html: string, sourceUrl: string): { url: string; durationMs?: number } | null {
  if (!html || html.length > 2000000 || typeof DOMParser !== "function") return null;
  const document = new DOMParser().parseFromString(html, "text/html");
  const json = document.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__[type="application/json"]')?.textContent;
  if (!json) return null;
  try { return publicTikTokDownload(JSON.parse(json), sourceUrl); } catch { return null; }
}

export type AudioOutcome =
  | { status: "transcribed"; drafts: Draft[] }
  | { status: "extracted"; drafts: Draft[] }
  | { status: "partial"; drafts: Draft[] }
  | { status: "permission"; draft?: Draft }
  | { status: "setup"; message: string; draft?: Draft }
  | { status: "unavailable"; message: string; draft?: Draft };

/** One recipe's spoken window inside a longer post. */
export type AudioRange = { startMs: number; endMs: number };

/** Downloads the post's own offered media, transcribes it on this phone and merges the result. */
export const maxSourceAudioMs = 600000;

/** Signed download addresses are refreshed from the source after a recovered draft. */
export async function refreshSourceAudio(sourceUrl: string): Promise<{ url: string; durationMs?: number } | null> {
  if (!native) return null;
  const page = await LocalCookbook.fetchSource({ url: sourceUrl });
  return tikTokDownloadFromHtml(page.html, page.finalUrl || sourceUrl);
}

function timedSegments(result: { segments?: string[]; segmentStartMs?: number[] }): SpeechSegment[] {
  const texts = Array.isArray(result.segments) ? result.segments : [];
  const starts = Array.isArray(result.segmentStartMs) ? result.segmentStartMs : [];
  if (!texts.length || texts.length !== starts.length) return [];
  return texts
    .map((text, index) => ({ startMs: starts[index], text: typeof text === "string" ? text : "" }))
    .filter(segment => Number.isFinite(segment.startMs) && segment.startMs >= 0);
}

async function findSections(segments: SpeechSegment[], durationMs: number): Promise<RecipeSection[]> {
  const ai = await suggestSections(segments, durationMs);
  if (ai && ai.length > 1) return ai;
  return cueSections(segments, durationMs);
}

/** One draft per detected recipe, using only that section's timed speech and video frames. */
function sectionDraft(base: Draft, section: RecipeSection, speech: string, total: number, engine = "", video: VideoEvidence = {}): Draft {
  const range = `${formatClock(section.startMs)}–${formatClock(section.endMs)}`;
  const warnings = [
    ...(base.warnings || []),
    `This post contains ${total} recipes. This draft uses only the audio from ${range}, so the other recipes aren't mixed in. The post's caption was left out here because it can describe every recipe.`,
  ];
  const printed = mergeVideoEvidence({
    ...base,
    title: section.title || "Untitled recipe",
    ingredients: [],
    steps: [],
    time: "",
    servings: "",
    sourceText: "",
    warnings,
  }, video, section);
  const merged = withCookingTime(mergeSpeechTranscript(printed, speech, engine, true));
  return { ...merged, method: `${merged.method || "on-device speech transcript"}, ${range}`, audioUrl: base.audioUrl, audioDurationMs: base.audioDurationMs };
}

export async function readSourceAudio(
  draft: Draft,
  media: { url: string; durationMs?: number },
  onStage?: (stage: ImportStage) => void,
  range?: AudioRange,
): Promise<AudioOutcome> {
  if (!native) return { status: "unavailable", message: "Audio transcription is available in the Android app." };
  if (range) {
    if (!Number.isFinite(range.startMs) || !Number.isFinite(range.endMs) || range.startMs < 0 || range.endMs <= range.startMs) {
      return { status: "unavailable", message: "Choose a start time before the end time." };
    }
    if (range.endMs - range.startMs > maxSourceAudioMs) {
      return { status: "unavailable", message: `That range is longer than ten minutes. Choose at most ${formatClock(maxSourceAudioMs)} of audio.` };
    }
    if (media.durationMs && range.endMs > media.durationMs + 5000) {
      return { status: "unavailable", message: `That end time is past the end of the post (about ${formatClock(media.durationMs)}).` };
    }
  } else if (media.durationMs && media.durationMs > maxSourceAudioMs) {
    const minutes = Math.max(11, Math.round(media.durationMs / 60000));
    return {
      status: "unavailable",
      message: `This post is about ${minutes} minutes long. Its audio is read up to ten minutes at a time, so enter the start and end of one recipe below, or import a shorter post. The caption and slides were still used.`,
    };
  }
  onStage?.("media");
  try {
    const result = await LocalCookbook.transcribeMedia({
      url: media.url,
      sourceUrl: draft.sourceUrl,
      readVideoText: true,
      ...(range ? { startMs: range.startMs, endMs: range.endMs } : {}),
    });
    const mediaBase: Draft = { ...draft, audioUrl: media.url, audioDurationMs: media.durationMs };
    const base = mergeVideoEvidence(mediaBase, result, range);
    const transcript = (result.transcript || "").trim();
    // A readable printed recipe can finish the import without speech setup or a
    // microphone-labelled permission that OCR itself does not need.
    if (!transcript && base.ingredients.length && base.steps.length) return {
      status: base.extractionStatus === "partial" ? "partial" : "extracted", drafts: [withCookingTime(base)],
    };
    if (result.needsPermission) return { status: "permission", draft: base };
    if (result.needsSetup) return { status: "setup", draft: base, message: "On-device speech isn't set up yet. Any printed video text was kept. Open Phone AI, use Check speech, and download an offered speech model. Nano's recipe-analysis setup is checked separately." };
    const warning = transcriptWarning(result);
    if (!transcript) return { status: "unavailable", draft: base, message: result.truncated ? warning : result.noSpeech ? "No speech was recognized. Any printed video text was kept." : result.message || "No speech was recognized in the post's audio. Any printed video text was kept." };
    onStage?.("preparing");
    const segments = timedSegments(result);
    const durationMs = (typeof result.rangeEndMs === "number" && result.rangeEndMs > 0 ? result.rangeEndMs : media.durationMs) || 0;
    // An explicit window is the retriever's own choice: never split it again.
    const sections = warning || range || segments.length < 4 ? [] : await findSections(segments, durationMs);
    if (sections.length > 1) {
      const drafts = sections
        .map(section => sectionDraft(mediaBase, section, sectionSpeech(segments, section), sections.length, result.mode || "", result))
        .filter(value => value.ingredients.length || value.steps.length);
      if (drafts.length) return { status: drafts.some(value => value.extractionStatus === "partial") ? "partial" : "transcribed", drafts };
    }
    const incompleteCaption = !mediaBase.ingredients.length || !mediaBase.steps.length;
    const merged = mergeSpeechTranscript(base, transcript, result.mode || "", incompleteCaption);
    const prepared = withCookingTime(warning ? partialAudioDraft(merged, warning) : merged);
    return { status: prepared.extractionStatus === "partial" ? "partial" : "transcribed", drafts: [prepared] };
  } catch (error) {
    return { status: "unavailable", message: (error as Error).message || "The post's audio couldn't be transcribed." };
  }
}

export async function requestAudioAccess(): Promise<boolean> {
  if (!native) return false;
  try { return (await LocalCookbook.requestSpeechPermission()).granted === true; } catch { return false; }
}
