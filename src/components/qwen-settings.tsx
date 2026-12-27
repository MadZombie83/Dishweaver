import { useEffect, useRef, useState } from "react";
import { LocalCookbook, type QwenDownload, type QwenStatus } from "../lib/local-store";
import { analyzeOnDevice } from "../lib/on-device-ai";

export function QwenSettings({ disabled, onReadyChange, onBusyChange }: { disabled: boolean; onReadyChange(ready: boolean): void; onBusyChange(busy: boolean): void }) {
  const [status, setStatus] = useState<QwenStatus | null>(null);
  const [progress, setProgress] = useState<QwenDownload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tested, setTested] = useState(false);
  const mounted = useRef(true);
  const ownsOperation = useRef(false);
  const subscription = useRef<Promise<() => Promise<void>>>(Promise.resolve(async () => {}));
  function accept(value: QwenStatus) { if (mounted.current) { setStatus(value); onReadyChange(value.status === "available"); } }
  async function check() {
    try { accept(await LocalCookbook.qwenStatus()); }
    catch (error) { if (mounted.current) { setError((error as Error).message); onReadyChange(false); } }
  }
  useEffect(() => {
    mounted.current = true;
    subscription.current = LocalCookbook.addListener("qwenDownload", value => { if (mounted.current) setProgress(value); }).then(handle => async () => handle.remove());
    void subscription.current.catch(() => {});
    void check();
    return () => { mounted.current = false; onReadyChange(false); onBusyChange(false); void subscription.current.then(remove => remove()).catch(() => {}); if (ownsOperation.current) void LocalCookbook.cancelQwen().catch(() => {}); };
  }, []);
  async function run(operation: () => Promise<void>) {
    if (ownsOperation.current) return;
    ownsOperation.current = true; setBusy(true); onBusyChange(true); setError("");
    try { await operation(); }
    catch (error) { if (mounted.current) { setProgress(null); setError((error as Error).message || "Qwen couldn't finish. Your recipe text has been kept."); } }
    finally { ownsOperation.current = false; if (mounted.current) { setBusy(false); onBusyChange(false); } await check(); }
  }
  const ready = status?.status === "available";
  const bytes = progress?.downloadedBytes ?? status?.downloadedBytes ?? 0;
  const total = status?.totalBytes || 1117320736;
  const phase = progress?.phase;
  const amount = `${(bytes / 1e9).toFixed(2)} / ${(total / 1e9).toFixed(2)} GB`;
  return <section className="ai-download" aria-labelledby="qwen-download-title">
    <h3 id="qwen-download-title">Qwen fallback</h3>
    <p className="ai-note">Optional Qwen2.5 recipe AI runs on this phone when Nano is unavailable. Download its 1.12 GB model once over Wi-Fi; allow at least 1.4 GB of free storage. No account, API key or cloud AI is used. S24 Ultra testing is pending.</p>
    <p role="status" aria-live="polite">{busy && phase === "verifying" ? "Verifying Qwen download…" : busy && phase === "downloading" ? `Downloading Qwen: ${amount}` : ready ? "Qwen installed and ready" : status?.status === "unavailable" ? "Qwen requires a supported 64-bit phone with at least 6 GB RAM" : status ? bytes > 0 ? `Qwen download paused: ${amount}` : "Qwen model download needed" : "Checking Qwen…"}</p>
    {busy && phase === "downloading" && <progress aria-label="Qwen model download" max={total} value={bytes} />}
    {tested && <p role="status">Qwen recipe test passed on this phone. No recipe was saved.</p>}
    <div className="modal-actions">
      <button className="secondary-button" disabled={disabled || busy} onClick={() => void run(check)}>Check Qwen</button>
      {status?.status === "downloadable" && <button className="primary-button" disabled={disabled || busy} onClick={() => void run(async () => {
        setProgress(null); setTested(false);
        await subscription.current; // Connect progress before starting a large download.
        accept(await LocalCookbook.downloadQwen());
      })}>{bytes > 0 ? "Resume Qwen download" : "Download Qwen (1.12 GB)"}</button>}
      {ready && <button className="primary-button" disabled={disabled || busy} onClick={() => void run(async () => {
        setProgress(null); setTested(false);
        const result = await analyzeOnDevice({ title: "", ingredients: [], steps: [], servings: "", time: "", sourceUrl: "", platform: "Text", creator: "", image: "", sourceText: "Egg toast\nIngredients\n1 egg\n1 slice bread\nInstructions\nCook the egg for 2 minutes.\nPut the egg on the bread." }, "qwen");
        if (result.ingredients.length !== 2 || !result.ingredients.includes("1 egg") || !result.ingredients.includes("1 slice bread") || result.steps.length !== 2 || !result.time.includes("2 minutes")) throw new Error("Qwen's test missed recipe details. Keep Automatic analysis off and report this result.");
        if (mounted.current) setTested(true);
      })}>Test Qwen</button>}
      {(ready || bytes > 0 || (status?.storedBytes || 0) > 0) && <button className="secondary-button" disabled={disabled || busy} onClick={() => void run(async () => { accept(await LocalCookbook.removeQwen()); setProgress(null); setTested(false); })}>{ready ? "Remove Qwen model" : "Remove Qwen download"}</button>}
      {busy && <button className="secondary-button" onClick={() => void LocalCookbook.cancelQwen().catch(error => setError(error.message))}>Cancel Qwen</button>}
    </div>
    {busy && phase !== "downloading" && phase !== "verifying" && <p role="status">Working on this phone… Keep Dishweaver open. You can cancel.</p>}
    <p className="ai-note">Nano is preferred when ready; an installed Qwen model is used when Nano is not ready. Downloading and testing do not enable Automatic analysis. Removing Qwen keeps your saved recipes. Qwen analyzes text supplied by captions, text recognition or speech; it cannot unlock blocked posts.</p>
    {error && <p className="error-message" role="alert">{error}</p>}
  </section>;
}
