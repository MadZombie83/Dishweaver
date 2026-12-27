import { fccOrigin } from "./fcc-url";
import { listLibrary, saveRemoteRecipe, removeRecipe, readSyncChanges, trackSyncChanges, acknowledgeSyncChanges, type StoredRecipe } from "./local-store";
import {
  emptySyncState, keepMine, loadSyncState, pairingFromText, rememberSyncPairing,
  saveSyncState, storedPairing, useRemote,
  type FccPairing, type FccSyncState, type SyncSummary,
} from "./fcc-sync";
import { createSyncWorker } from "./fcc-worker";
import { syncTokenVault } from "./fcc-token";

/**
 * The part of sync that touches this phone and the network.
 *
 * Changes are queued on the device the moment a recipe is saved, edited or
 * deleted, so the cook can keep working with no signal. `autoSync` drains that
 * queue whenever the app is open and the server answers; a failure leaves the
 * queue exactly as it was and is shown, not swallowed.
 *
 * The pairing bearer token is never stored in WebView localStorage. A paired
 * install from an older release is migrated once into Android Keystore-backed
 * storage. If that migration cannot finish, sync stops and asks for a fresh
 * pairing; the cookbook in SQLite is never changed by this code.
 */

const DEVICE_NAME = "Dishweaver phone";
const REPAIR_KEY = "reelcipe-fcc-sync-repair";
const PAIR_UNPROTECTED = "Dishweaver couldn't protect your Family Command Center pairing on this phone. Your recipes are safe. Pair again to resume sync.";
const PAIR_LOST = "Dishweaver couldn't unlock your Family Command Center pairing on this phone. Your recipes are safe. Pair again to resume sync.";
let volatileSyncError = "";
let repairMessage = readRepairMessage();
let syncReadyPromise: Promise<void> | undefined;

function readRepairMessage(): string {
  try { return typeof localStorage === "undefined" ? "" : localStorage.getItem(REPAIR_KEY) || ""; } catch { return ""; }
}

function clearRepair(): void {
  repairMessage = "";
  try { if (typeof localStorage !== "undefined") localStorage.removeItem(REPAIR_KEY); } catch { /* the next pairing still clears it */ }
}

/** Stops sync for this phone without touching the cookbook and explains that pairing is needed again. */
function repairPairing(message: string): void {
  rememberSyncPairing(null);
  volatileSyncError = "";
  try { if (typeof localStorage !== "undefined") localStorage.removeItem("reelcipe-fcc-sync"); } catch { /* recipes stay in SQLite */ }
  repairMessage = message;
  try { if (typeof localStorage !== "undefined") localStorage.setItem(REPAIR_KEY, message); } catch { /* still shown for this session */ }
}

/** Rewrites the saved state without the legacy plaintext token; keeps the URL and runtime token. */
function stripLegacyToken(): boolean {
  const state = loadSyncState();
  if (!state.pairing) return false;
  return saveSyncState(state);
}

async function hydrateSync(): Promise<void> {
  const stored = storedPairing();
  const secure = await syncTokenVault.read();
  if (stored?.token) {
    // A paired install from before Keystore storage: move the token out of Web Storage once.
    if (secure.status === "ok" && secure.token) {
      rememberSyncPairing({ url: stored.url, token: secure.token });
      if (!stripLegacyToken()) { repairPairing(PAIR_UNPROTECTED); return; }
      clearRepair();
      return;
    }
    if (await syncTokenVault.write(stored.token)) {
      rememberSyncPairing({ url: stored.url, token: stored.token });
      if (!stripLegacyToken()) {
        await syncTokenVault.clear();
        rememberSyncPairing(null);
        repairPairing(PAIR_UNPROTECTED);
        return;
      }
      clearRepair();
      return;
    }
    repairPairing(PAIR_UNPROTECTED);
    return;
  }
  if (stored?.url) {
    if (secure.status === "ok" && secure.token) {
      rememberSyncPairing({ url: stored.url, token: secure.token });
      clearRepair();
      return;
    }
    repairPairing(PAIR_LOST);
    return;
  }
  // No server address is saved. Clear an orphaned secure token so it cannot linger.
  rememberSyncPairing(null);
  if (secure.status === "ok" && secure.token) await syncTokenVault.clear();
}

/** Loads or migrates the pairing token before any sync operation. Safe to call repeatedly. */
export function syncReady(): Promise<void> {
  syncReadyPromise ??= hydrateSync().catch(() => {
    if (storedPairing()) repairPairing(PAIR_LOST);
  });
  return syncReadyPromise;
}

async function call<T>(
  base: string, path: string, method: "GET" | "POST", body: unknown, token: string,
): Promise<T> {
  const origin = fccOrigin(base);
  let response: Response;
  try {
    response = await fetch(`${origin}${path}`, {
      method,
      signal: AbortSignal.timeout(12000),
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Family Command Center couldn't be reached. Your changes stay on this phone and sync when it reconnects.");
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(payload?.message || `Family Command Center refused the sync (${response.status}).`);
  }
  if (response.status === 204) return {} as T;
  return await response.json() as T;
}

const normalizeUrl = fccOrigin;

export function currentSyncState(): FccSyncState {
  const state = loadSyncState();
  // Remove legacy unpaired outboxes without touching recipes or other preferences.
  if (!state.pairing && Object.keys(state.pending).length) {
    try { localStorage.removeItem("reelcipe-fcc-sync"); } catch { /* saving a recipe remains independent */ }
    const empty = emptySyncState();
    const lost = volatileSyncError || repairMessage;
    if (lost) empty.lastError = lost;
    return empty;
  }
  const message = volatileSyncError || (!state.pairing ? repairMessage : "");
  return message ? { ...state, lastError: message } : state;
}

export function isPaired(): boolean {
  return loadSyncState().pairing !== null;
}

/** The database already committed the recipe and journal together. These only schedule delivery. */
export function queueSavedRecipe(_recipe?: StoredRecipe): void { currentSyncState(); scheduleSync(); }
export function queueDeletedRecipe(_id?: string): void { currentSyncState(); scheduleSync(); }

interface PairResponse {
  token: string;
  householdName: string;
  profileName: string;
}

async function storePairing(base: string, token: string): Promise<void> {
  const changes = await readSyncChanges();
  await acknowledgeSyncChanges(changes.map(({ id, revision }) => ({ id, revision })));
  if (!(await syncTokenVault.write(token))) {
    throw new Error("Dishweaver couldn't protect the Family Command Center pairing on this phone. Your recipes are safe. Try pairing again.");
  }
  rememberSyncPairing({ url: base, token });
  const saved = saveSyncState({
    ...emptySyncState(),
    pairing: { url: base, token },
    // A fresh pairing starts from nothing: the server decides what already exists.
    cursor: null,
    lastSyncAt: null,
    known: {},
    plan:[],
    pending: {},
    conflicts: [],
    lastError: "",
    lastSummary: "",
  });
  if (!saved) {
    rememberSyncPairing(null);
    await syncTokenVault.clear();
    throw new Error("Your cookbook changes are kept locally, but FCC sync status could not be stored. Free some storage and sync again.");
  }
  volatileSyncError = "";
  clearRepair();
}

export async function pairFromPayloadText(text: string): Promise<PairResponse> {
  await syncReady();
  const pairing = pairingFromText(text);
  if (!pairing) {
    throw new Error("That isn't a Family Command Center pairing code. Show a new QR code and scan it again.");
  }
  const response = await call<PairResponse>(pairing.url, "/api/reelcipe/pair", "POST", { token: pairing.token, name: DEVICE_NAME }, "");
  await storePairing(pairing.url, response.token);
  return response;
}

export async function pairWithCode(serverUrl: string, code: string, name = DEVICE_NAME): Promise<PairResponse> {
  await syncReady();
  const base = normalizeUrl(serverUrl);
  const digits = code.trim();
  if (!/^\d{6}$/.test(digits)) throw new Error("Enter the six-digit pairing code shown in Family Command Center.");
  const response = await call<PairResponse>(base, "/api/reelcipe/pair", "POST", { code: digits, name }, "");
  await storePairing(base, response.token);
  return response;
}

/**
 * Point an existing pairing at a different address.
 *
 * The token is the pairing, not the address. A phone paired while it was on the
 * household Wi-Fi can be holding a LAN address that stops answering as soon as
 * it leaves, and pairing again to fix that would send every recipe over a new
 * link and duplicate them in the household cookbook. This keeps the same token,
 * the same recipe links and the same waiting changes, and only moves the
 * address after the server there answers for this phone.
 */
export async function updateServerAddress(serverUrl: string): Promise<string> {
  await syncReady();
  const state = loadSyncState();
  const pairing = state.pairing;
  if (!pairing) throw new Error("Pair this phone with Family Command Center before choosing a server address.");
  const base = normalizeUrl(serverUrl);
  if (base === pairing.url) return base;
  try {
    await call<unknown>(base, "/api/reelcipe/state", "GET", undefined, pairing.token);
  } catch (failure) {
    throw new Error(`${(failure as Error).message} Nothing changed; this phone still uses ${pairing.url}.`);
  }
  const latest = loadSyncState();
  if (latest.pairing?.token !== pairing.token || latest.pairing.url !== pairing.url) throw new Error("The connection changed. Reopen the address form and try again.");
  persist({ ...latest, pairing: { ...latest.pairing, url: base }, lastError: "" });
  return base;
}

export function unpair(): void {
  clearTimeout(scheduled);
  const hadPairing = loadSyncState().pairing !== null;
  persist(emptySyncState());
  volatileSyncError = "";
  clearRepair();
  if (hadPairing) void syncTokenVault.clear();
}

export interface RemoteState {
  householdName: string;
  profileName: string;
  canEdit: boolean;
}

export async function fetchRemoteState(): Promise<RemoteState | null> {
  await syncReady();
  const pairing = loadSyncState().pairing as FccPairing | null;
  if (!pairing) return null;
  try {
    const response = await call<{
      household?: { name?: string }; profile?: { displayName?: string }; canEdit?: boolean;
    }>(pairing.url, "/api/reelcipe/state", "GET", undefined, pairing.token);
    return {
      householdName: response.household?.name ?? "Family Command Center",
      profileName: response.profile?.displayName ?? "",
      canEdit: response.canEdit !== false,
    };
  } catch { return null; }
}

/**
 * Send what changed here, then take what changed there. A first sync also sends
 * the recipes already on this phone, so pairing merges both cookbooks instead of
 * leaving them side by side.
 */
function persist(state:FccSyncState):void {
  if(!saveSyncState(state))throw new Error("Your cookbook changes are kept locally, but FCC sync status could not be stored. Free some storage and sync again.");
}
const worker=createSyncWorker({
  load:loadSyncState, save:persist,
  list:async()=>(await listLibrary()).recipes,
  write: saveRemoteRecipe, remove: id => removeRecipe(id, { sync: false, guardPending: true }),
  journal: { list: readSyncChanges, read: ids => readSyncChanges(ids), track: trackSyncChanges, acknowledge: acknowledgeSyncChanges },
  request:<T>(url:string,token:string,path:string,body:unknown)=>call<T>(url,path,'POST',body,token),
});
let scheduled:ReturnType<typeof setTimeout>|undefined;
function scheduleSync():void {
  if(!isPaired())return;
  clearTimeout(scheduled);
  scheduled=setTimeout(()=>{scheduled=undefined;void autoSync();},500);
}
export async function syncNow():Promise<SyncSummary>{
  await syncReady();
  try { const result = await worker.sync(); volatileSyncError = ""; return result; }
  catch (error) { volatileSyncError = error instanceof Error ? error.message : "The sync did not finish."; throw error; }
  // The cookbook draws its sync line from the state the worker just saved, so it
  // is told about a failed sync too. Otherwise a queued sync that fails in the
  // background leaves the last successful time on screen with no reason given.
  finally{if(typeof window!=='undefined')window.dispatchEvent(new Event('reelcipe:fcc-sync-complete'));}
}

/** Background runs never interrupt the cookbook; the dialog shows any problem. */
export async function autoSync(): Promise<SyncSummary | null> {
  await syncReady();
  if (!isPaired()) return null;
  try { return await syncNow(); }
  catch { return null; }
}

export function resolveKeepMine(externalId: string): void {
  persist(keepMine(loadSyncState(), externalId));
}

export function resolveUseRemote(externalId: string): void {
  persist(useRemote(loadSyncState(), externalId));
}
