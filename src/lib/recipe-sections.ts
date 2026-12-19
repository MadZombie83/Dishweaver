export type SpeechSegment = { startMs: number; text: string };
export type RecipeSection = { startMs: number; endMs: number; title: string };

/** "0:45", "1:02:03" and bare seconds are accepted; anything else is refused. */
export function parseClock(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (/^\d{1,5}$/.test(text)) return Number(text) * 1000;
  const match = text.match(/^(\d{1,2}):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (!match) return null;
  const first = Number(match[1]);
  if (match[3] === undefined) return (first * 60 + Number(match[2])) * 1000;
  return (first * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => value.toString().padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/**
 * Spoken cues that a new recipe starts. Kept narrow on purpose: a false split would
 * hand the cook one recipe's amounts under another recipe's name.
 */
const cuePattern = /\b(?:next recipe|second recipe|third recipe|fourth recipe|fifth recipe|recipe (?:number )?(?:two|three|four|five|\d+)|recipe\s*#\s*\d+|moving on to (?:the )?(?:next|second|third)|let'?s move on|another recipe|our next recipe|let'?s (?:make|start|cook|do) (?:the )?(?:next|second|third))\b/i;

/** Only segments the engine actually transcribed, ordered, with a start time. */
function normalize(segments: SpeechSegment[]): SpeechSegment[] {
  return segments
    .filter(segment => Number.isFinite(segment.startMs) && segment.startMs >= 0 && typeof segment.text === "string" && segment.text.trim())
    .map(segment => ({ startMs: Math.round(segment.startMs), text: segment.text.replace(/\s+/g, " ").trim() }))
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Deterministic fallback when phone AI is off or unavailable. A section must begin
 * at a spoken cue, run at least twenty seconds and carry at least two segments.
 */
export function cueSections(segments: SpeechSegment[], durationMs: number): RecipeSection[] {
  const lines = normalize(segments);
  if (lines.length < 4 || !Number.isFinite(durationMs) || durationMs < 40000) return [];
  const boundaries: number[] = [];
  for (const line of lines) {
    const head = line.text.slice(0, 220);
    if (!cuePattern.test(head)) continue;
    const at = line.startMs;
    if (at < 20000 || at > durationMs - 15000) continue;
    if (boundaries.some(value => Math.abs(value - at) < 20000)) continue;
    boundaries.push(at);
  }
  if (boundaries.length < 1) return [];
  const edges = [0, ...boundaries.sort((a, b) => a - b), durationMs];
  const sections: RecipeSection[] = [];
  for (let index = 0; index < edges.length - 1; index++) {
    const startMs = edges[index];
    const endMs = edges[index + 1];
    const inside = lines.filter(line => line.startMs >= startMs && line.startMs < endMs);
    if (endMs - startMs >= 20000 && inside.length >= 2) sections.push({ startMs, endMs, title: "" });
  }
  return sections.length >= 2 ? sections : [];
}

/** Validates phone-AI section boundaries against the real transcript before trusting them. */
export function parseSectionJson(json: string, segments: SpeechSegment[], durationMs: number): RecipeSection[] | null {
  const lines = normalize(segments);
  if (!json || json.length > 24000 || lines.length < 4 || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  const trimmed = json.trim();
  const plain = trimmed.startsWith("```json") && trimmed.endsWith("```") ? trimmed.slice(7, -3).trim() : trimmed;
  let data: unknown;
  try { data = JSON.parse(plain); } catch { return null; }
  const list = (data as { sections?: unknown })?.sections;
  if (!Array.isArray(list) || list.length < 2 || list.length > 8) return null;
  const sections: RecipeSection[] = [];
  for (const entry of list) {
    const item = entry as Record<string, unknown>;
    const startMs = Number(item?.startMs);
    const endMs = Number(item?.endMs);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0) return null;
    const start = Math.round(startMs);
    const end = Math.min(Math.round(endMs), Math.round(durationMs));
    if (end - start < 20000) return null;
    const title = typeof item?.title === "string" ? item.title.replace(/\s+/g, " ").trim().slice(0, 180) : "";
    sections.push({ startMs: start, endMs: end, title });
  }
  sections.sort((a, b) => a.startMs - b.startMs);
  for (let index = 1; index < sections.length; index++) if (sections[index].startMs < sections[index - 1].endMs - 1000) return null;
  for (const section of sections) {
    if (lines.filter(line => line.startMs >= section.startMs && line.startMs < section.endMs).length < 2) return null;
  }
  // A boundary that lands on the very last line keeps that line in the last section.
  const last = sections[sections.length - 1];
  if (last.endMs >= lines[lines.length - 1].startMs - 1000 && last.endMs < durationMs) last.endMs = Math.round(durationMs);
  return sections;
}

/** The spoken words that belong to one section, and nothing else. */
export function sectionSpeech(segments: SpeechSegment[], section: RecipeSection): string {
  return normalize(segments)
    .filter(segment => segment.startMs >= section.startMs && segment.startMs < section.endMs)
    .map(segment => segment.text)
    .join(" ");
}
