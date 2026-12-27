import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { readCover, recipeSchema, recipeIdSchema, recipeCollectionsWithinBounds, type Recipe, type PostRead } from "./recipe";
import { parseRecipeUrl } from "./platforms";
import { readableRecipes, type UnreadableRecipe } from "./library";
import { z } from "zod";
import { hasStoredPairing } from "./fcc-sync";
import type { SyncChange, SyncReceipt } from "./sync-journal";
import type { VideoEvidence } from "./video-evidence";

export const native = Capacitor.isNativePlatform();
export type StoredRecipe = Recipe & { id: string; createdAt: number; updatedAt: number };
export type PhoneAiStatus = { status: "available" | "downloadable" | "downloading" | "unavailable"; device: string; model: string };
export type PhoneAiDownload = { totalBytes: number; downloadedBytes: number; complete: boolean };
export type QwenStatus = PhoneAiStatus & { phase: string; totalBytes: number; downloadedBytes: number; storedBytes?: number };
export type QwenDownload = PhoneAiDownload & { phase: "downloading" | "verifying" | "ready" };
export type SpeechStatus = { status: string; mode: string; message?: string };
export type SpeechDownload = { mode: string; downloadedBytes: number; totalBytes: number; complete: boolean };
export type FccStatus = { configured: boolean; connected: boolean; baseUrl?: string; profileName?: string; householdName?: string; canEdit?: boolean; expired?: boolean };
export type FccUpload = { ok: boolean; status: number; id?: string; code?: string; message?: string };
export type SpeechTranscript = VideoEvidence & { transcript?: string; segments?: string[]; segmentStartMs?: number[]; rangeStartMs?: number; rangeEndMs?: number; completed?: boolean; truncated?: boolean; noSpeech?: boolean; needsPermission?: boolean; needsSetup?: boolean; status?: string; mode?: string; message?: string; errorCode?: string; bytes?: number; durationMs?: number; elapsedMs?: number };
interface NativeCookbook {
  list(): Promise<{ recipes: StoredRecipe[]; skipped?: number }>;
  save(options: { recipe: StoredRecipe; trackSync?: boolean; guardPending?: boolean }): Promise<{ recipe: StoredRecipe; skipped?: boolean }>;
  remove(options: { id: string; trackSync?: boolean; guardPending?: boolean }): Promise<{ skipped?: boolean }>;
  readSyncChanges(options?: { ids?: string[] }): Promise<{ changes: SyncChange[] }>;
  trackSyncChanges(options: { ids: string[] }): Promise<void>;
  acknowledgeSyncChanges(options: { receipts: SyncReceipt[] }): Promise<void>;
  removeUnreadable(options: { ids: string[] }): Promise<{ count: number }>;
  restore(options: { recipes: StoredRecipe[]; trackSync?: boolean }): Promise<{ count: number }>;
  exportBackup(options: { content: string; name: string }): Promise<{ cancelled?: boolean }>;
  fetchSource(options: { url: string }): Promise<{ html: string; finalUrl: string }>;
  fccStatus(): Promise<FccStatus>;
  fccConnect(options: { baseUrl: string; profileId: string; secret: string }): Promise<FccStatus>;
  fccSignOut(): Promise<FccStatus>;
  fccUpload(options: { recipe: string }): Promise<FccUpload>;
  getSyncToken(): Promise<{ status: string; token?: string }>;
  setSyncToken(options: { token: string }): Promise<{ stored?: boolean }>;
  clearSyncToken(): Promise<{ cleared?: boolean }>;
  scanVideo(): Promise<{ text: string; videoFrames?: { startMs: number; text: string; enhanced?: string }[]; videoTextIncomplete?: boolean; videoTextMessage?: string; covers?: string[]; cancelled?: boolean }>;
  scanImages(): Promise<{ texts?: string[]; covers?: string[]; cancelled?: boolean }>;
  captureImage(): Promise<{ texts?: string[]; covers?: string[]; cancelled?: boolean }>;
  pickCover(): Promise<{ cover?: string; cancelled?: boolean }>;
  fetchCoverImage(options: { url: string }): Promise<{ cover?: string }>;
  shareText(options: { text: string; title?: string }): Promise<void>;
  setAwake(options: { on: boolean }): Promise<void>;
  readPublicPost(options: { sourceUrl: string; automatic?: boolean; caption?: string }): Promise<PostRead>;
  readPostImages(options: { urls: string[] }): Promise<{ slides?: PostRead["slides"]; slidesComplete?: boolean }>;
  readSharedText(): Promise<{ text: string }>;
  aiStatus(): Promise<PhoneAiStatus>;
  downloadAi(): Promise<PhoneAiStatus>;
  analyzeRecipe(options: { text: string; ingredientText?: string }): Promise<{ json: string }>;
  analyzeSections(options: { segments: { startMs: number; text: string }[]; durationMs?: number }): Promise<{ json: string }>;
  cancelAi(): Promise<void>;
  qwenStatus(): Promise<QwenStatus>;
  downloadQwen(): Promise<QwenStatus>;
  cancelQwen(): Promise<void>;
  removeQwen(): Promise<QwenStatus>;
  analyzeQwenRecipe(options: { text: string; ingredientText?: string }): Promise<{ json: string }>;
  analyzeQwenSections(options: { segments: { startMs: number; text: string }[]; durationMs?: number }): Promise<{ json: string }>;
  speechStatus(options: { mode: number }): Promise<SpeechStatus>;
  downloadSpeech(options: { mode: number }): Promise<SpeechStatus>;
  requestSpeechPermission(): Promise<{ granted: boolean }>;
  transcribeMedia(options: { url: string; sourceUrl: string; readVideoText?: boolean; startMs?: number; endMs?: number }): Promise<SpeechTranscript>;
  addListener(event: "sharedRecipe", listener: () => void): Promise<PluginListenerHandle>;
  addListener(event: "aiDownload", listener: (progress: PhoneAiDownload) => void): Promise<PluginListenerHandle>;
  addListener(event: "qwenDownload", listener: (progress: QwenDownload) => void): Promise<PluginListenerHandle>;
  addListener(event: "speechDownload", listener: (progress: SpeechDownload) => void): Promise<PluginListenerHandle>;
}
export const LocalCookbook = registerPlugin<NativeCookbook>("LocalCookbook");
const storedSchema = recipeSchema.extend({ id: recipeIdSchema, createdAt: z.number().int().nonnegative(), updatedAt: z.number().int().nonnegative() });
const backupSchema = z.object({ format: z.literal("reelcipe-backup"), version: z.literal(1), recipes: z.array(storedSchema).max(2000) });

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("reelcipe-local-cookbook", 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("recipes")) db.createObjectStore("recipes", { keyPath: "id" });
      if (!db.objectStoreNames.contains("syncChanges")) db.createObjectStore("syncChanges", { keyPath: "id" });
      if (!db.objectStoreNames.contains("syncSnapshots")) db.createObjectStore("syncSnapshots", { keyPath: "id" });
    };
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined; }; resolve(request.result); };
    request.onerror = () => { database = undefined; reject(new Error("Your device's recipe storage couldn't be opened.")); };
    request.onblocked = () => { database = undefined; reject(new Error("Close other Dishweaver windows and try again.")); };
  });
  return database;
}
async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("recipes", mode); let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onerror = tx.onabort = () => reject(new Error("Recipes couldn't be saved on this device. Check available storage."));
    try { operation(tx.objectStore("recipes"), result => { value = result; }); }
    catch (error) { tx.abort(); reject(error); }
  });
}
function newChange(id: string, recipe?: StoredRecipe): SyncChange {
  return { id, revision: crypto.randomUUID(), at: Date.now(), deleted: !recipe, title: recipe?.title };
}
async function journalTransaction<T>(operation: (recipes: IDBObjectStore, changes: IDBObjectStore, done: (value: T) => void, snapshots: IDBObjectStore) => void): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["recipes", "syncChanges", "syncSnapshots"], "readwrite");
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onerror = tx.onabort = () => reject(new Error("Recipes couldn't be saved on this device. Check available storage."));
    try { operation(tx.objectStore("recipes"), tx.objectStore("syncChanges"), result => { value = result; }, tx.objectStore("syncSnapshots")); }
    catch (error) { tx.abort(); reject(error); }
  });
}
export async function readSyncChanges(ids?: string[]): Promise<SyncChange[]> {
  if (native) return (await LocalCookbook.readSyncChanges(ids ? { ids } : {})).changes;
  return journalTransaction<SyncChange[]>((_recipes, changes, done, snapshots) => {
    const request = changes.getAll();
    request.onsuccess = () => {
      const rows: SyncChange[] = ids ? request.result.filter((row: SyncChange) => ids.includes(row.id)) : request.result;
      if (ids) for (const row of rows) {
        const snapshot = snapshots.get(row.id);
        snapshot.onsuccess = () => { if (snapshot.result) row.recipe = snapshot.result.recipe; };
      }
      done(rows);
    };
  });
}
/** Migrate legacy pending entries / stage the first pairing without replacing a newer journal revision. */
export async function trackSyncChanges(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (native) { await LocalCookbook.trackSyncChanges({ ids }); return; }
  await journalTransaction<void>((recipes, changes, done, snapshots) => {
    for (const id of ids) {
      const existing = changes.get(id);
      existing.onsuccess = () => {
        if (existing.result) return;
        const row = recipes.get(id);
        row.onsuccess = () => { changes.put(newChange(id, row.result)); if (row.result) snapshots.put({ id, recipe: row.result }); else snapshots.delete(id); };
      };
    }
    done(undefined);
  });
}
/** Compare-and-delete protects edits that finish while a server acknowledgement is in flight. */
export async function acknowledgeSyncChanges(receipts: SyncReceipt[]): Promise<void> {
  if (!receipts.length) return;
  if (native) { await LocalCookbook.acknowledgeSyncChanges({ receipts }); return; }
  await journalTransaction<void>((_recipes, changes, done, snapshots) => {
    for (const receipt of receipts) {
      const request = changes.get(receipt.id);
      request.onsuccess = () => { if (request.result?.revision === receipt.revision) { changes.delete(receipt.id); snapshots.delete(receipt.id); } };
    }
    done(undefined);
  });
}

function withCover(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const recipe = { ...(input as Record<string, unknown>) };
  recipe.image = readCover(recipe.image);
  return recipe;
}
function cleanRecipe(input: unknown): StoredRecipe {
  if (!recipeCollectionsWithinBounds(input)) throw new Error("Recipe has too many lines.");
  const parsed = storedSchema.parse(withCover(input));
  if (parsed.sourceUrl) {
    try { const source = parseRecipeUrl(parsed.sourceUrl); parsed.sourceUrl = source.url; parsed.platform = source.platform; }
    catch { parsed.sourceUrl = ""; parsed.platform = "Text"; }
  } else parsed.platform = "Text";
  return parsed;
}
export async function listLibrary(): Promise<{ recipes: StoredRecipe[]; skipped: number; unreadable: UnreadableRecipe[] }> {
  const stored: { recipes: unknown[]; skipped?: number } = native ? await LocalCookbook.list() : { recipes: await transaction<unknown[]>("readonly", (store, done) => { const request = store.getAll(); request.onsuccess = () => done(request.result); }) };
  const { recipes, unreadable, skipped } = readableRecipes(stored.recipes, cleanRecipe);
  return { recipes: recipes.sort((a, b) => b.updatedAt - a.updatedAt), skipped: skipped + (stored.skipped ?? 0), unreadable };
}
async function writeRecipe(input: Recipe, options: { touch?: boolean; sync?: boolean; guardPending?: boolean } = {}): Promise<StoredRecipe | null> {
  if (!recipeCollectionsWithinBounds(input)) throw new Error("Recipe has too many lines.");
  const parsed = recipeSchema.safeParse(withCover(input));
  if (!parsed.success) throw new Error("Add a recipe name, at least one ingredient and one cooking step. Keep individual lines reasonably short.");
  const previous = input.id ? (await listLibrary()).recipes.find(recipe => recipe.id === input.id) : undefined;
  const now = Date.now();
  // Favourites, ratings, notes and cook history must not move a recipe in "recently updated".
  const updatedAt = options.touch === false && previous ? previous.updatedAt : now;
  const recipe = cleanRecipe({ ...parsed.data, id: input.id || crypto.randomUUID(), createdAt: previous?.createdAt ?? now, updatedAt });
  const trackSync = options.sync !== false && hasStoredPairing();
  if (native) {
    const result = await LocalCookbook.save({ recipe, trackSync, guardPending: options.guardPending });
    return result.skipped ? null : result.recipe;
  }
  return journalTransaction<StoredRecipe | null>((store, changes, done, snapshots) => {
    const write = () => {
      store.put(recipe);
      if (trackSync) { changes.put(newChange(recipe.id, recipe)); snapshots.put({ id: recipe.id, recipe }); }
      done(recipe);
    };
    if (options.guardPending) {
      const request = changes.get(recipe.id);
      request.onsuccess = () => request.result ? done(null) : write();
    } else write();
  });
}
export async function saveRecipe(input: Recipe, options: { touch?: boolean; sync?: boolean } = {}): Promise<StoredRecipe> {
  return (await writeRecipe(input, options))!;
}
export async function saveRemoteRecipe(input: Recipe): Promise<boolean> {
  return !!await writeRecipe(input, { touch: false, sync: false, guardPending: true });
}
export async function removeRecipe(id: string, options: { sync?: boolean; guardPending?: boolean } = {}): Promise<boolean> {
  recipeIdSchema.parse(id);
  const trackSync = options.sync !== false && hasStoredPairing();
  if (native) return !(await LocalCookbook.remove({ id, trackSync, guardPending: options.guardPending }))?.skipped;
  return journalTransaction<boolean>((store, changes, done, snapshots) => {
    const remove = () => {
      store.delete(id);
      if (trackSync) { changes.put(newChange(id)); snapshots.delete(id); }
      done(true);
    };
    if (options.guardPending) {
      const request = changes.get(id);
      request.onsuccess = () => request.result ? done(false) : remove();
    } else remove();
  });
}
export async function removeUnreadable(): Promise<number> {
  // The device also clears rows it could never hand over because their JSON is unreadable.
  if (native) {
    const { unreadable } = await listLibrary();
    return (await LocalCookbook.removeUnreadable({ ids: unreadable.map(entry => String(entry.key)) })).count;
  }
  return transaction<number>("readwrite", (store, done) => {
    let count = 0;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(count); return; }
      try { cleanRecipe(cursor.value); } catch { cursor.delete(); count += 1; }
      cursor.continue();
    };
  });
}
export function parseBackup(text: string): StoredRecipe[] {
  if (text.length > 20000000) throw new Error("Choose a Dishweaver or Reelcipe backup under 20 MB.");
  let data: unknown; try { data = JSON.parse(text); } catch { throw new Error("That file isn't a valid Dishweaver or Reelcipe backup."); }
  // A cover in an older or foreign backup may be a post address that has expired:
  // drop that address rather than rejecting the whole cookbook.
  const entries = data && typeof data === "object" ? (data as { recipes?: unknown }).recipes : undefined;
  if (Array.isArray(entries)) {
    if (entries.length > 2000 || entries.some(entry => !recipeCollectionsWithinBounds(entry))) throw new Error("That backup has too many recipes or recipe lines. No recipes were changed.");
    (data as { recipes: unknown[] }).recipes = entries.map(withCover);
  }
  const parsed = backupSchema.safeParse(data);
  if (!parsed.success) throw new Error("That file isn't a supported Dishweaver or Reelcipe backup. No recipes were changed.");
  // A backup carries real links or none: an unsafe address rejects the file instead of being quietly dropped.
  for (const recipe of parsed.data.recipes) if (recipe.sourceUrl) {
    try { parseRecipeUrl(recipe.sourceUrl); } catch { throw new Error("That file isn't a supported Dishweaver or Reelcipe backup. No recipes were changed."); }
  }
  const recipes = parsed.data.recipes.map(cleanRecipe);
  if (new Set(recipes.map(recipe => recipe.id)).size !== recipes.length) throw new Error("The backup contains duplicate recipe IDs. No recipes were changed.");
  return recipes;
}
export async function restoreBackup(text: string) {
  const recipes = parseBackup(text);
  const trackSync = hasStoredPairing();
  if (native) return (await LocalCookbook.restore({ recipes, trackSync })).count;
  return journalTransaction<number>((store, changes, done, snapshots) => {
    let count = 0; let remaining = recipes.length;
    if (!remaining) { done(0); return; }
    // Queue writes inside the read callbacks so the entire merge stays atomic.
    for (const recipe of recipes) { const request = store.get(recipe.id); request.onsuccess = () => { if (!request.result) { store.add(recipe); if (trackSync) { changes.put(newChange(recipe.id, recipe)); snapshots.put({ id: recipe.id, recipe }); } count++; } if (--remaining === 0) done(count); }; }
  });
}
export async function exportRecipes(recipes: Recipe[], name = "dishweaver-backup.json") {
  const saved = (await listLibrary()).recipes;
  const ids = new Set(recipes.map(recipe => recipe.id));
  const content = JSON.stringify({ format: "reelcipe-backup", version: 1, recipes: saved.filter(recipe => ids.has(recipe.id)) }, null, 2);
  if (native) return LocalCookbook.exportBackup({ content, name });
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  return {};
}
