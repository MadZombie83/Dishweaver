import { MISCELLANEOUS, cleanCategory } from "./categories.ts";
import { fccOrigin } from "./fcc-url.ts";
import type { FccDraftJson } from "./fcc";
import type { Recipe } from "./recipe";
import type { StoredRecipe } from "./local-store";

/**
 * Automatic cookbook sync with Family Command Center.
 *
 * Every change made on this phone waits in `pending` until the household server
 * accepts it, so editing offline is normal: the queue is written to the device
 * and flushed the next time the server answers. A recipe keeps its own id for
 * its whole life, which is what stops a repeat sync from adding duplicates and
 * what lets the server match an edit to the row it already has.
 *
 * Nothing here deletes a household recipe behind the cook's back. A delete is
 * sent as a tombstone, the server keeps anything a planned meal still uses, and
 * an edit made in both places comes back as a conflict to resolve rather than a
 * silent overwrite.
 */

export const STORAGE_KEY = "reelcipe-fcc-sync";
const PAIR_PREFIX = "fcc1:";

/** Runtime-only copy of the pairing token. It is never written to Web Storage. */
let sessionPairing: FccPairing | null = null;

export interface FccPairing {
  url: string;
  token: string;
}

function normalizedPairingUrl(url: string): string {
  try { return fccOrigin(url, true); } catch { return url.replace(/\/+$/, ""); }
}

/** Keeps the runtime token for this session after the Keystore-backed store was read or written. */
export function rememberSyncPairing(pairing: FccPairing | null): void {
  sessionPairing = pairing ? { url: normalizedPairingUrl(pairing.url), token: pairing.token } : null;
}

/** Reads the saved pairing address and any legacy plaintext token for migration to secure storage. */
export function storedPairing(): { url: string; token: string | null } | null {
  let raw: string | null = null;
  try { raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY); }
  catch { return null; }
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  const entry = asRecord(asRecord(parsed).pairing);
  const url = typeof entry.url === "string" ? entry.url.replace(/\/+$/, "") : "";
  if (!url) return null;
  let normalized: string;
  try { normalized = fccOrigin(url, true); } catch { return null; }
  const token = typeof entry.token === "string" && entry.token.length >= 20 && entry.token.length <= 200 ? entry.token : null;
  return { url: normalized, token };
}

/** True while a pairing address exists, even before the secure token has finished loading. */
export function hasStoredPairing(): boolean {
  return storedPairing() !== null || sessionPairing !== null;
}

export interface FccKnown {
  recipeId: string;
  version: number;
  updatedAt: string;
  phoneUpdatedAt?:number;
}

export interface FccPending {
  externalId: string;
  updatedAt: number;
  deletedAt: number | null;
  draft?: FccDraftJson;
  adoptRecipeId?: string;
  knownVersion?: number;
  force?: boolean;
  localRecipe?:StoredRecipe;
  journalRevision?: string;
  title?: string;
}

export interface FccMeal {
  id: string;
  date: string;
  mealType: string;
  title: string;
  servings: number | null;
  baseServings: number | null;
  recipeExternalId: string | null;
  version: number;
}

export interface FccConflict {
  externalId: string;
  title: string;
  version: number;
  at: number;
  recipeId?:string|null;
  deleted?:boolean;
}

export interface FccSyncState {
  version: 1;
  pairing: FccPairing | null;
  cursor: string | null;
  lastSyncAt: number | null;
  known: Record<string, FccKnown>;
  pending: Record<string, FccPending>;
  conflicts: FccConflict[];
  plan: FccMeal[];
  lastError: string;
  lastSummary: string;
  /** Durable receipts bridge an acknowledged server revision to journal cleanup. */
  settled: Record<string, string>;
}

export interface PushResult {
  externalId: string;
  status: "created" | "updated" | "adopted" | "unchanged" | "stale" | "conflict" | "deleted" | "kept" | "removed";
  recipeId: string | null;
  version: number | null;
  message: string;
}

export interface PullRecipe {
  externalId: string | null;
  recipeId: string;
  version: number;
  updatedAt: string;
  draft: Omit<FccDraftJson, "photo">;
}

export interface PullResponse {
  serverTime: string;
  cursor: string;
  /** The household's category names, so both cookbooks offer one list. */
  categories?: string[];
  recipes: PullRecipe[];
  meals?: FccMeal[];
  deleted?:{externalId:string;recipeId:string|null}[];
  hasMore?:boolean;
}

export interface SyncSummary {
  pushed: number;
  pulled: number;
  conflicts: number;
  meals: FccMeal[];
  lastSyncAt: number;
}

export function emptySyncState(): FccSyncState {
  return {
    version: 1, pairing: null, cursor: null, lastSyncAt: null,
    known: {}, pending: {}, conflicts: [], plan: [], lastError: "", lastSummary: "", settled: {},
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function loadSyncState(): FccSyncState {
  let raw: string | null = null;
  try { raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY); }
  catch { return emptySyncState(); }
  if (!raw) return emptySyncState();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return emptySyncState(); }
  const item = asRecord(parsed);
  const state = emptySyncState();
  // Keep old HTTP pairings readable so the owner can repair their address without losing identity.
  // A saved token is accepted for reading and migration only; saveSyncState never writes it.
  const pairingEntry = asRecord(item.pairing);
  const pairingUrl = typeof pairingEntry.url === "string" ? pairingEntry.url.replace(/\/+$/, "") : "";
  if (pairingUrl) {
    let normalizedUrl: string | null = null;
    try { normalizedUrl = fccOrigin(pairingUrl, true); } catch { normalizedUrl = null; }
    if (normalizedUrl) {
      const legacyToken = asPairing(pairingEntry, true)?.token ?? "";
      const cachedToken = sessionPairing && sessionPairing.url === normalizedUrl ? sessionPairing.token : "";
      const token = cachedToken || legacyToken;
      if (token) state.pairing = { url: normalizedUrl, token };
    }
  }
  if (typeof item.cursor === "string") state.cursor = item.cursor;
  if (typeof item.lastSyncAt === "number") state.lastSyncAt = item.lastSyncAt;
  if (typeof item.lastError === "string") state.lastError = item.lastError;
  if (typeof item.lastSummary === "string") state.lastSummary = item.lastSummary;
  for (const [key, value] of Object.entries(asRecord(item.settled))) if (typeof value === "string") state.settled[key] = value;
  for (const [key, value] of Object.entries(asRecord(item.known))) {
    const entry = asRecord(value);
    if (typeof entry.recipeId !== "string" || typeof entry.version !== "number") continue;
    state.known[key] = {
      recipeId: entry.recipeId,
      version: entry.version,
      updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : "",
      phoneUpdatedAt:typeof entry.phoneUpdatedAt==='number'?entry.phoneUpdatedAt:undefined,
    };
  }
  for (const [key, value] of Object.entries(asRecord(item.pending))) {
    const entry = asRecord(value);
    if (typeof entry.externalId !== "string" || typeof entry.updatedAt !== "number") continue;
    state.pending[key] = {
      externalId: entry.externalId,
      updatedAt: entry.updatedAt,
      deletedAt: typeof entry.deletedAt === "number" ? entry.deletedAt : null,
      draft: entry.draft && typeof entry.draft === "object" ? entry.draft as FccDraftJson : undefined,
      adoptRecipeId: typeof entry.adoptRecipeId === "string" ? entry.adoptRecipeId : undefined,
      knownVersion: typeof entry.knownVersion === "number" ? entry.knownVersion : undefined,
      force: entry.force === true,
      journalRevision: typeof entry.journalRevision === "string" ? entry.journalRevision : undefined,
      title: typeof entry.title === "string" ? entry.title : undefined,
      localRecipe:entry.localRecipe&&typeof entry.localRecipe==='object'?entry.localRecipe as StoredRecipe:undefined,
    };
  }
  if (Array.isArray(item.conflicts)) {
    state.conflicts = item.conflicts.flatMap((value) => {
      const entry = asRecord(value);
      if (typeof entry.externalId !== "string") return [];
      return [{
        externalId: entry.externalId,
        title: typeof entry.title === "string" ? entry.title : "A recipe",
        version: typeof entry.version === "number" ? entry.version : 0,
        at: typeof entry.at === "number" ? entry.at : 0,
          recipeId:typeof entry.recipeId==='string'?entry.recipeId:null,
          deleted:entry.deleted===true,
      }];
    });
  }
  if (Array.isArray(item.plan)) {
    state.plan = item.plan.flatMap((value) => {
      const entry = asRecord(value);
      if (typeof entry.id !== "string" || typeof entry.date !== "string") return [];
      return [{
        id: entry.id,
        date: entry.date,
        mealType: typeof entry.mealType === "string" ? entry.mealType : "dinner",
        title: typeof entry.title === "string" ? entry.title : "",
        servings: typeof entry.servings === "number" ? entry.servings : null,
        baseServings: typeof entry.baseServings === "number" ? entry.baseServings : null,
        recipeExternalId: typeof entry.recipeExternalId === "string" ? entry.recipeExternalId : null,
        version: typeof entry.version === "number" ? entry.version : 0,
      }];
    });
  }
  return state;
}

export function saveSyncState(state: FccSyncState): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    // Recipe snapshots live transactionally in SQLite/IndexedDB, never in Web Storage.
    const pending = Object.fromEntries(Object.entries(state.pending).map(([id, entry]) => {
      if (!entry.journalRevision) return [id, entry]; // retained until legacy migration completes
      const { draft, localRecipe: _local, ...metadata } = entry;
      return [id, { ...metadata, title: entry.title ?? draft?.title }];
    }));
    // The bearer token belongs in Keystore-backed storage, never in Web Storage.
    const pairing = state.pairing ? { url: state.pairing.url } : null;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, pairing, pending }));
    if (state.pairing?.token) rememberSyncPairing(state.pairing);
    else if (!state.pairing) sessionPairing = null;
    return true;
  } catch { return false; }
}

function asPairing(value: unknown, allowLegacyHttp = false): FccPairing | null {
  const entry = asRecord(value);
  const url = typeof entry.url === "string" ? entry.url.replace(/\/+$/, "") : "";
  const token = typeof entry.token === "string" ? entry.token : "";
  if (token.length < 20 || token.length > 200 || !/^https?:\/\//i.test(url)) return null;
  try { return { url: fccOrigin(url, allowLegacyHttp), token }; } catch { return null; }
}

/** The one string a pairing QR carries. Nothing secret is ever a password. */
export function pairingToText(pairing: FccPairing): string {
  return PAIR_PREFIX + encodeURIComponent(JSON.stringify({ v: 1, url: pairing.url, token: pairing.token }));
}

/** Reads the scanned QR, a pasted payload, or a link with the token attached. */
export function pairingFromText(text: string): FccPairing | null {
  const value = (text || "").trim();
  if (!value) return null;
  if (value.startsWith(PAIR_PREFIX)) {
    try { return asPairing(JSON.parse(decodeURIComponent(value.slice(PAIR_PREFIX.length)))); }
    catch { return null; }
  }
  if (value.startsWith("{")) {
    try { return asPairing(JSON.parse(value)); } catch { return null; }
  }
  try {
    const url = new URL(value);
    const token = url.searchParams.get("fcc") ?? url.hash.replace(/^#/, "");
    if (/^https?:$/.test(url.protocol) && token) return asPairing({ url: url.origin, token });
  } catch { /* not a link */ }
  return null;
}

export function queueRecipe(
  state: FccSyncState,
  recipe: { id: string; updatedAt: number },
  draft: FccDraftJson,
): FccSyncState {
  const known = state.known[recipe.id];
  return {
    ...state,
    pending: {
      ...state.pending,
      [recipe.id]: {
        externalId: recipe.id,
        updatedAt: Math.max(recipe.updatedAt,Date.now(),(state.pending[recipe.id]?.updatedAt??0)+1,(known?.phoneUpdatedAt??0)+1),
        deletedAt: null,
        draft,
        localRecipe:'ingredients' in recipe ? recipe as StoredRecipe:undefined,
        adoptRecipeId: known?.recipeId,
        knownVersion: known?.version,
      },
    },
    conflicts: state.conflicts.filter((item) => item.externalId !== recipe.id),
  };
}

export function queueDelete(state: FccSyncState, id: string, at = Date.now()): FccSyncState {
  at=Math.max(at,(state.pending[id]?.updatedAt??0)+1,(state.known[id]?.phoneUpdatedAt??0)+1);
  return {
    ...state,
    pending: {
      ...state.pending,
      [id]: {
        externalId: id,
        updatedAt: at,
        deletedAt: at,
        adoptRecipeId: state.known[id]?.recipeId,
        knownVersion:state.known[id]?.version,
      },
    },
    conflicts: state.conflicts.filter((item) => item.externalId !== id),
  };
}

export function pendingCount(state: FccSyncState): number {
  return Object.keys(state.pending).length;
}

function sameRevision(a: FccPending, b: FccPending): boolean {
  if (a.journalRevision || b.journalRevision) return a.journalRevision === b.journalRevision && a.updatedAt === b.updatedAt && a.force === b.force && a.knownVersion === b.knownVersion && a.adoptRecipeId === b.adoptRecipeId && a.deletedAt === b.deletedAt;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function applyPushResults(state: FccSyncState, results: PushResult[], now = Date.now(), sent?:FccPending[]): FccSyncState {
  const next: FccSyncState = {
    ...state,
    pending: { ...state.pending },
    known: { ...state.known },
    conflicts: [...state.conflicts],
    settled: { ...state.settled },
  };
  for (const result of results) {
    const posted=sent?.find(item=>item.externalId===result.externalId),latest=next.pending[result.externalId];
    if(posted&&latest&&!sameRevision(posted,latest)){
      if(result.recipeId&&result.version!=null&&['created','updated','adopted','unchanged'].includes(result.status)){
        next.known[result.externalId]={...next.known[result.externalId],recipeId:result.recipeId,version:result.version,updatedAt:new Date(now).toISOString(),phoneUpdatedAt:posted.updatedAt};
        next.pending[result.externalId]={...latest,adoptRecipeId:result.recipeId,knownVersion:result.version};
      }
      continue;
    }
    if (result.status === "conflict" || result.status==='removed'&&!!latest?.draft) {
      if (!next.conflicts.some((item) => item.externalId === result.externalId)) {
        next.conflicts.push({
          externalId: result.externalId,
          title: next.pending[result.externalId]?.title ?? next.pending[result.externalId]?.draft?.title ?? "A recipe",
          version: result.version ?? 0,
          at: now,
          recipeId:result.recipeId??next.known[result.externalId]?.recipeId??null,
          deleted:result.status==='removed',
        });
      }
      continue;
    }
    // Unknown/failed statuses must never acknowledge an unsent local revision.
    if (!["created", "updated", "adopted", "unchanged", "stale", "deleted", "removed", "kept"].includes(result.status)) continue;
    const revision = posted?.journalRevision ?? latest?.journalRevision;
    if (revision) next.settled[result.externalId] = revision;
    delete next.pending[result.externalId];
    next.conflicts = next.conflicts.filter((item) => item.externalId !== result.externalId);
    if (result.recipeId && result.version != null && ["created", "updated", "adopted",'unchanged','stale'].includes(result.status)) {
      next.known[result.externalId] = {
        ...next.known[result.externalId],
        recipeId: result.recipeId,
        version: result.version,
        updatedAt: new Date(now).toISOString(),
        phoneUpdatedAt:posted?.updatedAt??latest?.updatedAt??next.known[result.externalId]?.phoneUpdatedAt,
      };
    }
    if (["deleted", "removed", "kept"].includes(result.status)) delete next.known[result.externalId];
  }
  return next;
}

export function pullRequest(state: FccSyncState): { since: string | null; known: Record<string, number>;knownRecipes:Record<string,string> } {
  const known: Record<string, number> = {};
  const knownRecipes:Record<string,string>={};
  for (const [externalId, entry] of Object.entries(state.known)){known[externalId] = entry.version;knownRecipes[externalId]=entry.recipeId;}
  return { since: state.cursor, known,knownRecipes };
}

function platformOf(url: string): string {
  if (!url) return "Text";
  try {
    const host = new URL(url).hostname;
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/i.test(host) ? host : "Text";
  } catch { return "Text"; }
}

function timeLabel(prepMinutes: number | null, cookMinutes: number | null): string {
  const parts: string[] = [];
  if (prepMinutes) parts.push(`Prep: ${prepMinutes} min`);
  if (cookMinutes) parts.push(`Cook: ${cookMinutes} min`);
  return parts.join(" · ").slice(0, 80);
}

/** A household recipe as a Reelcipe recipe. What this phone added (rating, cook history) is kept. */
export function remoteToLocal(
  remote: PullRecipe, id: string, existing?: StoredRecipe,
): (Recipe & { id: string }) | null {
  const draft = remote.draft;
  const ingredients = draft.ingredients
    .map((line) => [line.quantity, line.unit, line.name].filter(Boolean).join(" ").trim())
    .filter(Boolean)
    .slice(0, 80)
    .map((line) => line.slice(0, 600));
  const steps = draft.instructions.map((step) => step.trim()).filter(Boolean).slice(0, 60)
    .map((step) => step.slice(0, 2500));
  // Reelcipe needs at least one ingredient and one step; a half-written household
  // recipe is not imported until it can be cooked from.
  if (!ingredients.length || !steps.length) return null;
  // The household category is kept, so the recipe is filed on the same shelf on
  // this phone. FCC's "Miscellaneous" is stored as no category here, which is
  // how this cookbook shows the same thing.
  const category = cleanCategory(draft.category);
  return {
    ...(existing ?? {}),
    id,
    title: draft.title.slice(0, 180),
    ingredients,
    steps,
    servings: draft.servings.slice(0, 60),
    time: timeLabel(draft.prepMinutes, draft.cookMinutes),
    sourceUrl: draft.sourceUrl.slice(0, 2000),
    platform: platformOf(draft.sourceUrl),
    creator: draft.sourceAttribution.slice(0, 180),
    image: existing?.image ?? "",
    sourceText: existing?.sourceText ?? "",
    favourite: draft.favorite,
    notes: draft.notes.slice(0, 4000),
    category: category && category.toLowerCase() !== MISCELLANEOUS.toLowerCase() ? category : undefined,
  };
}

function knownIdFor(state: FccSyncState, recipeId: string): string | undefined {
  for (const [externalId, entry] of Object.entries(state.known)) {
    if (entry.recipeId === recipeId) return externalId;
  }
  return undefined;
}

/**
 * Recipes the household changed since this phone last looked. A recipe with a
 * change still waiting to be sent is left alone: its own push settles it, and a
 * two-sided edit becomes a conflict the cook decides.
 */
export function applyPull(
  state: FccSyncState,
  response: PullResponse,
  local: StoredRecipe[],
  options: { now?: number; newId?: () => string } = {},
): { saves: (Recipe & { id: string })[]; removes:string[]; state: FccSyncState } {
  const now = options.now ?? Date.now();
  const newId = options.newId ?? (() => crypto.randomUUID());
  const byId = new Map(local.map((recipe) => [recipe.id, recipe]));
  const saves: (Recipe & { id: string })[] = [];
  const removes:string[]=[];
  const next: FccSyncState = {
    ...state,
    known: { ...state.known },
    conflicts:[...state.conflicts],
    plan: response.meals ?? state.plan,
    cursor: response.cursor,
    lastSyncAt: now,
    lastError: "",
  };
  for(const removed of response.deleted??[]){
    const id=removed.externalId;
    if(next.pending[id]){
      if(!next.conflicts.some(item=>item.externalId===id))next.conflicts.push({externalId:id,title:next.pending[id].title??next.pending[id].draft?.title??'A recipe',version:0,at:now,recipeId:removed.recipeId??next.known[id]?.recipeId??null,deleted:true});
    }else{removes.push(id);delete next.known[id];next.conflicts=next.conflicts.filter(item=>item.externalId!==id);}
  }

  for (const remote of response.recipes) {
    const externalId = remote.externalId ?? knownIdFor(next, remote.recipeId) ?? newId();
    if (next.pending[externalId]) continue;
    if (next.known[externalId]?.version === remote.version) continue;
    const existing = byId.get(externalId);
    const converted = remoteToLocal(remote, externalId, existing);
    // Still record the version: a recipe with nothing cookable yet must not be
    // re-sent on every sync.
    next.known[externalId] = { ...next.known[externalId],recipeId: remote.recipeId, version: remote.version, updatedAt: remote.updatedAt };
    if (converted) saves.push(converted);
  }
  return { saves, removes,state: next };
}

/** "Keep my copy" after a conflict: the next push is allowed to win. */
export function keepMine(state: FccSyncState, externalId: string, now = Date.now()): FccSyncState {
  const queued = state.pending[externalId];
  if (!queued) return state;
  return {
    ...state,
    pending: { ...state.pending, [externalId]: { ...queued, adoptRecipeId:state.conflicts.find(item=>item.externalId===externalId)?.recipeId??queued.adoptRecipeId,force: true, updatedAt: Math.max(queued.updatedAt+1, now) } },
    conflicts: state.conflicts.filter((item) => item.externalId !== externalId),
  };
}

/** "Use Family Command Center's copy": drop the queued edit and take theirs on the next pull. */
export function useRemote(state: FccSyncState, externalId: string): FccSyncState {
  const pending = { ...state.pending };
  const known = { ...state.known };
  const settled = { ...state.settled };
  if (pending[externalId]?.journalRevision) settled[externalId] = pending[externalId].journalRevision;
  delete pending[externalId];
  const conflict=state.conflicts.find(item=>item.externalId===externalId);
  if(conflict?.recipeId)known[externalId]={...known[externalId],recipeId:conflict.recipeId,version:0,updatedAt:''};
  else if(known[externalId])known[externalId]={...known[externalId],version:0};
  return {
    ...state,
    pending,
    known,
    settled,
    cursor:null,
    conflicts: state.conflicts.filter((item) => item.externalId !== externalId),
  };
}

export function summarize(state: FccSyncState, pushed: number, pulled: number): SyncSummary {
  return {
    pushed,
    pulled,
    conflicts: state.conflicts.length,
    meals: state.plan,
    lastSyncAt: state.lastSyncAt ?? Date.now(),
  };
}
