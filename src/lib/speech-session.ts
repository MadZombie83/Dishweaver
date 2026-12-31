/** Provider-independent, untrusted-text boundary. Dictation never routes commands. */
export type SpeechPhase = "permission" | "recording" | "processing" | "review" | "cancelled" | "error";
export type SpeechEvent = { id: string; phase: SpeechPhase; text?: string; message?: string };
export type FieldSnapshot = { value: string; start: number; end: number };
export type SpeechProvider = {
  start(options: { id: string }): Promise<void>;
  stop(options: { id: string }): Promise<void>;
  cancel(): Promise<void>;
};
export function acceptSpeechEvent(activeId: string | null, input: unknown): input is SpeechEvent {
  if (!activeId || !input || typeof input !== "object") return false;
  const event = input as Partial<SpeechEvent>;
  return event.id === activeId && typeof event.phase === "string" && ["permission", "recording", "processing", "review", "cancelled", "error"].includes(event.phase)
    && (event.text === undefined || typeof event.text === "string" && event.text.length <= 24000)
    && (event.message === undefined || typeof event.message === "string" && event.message.length <= 2000);
}
export function insertReviewedSpeech(snapshot: FieldSnapshot, current: string, reviewed: string,
    mode: "selection" | "append", multiline: boolean, maxLength: number): string {
  if (snapshot.value !== current) throw new Error("This field changed while you were recording. Cancel and try again; your typed text has been kept.");
  const text = reviewed.trim();
  if (!text) throw new Error("Review or type some text first.");
  if (text.length > 24000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw new Error("The transcript contains unsupported text.");
  if (!Number.isInteger(snapshot.start) || !Number.isInteger(snapshot.end) || snapshot.start < 0 || snapshot.end < snapshot.start || snapshot.end > current.length)
    throw new Error("Select the insertion point again.");
  const start = mode === "append" ? current.length : snapshot.start;
  const end = mode === "append" ? current.length : snapshot.end;
  const before = current.slice(0, start), after = current.slice(end);
  const separator = mode === "append" && multiline ? "\n" : " ";
  const result = before + (before && !/\s$/.test(before) ? separator : "") + text + (after && !/^\s|^[.,;:!?]/.test(after) ? " " : "") + after;
  if (result.length > maxLength) throw new Error(`This field allows ${maxLength.toLocaleString()} characters. Shorten the reviewed text before inserting.`);
  return result;
}
/** Suggestions only. The original transcript remains editable and is never discarded. */
export function suggestSpeechMeasurements(original: string): string {
  return original
    .replace(/\b(one and a half|one half|a half|one quarter|a quarter|three quarters)\b(?=\s+(?:cups?|teaspoons?|tablespoons?|ounces?|pounds?|liters?|litres?|minutes?|hours?)\b)/gi,
      value => ({ "one and a half": "1½", "one half": "½", "a half": "½", "one quarter": "¼", "a quarter": "¼", "three quarters": "¾" })[value.toLowerCase()]!)
    .replace(/\bteaspoons?\b/gi, "tsp").replace(/\btablespoons?\b/gi, "tbsp")
    .replace(/\b(\d{2,3})\s+degrees\s+(fahrenheit|celsius)\b/gi, (_, number: string, unit: string) => `${number}°${unit.toLowerCase() === "celsius" ? "C" : "F"}`);
}
