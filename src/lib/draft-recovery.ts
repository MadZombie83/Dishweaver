import { z } from "zod";
import { maxCoverChoices, maxCoverLength, readCover, readCoverChoices, recipeSchema, recipeCollectionsWithinBounds } from "./recipe.ts";
import { parseRecipeUrl } from "./platforms.ts";

export const draftRecoveryKey = "reelcipe-unfinished-recipe-v1";
const maxBytes = 2000000;
const draftSchema = recipeSchema.extend({
  title: z.string().max(180),
  ingredients: z.array(z.string().max(600)).max(80),
  steps: z.array(z.string().max(2500)).max(60),
  warnings: z.array(z.string().max(2000)).max(30).optional(),
  method: z.string().max(400).optional(),
  audioPermission: z.boolean().optional(),
  audioDurationMs: z.number().finite().nonnegative().max(86400000).optional(),
  aiAttemptedFor: z.string().max(80).optional(),
  coverChoices: z.array(z.string().max(maxCoverLength)).max(maxCoverChoices).optional(),
  coverIndex: z.number().int().min(0).max(maxCoverChoices - 1).optional(),
});
const recoverySchema = z.object({
  version: z.literal(1),
  savedAt: z.number().int().nonnegative(),
  mode: z.enum(["input", "import", "text", "review", "pick", "image", "video"]),
  link: z.string().max(2000),
  caption: z.string().max(24000),
  incoming: z.string().max(30000),
  draft: draftSchema,
  ingredients: z.string().max(50000),
  steps: z.string().max(151000),
  audioStart: z.string().max(9),
  audioEnd: z.string().max(9),
  resumeAudio: z.boolean(),
  pendingDrafts: z.array(draftSchema).max(40),
  pickDrafts: z.array(draftSchema).max(40),
  batchCount: z.number().int().min(0).max(200),
  batchIndex: z.number().int().min(0).max(200),
  saveCopy: z.boolean(),
});
export type DraftRecovery = z.infer<typeof recoverySchema>;
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function safeDraft(value: unknown) {
  if (!value || typeof value !== "object") return value;
  const draft = { ...value as Record<string, unknown> };
  draft.image = readCover(draft.image);
  const coverChoices = readCoverChoices(draft.coverChoices);
  if (coverChoices.length) {
    const rawIndex = draft.coverIndex;
    const index = typeof rawIndex === "number" && Number.isInteger(rawIndex) ? Math.min(Math.max(rawIndex, 0), coverChoices.length - 1) : 0;
    draft.coverChoices = coverChoices;
    draft.coverIndex = index;
    draft.image = coverChoices[index];
  } else { delete draft.coverChoices; delete draft.coverIndex; }
  // Only canonical source addresses survive a restart. Signed media URLs expire.
  if (typeof draft.sourceUrl === "string" && draft.sourceUrl) {
    try { const source = parseRecipeUrl(draft.sourceUrl); draft.sourceUrl = source.url; draft.platform = source.platform; }
    catch { draft.sourceUrl = ""; draft.platform = "Text"; }
  }
  return draft;
}

export function parseDraftRecovery(text: string): DraftRecovery | null {
  if (!text || new TextEncoder().encode(text).length > maxBytes) return null;
  try {
    const data = JSON.parse(text);
    if (!recipeCollectionsWithinBounds(data.draft, true)) return null;
    for (const name of ["pendingDrafts", "pickDrafts"]) {
      if (Array.isArray(data[name]) && (data[name].length > 40 || data[name].some((entry: unknown) => !recipeCollectionsWithinBounds(entry, true)))) return null;
    }
    data.draft = safeDraft(data.draft);
    if (Array.isArray(data.pendingDrafts)) data.pendingDrafts = data.pendingDrafts.map(safeDraft);
    if (Array.isArray(data.pickDrafts)) data.pickDrafts = data.pickDrafts.map(safeDraft);
    if (data.link) {
      try { data.link = parseRecipeUrl(data.link).url; }
      catch (error) { if (data.mode === "import") throw error; }
    }
    return recoverySchema.parse(data);
  } catch { return null; }
}

export function loadDraftRecovery(storage?: DraftStorage): DraftRecovery | null {
  try { return parseDraftRecovery((storage ?? localStorage).getItem(draftRecoveryKey) || ""); }
  catch { return null; }
}

/** Incomplete drafts have their own record; they are never saved as finished recipes. */
export function saveDraftRecovery(value: DraftRecovery | null, storage?: DraftStorage): boolean {
  try {
    const target = storage ?? localStorage;
    if (!value) { target.removeItem(draftRecoveryKey); return true; }
    const safe = parseDraftRecovery(JSON.stringify(value));
    if (!safe) return false;
    target.setItem(draftRecoveryKey, JSON.stringify(safe));
    return true;
  } catch { return false; }
}
