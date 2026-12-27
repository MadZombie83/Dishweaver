export type PhoneAiEngine = "nano" | "qwen";
type Status = { status: string };
export interface RecipeAiBridge {
  aiStatus(): Promise<Status>;
  qwenStatus(): Promise<Status>;
}
/** Readiness never starts a download. A supported Nano remains the preferred engine. */
export async function selectPhoneAiEngine(bridge: RecipeAiBridge, requested: PhoneAiEngine | "auto" = "auto"): Promise<PhoneAiEngine> {
  if (requested === "nano") {
    if ((await bridge.aiStatus()).status === "available") return "nano";
    throw new Error("Gemini Nano isn't ready. Check Phone AI settings.");
  }
  if (requested === "auto") {
    try { if ((await bridge.aiStatus()).status === "available") return "nano"; }
    catch (error) {
      // A cancelled/busy operation must not start another engine in parallel.
      if (/BUSY|INTERRUPTED|BACKGROUND/.test((error as { code?: string }).code || "")) throw error;
    }
  }
  if ((await bridge.qwenStatus()).status === "available") return "qwen";
  throw new Error("No recipe AI is ready. Download Nano or Qwen in Phone AI settings. Your recipe text has been kept.");
}
