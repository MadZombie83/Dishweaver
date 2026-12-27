"use client";

import { useCallback, useEffect, useState } from "react";
import { Camera, Check, CircleAlert, LoaderCircle, LogOut, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FccScan } from "@/components/fcc-scan";
import {
  currentSyncState, fetchRemoteState, isPaired, pairFromPayloadText, pairWithCode,
  resolveKeepMine, resolveUseRemote, syncNow, syncReady, unpair, updateServerAddress, type RemoteState,
} from "@/lib/fcc-auto";
import type { FccMeal, FccSyncState } from "@/lib/fcc-sync";

type Busy = "" | "sync" | "pair" | "code" | "leave" | "address";

function dayLabel(date: string): string {
  const value = new Date(`${date}T12:00:00`);
  return Number.isNaN(value.getTime())
    ? date
    : value.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function servingsLabel(meal: FccMeal): string {
  if (meal.servings == null) return "";
  return meal.baseServings && meal.baseServings !== meal.servings
    ? `${meal.servings} servings (recipe makes ${meal.baseServings})`
    : `${meal.servings} servings`;
}

function planDays(meals: FccMeal[]): [string, FccMeal[]][] {
  const groups = new Map<string, FccMeal[]>();
  for (const meal of meals) {
    const list = groups.get(meal.date) ?? [];
    list.push(meal);
    groups.set(meal.date, list);
  }
  return [...groups.entries()].slice(0, 8);
}

/**
 * Pairing, sync status and the household meal plan.
 *
 * Pairing happens once, by QR or by the six-digit fallback. After that the
 * cookbook syncs on its own; this screen is where the cook can see what is
 * waiting, settle a recipe edited in both places, and read the plan the
 * household server owns.
 */
export function FccDialog({ open, onOpenChange, onSynced }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSynced?: () => void;
}) {
  const [state, setState] = useState<FccSyncState>(() => currentSyncState());
  const [paired, setPaired] = useState(false);
  const [remote, setRemote] = useState<RemoteState | null>(null);
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [editingAddress, setEditingAddress] = useState(false);
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState("");

  const refresh = useCallback(() => {
    setState(currentSyncState());
    setPaired(isPaired());
    void fetchRemoteState().then(setRemote);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(""); setMessage(""); setScanning(false); setManual(false); setCode("");
    setEditingAddress(false); setAddressError("");
    refresh();
    void syncReady().then(() => { if (active) refresh(); });
    return () => { active = false; };
  }, [open, refresh]);

  async function runSync() {
    setBusy("sync"); setError("");
    try {
      const result = await syncNow();
      setMessage(result.pushed || result.pulled
        ? `${result.pushed} sent · ${result.pulled} received from Family Command Center.`
        : "Everything is up to date.");
      onSynced?.();
    } catch (failure) {
      setError((failure as Error).message);
    } finally { refresh(); setBusy(""); }
  }

  async function pair(text: string) {
    setBusy("pair"); setError(""); setMessage("");
    try {
      const result = await pairFromPayloadText(text);
      setScanning(false); setManual(false);
      setMessage(`Paired with ${result.householdName}. Sending your recipes…`);
      refresh();
      await runSync();
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setBusy(""); }
  }

  async function pairCode() {
    setBusy("code"); setError(""); setMessage("");
    try {
      const result = await pairWithCode(url, code);
      setMessage(`Paired with ${result.householdName}. Sending your recipes…`);
      refresh();
      await runSync();
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setBusy(""); }
  }

  function leave() {
    unpair();
    refresh();
    setMessage("This phone no longer syncs. Its recipes stay where they are.");
  }

  /** Move this pairing to another address; the token and recipe links stay. */
  async function saveAddress() {
    setBusy("address"); setError(""); setMessage(""); setAddressError("");
    try {
      await updateServerAddress(address);
      setEditingAddress(false);
      refresh();
      await runSync();
    } catch (failure) {
      setAddressError((failure as Error).message);
    } finally { refresh(); setBusy(""); }
  }

  async function resolve(externalId: string, keep: boolean) {
    if (keep) resolveKeepMine(externalId); else resolveUseRemote(externalId);
    refresh();
    await runSync();
  }

  const waiting = Object.keys(state.pending).length;
  const days = planDays(state.plan);

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="modal">
    <DialogHeader>
      <DialogTitle>Family Command Center</DialogTitle>
      <DialogDescription>{paired
        ? "Your cookbook and the household meal plan stay in sync."
        : "Pair once with a QR code. Recipes you save here then arrive in your household cookbook on their own."}</DialogDescription>
    </DialogHeader>

    {scanning ? <FccScan onResult={(text) => void pair(text)} onCancel={() => { setScanning(false); setManual(true); }} /> : null}

    {!paired && !scanning ? <div className="fcc-form">
      {state.lastError ? <p className="review-notice" role="alert">{state.lastError}</p> : null}
      {!manual ? <>
        <p className="ai-note">
          In Family Command Center open <strong>Settings → Devices</strong> and choose <strong>Show pairing QR</strong>,
          then scan it here. Nothing is typed and no password is saved on this phone.
        </p>
        <div className="modal-actions">
          <button className="primary-button" type="button" disabled={busy !== ""} onClick={() => { setScanning(true); setError(""); }}>
            {busy === "pair" ? <LoaderCircle size={16} className="loading-icon" /> : <Camera size={16} />}Scan pairing code
          </button>
          <button className="secondary-button" type="button" disabled={busy !== ""} onClick={() => setManual(true)}>Type a code instead</button>
        </div>
      </> : <form onSubmit={(event) => { event.preventDefault(); void pairCode(); }}>
        <p className="ai-note">Type the six-digit code shown in Family Command Center, with the server address from that screen.</p>
        <div>
          <label className="form-label" htmlFor="fcc-address">Server address</label>
          <input id="fcc-address" className="text-input" value={url} onChange={(event) => setUrl(event.target.value)}
            placeholder="https://your-household.duckdns.org" maxLength={300} autoComplete="off" inputMode="url" />
        </div>
        <div style={{ marginTop: 12 }}>
          <label className="form-label" htmlFor="fcc-code">Pairing code</label>
          <input id="fcc-code" className="text-input" value={code} onChange={(event) => setCode(event.target.value)}
            placeholder="123456" maxLength={6} inputMode="numeric" autoComplete="one-time-code" />
        </div>
        <div className="modal-actions" style={{ marginTop: 16 }}>
          <button className="secondary-button" type="button" disabled={busy !== ""} onClick={() => setManual(false)}>Scan instead</button>
          <button className="primary-button" type="submit" disabled={busy !== "" || !url.trim() || code.trim().length !== 6}>
            {busy === "code" ? <LoaderCircle size={16} className="loading-icon" /> : <Check size={16} />}Pair
          </button>
        </div>
      </form>}
    </div> : null}

    {paired ? <>
      <div className="fcc-connected">
        <p role="status"><Check size={16} />{remote ? `${remote.householdName}${remote.profileName ? ` · ${remote.profileName}` : ""}` : state.pairing?.url ?? "Paired"}</p>
        <span className="modal-actions">
          <button className="text-button" type="button" disabled={busy !== ""}
            onClick={() => { setAddress(state.pairing?.url ?? ""); setEditingAddress(true); setError(""); setAddressError(""); setMessage(""); }}>
            <RefreshCw size={15} />Change server address
          </button>
          <button className="text-button" type="button" disabled={busy !== ""} onClick={leave}><LogOut size={15} />Stop syncing</button>
        </span>
      </div>

      {editingAddress ? <form className="fcc-form" onSubmit={(event) => { event.preventDefault(); void saveAddress(); }}>
        <div>
          <label className="form-label" htmlFor="fcc-new-address">Server address</label>
          <input id="fcc-new-address" className="text-input" value={address} onChange={(event) => setAddress(event.target.value)}
            placeholder="https://your-household.duckdns.org" maxLength={300} autoComplete="off" inputMode="url" />
        </div>
        {addressError ? <p className="error-message" role="alert">{addressError}</p> : null}
        <p className="ai-note">
          Use the https address your household server shows. This phone keeps its pairing and its recipe links,
          so nothing is sent twice. Recipes waiting to sync stay waiting until the new address answers.
        </p>
        <div className="modal-actions">
          <button className="secondary-button" type="button" disabled={busy !== ""} onClick={() => { setEditingAddress(false); setAddressError(""); }}>Cancel</button>
          <button className="primary-button" type="submit" disabled={busy !== "" || !address.trim()}>
            {busy === "address" ? <LoaderCircle size={16} className="loading-icon" /> : <Check size={16} />}Use this address
          </button>
        </div>
      </form> : null}

      <p className="ai-note" role="status">
        {state.lastSyncAt ? `Last synced ${new Date(state.lastSyncAt).toLocaleString()}. ` : "Not synced yet. "}
        {waiting === 0 ? "No changes are waiting." : `${waiting} change${waiting === 1 ? "" : "s"} waiting to be sent.`}
        {state.lastError ? "" : state.lastSummary ? ` ${state.lastSummary}.` : ""}
      </p>

      <p className="ai-note"><strong>Second copy:</strong> synced recipes are saved on your Family Command Center server. Export a backup file as well to keep your own copy, including ratings and cook history that stay on this phone.</p>

      {remote?.canEdit === false ? <p className="review-notice" role="alert">
        This Family Command Center profile can&apos;t edit recipes, so press Sync once it is allowed to.
      </p> : null}

      <div className="modal-actions">
        <button className="primary-button" type="button" disabled={busy !== ""} onClick={() => void runSync()}>
          {busy === "sync" ? <LoaderCircle size={16} className="loading-icon" /> : <RefreshCw size={16} />}Sync now
        </button>
      </div>

      {state.conflicts.length > 0 ? <div className="review-notice" role="group" aria-label="Recipes changed in both apps">
        <strong>Changed in both places</strong>
        <p>These recipes were edited here and in Family Command Center. Choose which copy to keep for each.</p>
        <ul className="fcc-results">
          {state.conflicts.map((conflict) => <li key={conflict.externalId} className="failed">
            <CircleAlert size={16} />
            <span>
              <strong>{conflict.title}</strong>
              <span className="modal-actions" style={{ marginTop: 8 }}>
                <button className="secondary-button" type="button" disabled={busy !== ""} onClick={() => void resolve(conflict.externalId, true)}>Keep mine</button>
                <button className="secondary-button" type="button" disabled={busy !== ""} onClick={() => void resolve(conflict.externalId, false)}>Use theirs</button>
              </span>
            </span>
          </li>)}
        </ul>
      </div> : null}

      <h3 className="fcc-plan-title">This week&apos;s plan</h3>
      {days.length === 0
        ? <p className="empty-copy">No meals are planned in Family Command Center yet. Plan them there and they appear here.</p>
        : <ul className="fcc-list">{days.map(([date, meals]) => <li key={date}>
          <strong>{dayLabel(date)}</strong>
          <ul className="fcc-meals">{meals.map((meal) => <li key={meal.id}>
            <span className="fcc-meal-type">{meal.mealType}</span>
            <span>{meal.title}</span>
            {servingsLabel(meal) ? <span className="fcc-source">{servingsLabel(meal)}</span> : null}
          </li>)}</ul>
        </li>)}</ul>}
      <p className="ai-note">Meal days, meal types and serving counts come from Family Command Center, so both screens show the same plan. The recipe → meal → groceries flow stays there.</p>
    </> : null}

    {error ? <p className="error-message" role="alert">{error}</p> : null}
    {message && !error ? <p className="ai-note" role="status">{message}</p> : null}
  </DialogContent></Dialog>;
}
