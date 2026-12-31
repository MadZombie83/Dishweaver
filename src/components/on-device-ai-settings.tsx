import { useEffect, useRef, useState } from "react";
import { Check, Download, LoaderCircle, RefreshCw, Cpu, X, CircleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { LocalCookbook, type PhoneAiDownload, type PhoneAiStatus } from "../lib/local-store";
import { analyzeOnDevice, phoneAiEnabled, setPhoneAiEnabled } from "../lib/on-device-ai";
import { phoneAiDownloadView, type DownloadOutcome } from "../lib/phone-ai-download";
import { PhoneAiSetupSteps } from "./phone-ai-setup-steps";
import { QwenSettings } from "./qwen-settings";

const statusLabels = { available: "Ready", downloadable: "Model download needed", downloading: "Downloading", unavailable: "Not available on this device" };

export function OnDeviceAiSettings({ open, onOpenChange, onEnabledChange }: { open: boolean; onOpenChange(open: boolean): void; onEnabledChange(enabled: boolean): void }) {
  const [status, setStatus] = useState<PhoneAiStatus | null>(null);
  const [busy, setBusy] = useState<"check" | "download" | "test" | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<PhoneAiDownload | null>(null);
  const [downloadOutcome, setDownloadOutcome] = useState<DownloadOutcome>(null);
  const [enabled, setEnabled] = useState(phoneAiEnabled);
  const [tested, setTested] = useState(false);
  const [qwenReady, setQwenReady] = useState(false);
  const [qwenBusy, setQwenBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [speech, setSpeech] = useState<{ advanced?: string; basic?: string; message?: string } | null>(null);
  const [speechBusy, setSpeechBusy] = useState<null | "advanced" | "basic">(null);
  const [speechProgress, setSpeechProgress] = useState("");
  const revision = useRef(0);
  const cancelRequested = useRef(false);
  const progressListener = useRef<Promise<boolean>>(Promise.resolve(false));
  const stopProgressWait = useRef<(() => void) | null>(null);

  async function check() {
    const current = ++revision.current;
    setBusy("check"); setError(""); setTested(false);
    try {
      const result = await LocalCookbook.aiStatus();
      if (current === revision.current) { setStatus(result); if (result.status === "available" || result.status === "downloading") setDownloadOutcome(null); }
    }
    catch (error) { if (current === revision.current) { setStatus(null); setError((error as Error).message); } }
    finally { if (current === revision.current) setBusy(null); }
  }
  useEffect(() => {
    if (!open) return;
    let active = true;
    let remove: (() => Promise<void>) | undefined;
    setProgress(null); setDownloadOutcome(null);
    progressListener.current = LocalCookbook.addListener("aiDownload", value => { if (active) setProgress(value); }).then(handle => {
      if (active) remove = () => handle.remove(); else void handle.remove();
      return active;
    }).catch(() => false);
    void check();
    void checkSpeech();
    return () => { active = false; revision.current++; stopProgressWait.current?.(); void remove?.(); void LocalCookbook.cancelAi().catch(() => {}); };
  }, [open]);

  useEffect(() => {
    if (!open || busy || status?.status !== "downloading") return;
    let active = true;
    const current = revision.current;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (document.visibilityState === "visible") {
        setRefreshing(true);
        try {
          const result = await LocalCookbook.aiStatus();
          if (active && current === revision.current) {
            setStatus(result);
            if (result.status === "available") { setDownloadOutcome("complete"); setError(""); }
          }
        } catch (error) { if (active && current === revision.current) setError((error as Error).message); }
        finally { if (active) setRefreshing(false); }
      }
      if (active && current === revision.current) timer = setTimeout(() => void refresh(), 5000);
    }
    timer = setTimeout(() => void refresh(), 5000);
    return () => { active = false; clearTimeout(timer); setRefreshing(false); };
  }, [open, busy, status?.status]);

  async function download() {
    const current = ++revision.current;
    cancelRequested.current = false;
    setBusy("download"); setProgress(null); setError(""); setDownloadOutcome(null);
    try {
      const connected = await new Promise<boolean>(resolve => {
        let settled = false;
        const finish = (value: boolean) => {
          if (settled) return;
          settled = true; clearTimeout(timer); stopProgressWait.current = null; resolve(value);
        };
        const timer = setTimeout(() => finish(false), 5000);
        stopProgressWait.current = () => finish(false);
        void progressListener.current.then(finish);
      });
      if (current !== revision.current) return;
      if (cancelRequested.current) { setDownloadOutcome("interrupted"); return; }
      if (!connected) throw new Error("Download progress couldn't be connected. Close Phone AI and try again.");
      const result = await LocalCookbook.downloadAi();
      if (current === revision.current) { setStatus(result); if (result.status === "available") setDownloadOutcome("complete"); }
    }
    catch (error) {
      if (current === revision.current) {
        setDownloadOutcome(cancelRequested.current || (error as { code?: string }).code === "AI_INTERRUPTED" ? "interrupted" : "failed");
        setError((error as Error).message);
      }
    }
    finally { if (current === revision.current) setBusy(null); }
  }
  async function test() {
    const current = ++revision.current;
    setBusy("test"); setError(""); setTested(false);
    try {
      const result = await analyzeOnDevice({ title: "", ingredients: [], steps: [], servings: "", time: "", sourceUrl: "", platform: "Text", creator: "", image: "", sourceText: "Egg toast\nIngredients\n1 egg\n1 slice bread\nInstructions\nCook the egg for 2 minutes.\nPut the egg on the bread." }, "nano");
      if (result.ingredients.length !== 2 || !result.ingredients.includes("1 egg") || !result.ingredients.includes("1 slice bread") || result.steps.length !== 2 || !result.time.includes("2 minutes")) throw new Error("The device test didn't return all recipe details. Automatic analysis remains optional.");
      if (current === revision.current) setTested(true);
    } catch (error) { if (current === revision.current) setError((error as Error).message); }
    finally { if (current === revision.current) setBusy(null); }
  }
  async function checkSpeech() {
    try {
      const [advanced, basic] = await Promise.all([LocalCookbook.speechStatus({ mode: 0 }), LocalCookbook.speechStatus({ mode: 1 })]);
      setSpeech({ advanced: advanced.status, basic: basic.status, message: advanced.message || basic.message });
    } catch (error) { setSpeech({ message: (error as Error).message }); }
  }
  async function downloadSpeech(mode: number) {
    const key = mode === 0 ? "advanced" : "basic";
    setSpeechBusy(key); setSpeechProgress(""); setError("");
    try {
      const listener = await LocalCookbook.addListener("speechDownload", value => setSpeechProgress(value.complete ? "Download complete" : value.totalBytes > 0 ? `${Math.round((value.downloadedBytes / value.totalBytes) * 100)}% of ${Math.round(value.totalBytes / 1048576)} MB` : value.downloadedBytes > 0 ? `${Math.round(value.downloadedBytes / 1048576)} MB transferred` : "Downloading…"));
      try {
        const result = await LocalCookbook.downloadSpeech({ mode });
        setSpeech(current => ({ ...current, [result.mode]: result.status, message: result.message }));
        if (result.status !== "available" && result.message) setError(result.message);
      } finally { await listener.remove(); }
    } catch (error) { setError((error as Error).message); }
    finally { setSpeechBusy(null); setSpeechProgress(""); }
  }
  function toggle(value: boolean) {
    try { setPhoneAiEnabled(value); setEnabled(value); onEnabledChange(value); setError(""); }
    catch (error) { setError((error as Error).message); }
  }
  async function cancel() {
    cancelRequested.current = true;
    stopProgressWait.current?.();
    try { await LocalCookbook.cancelAi(); }
    catch (error) { setError((error as Error).message); }
  }
  const downloadView = phoneAiDownloadView(status?.status, progress, busy === "download", downloadOutcome, busy === "check");
  const downloadActive = downloadView.phase === "downloading" || downloadView.phase === "finalizing";

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="modal ai-settings"><DialogHeader><DialogTitle>Phone AI</DialogTitle><DialogDescription>Nano or the optional Qwen fallback analyzes recipe text locally. Download model data before use; Automatic analysis is a separate setting.</DialogDescription></DialogHeader>
    <details className="phone-ai-setup-guide"><summary>Step-by-step: set up phone AI</summary><PhoneAiSetupSteps /></details>
    <dl className="ai-status"><div><dt>Device</dt><dd>{status?.device || "Android"}</dd></div><div><dt>Nano status</dt><dd role="status">{busy === "check" ? "Checking..." : busy === "download" ? "Downloading..." : status ? statusLabels[status.status] : "Not checked"}</dd></div><div><dt>Nano recipe test</dt><dd>{tested ? "Device test passed" : "Not tested"}</dd></div></dl>
    <section className="ai-download" aria-labelledby="ai-download-title" data-phase={downloadView.phase}>
      <h3 id="ai-download-title">Gemini Nano download</h3>
      <div className="ai-download-state" role="status" aria-live="polite" aria-atomic="true">
        {downloadActive ? <LoaderCircle size={18} className="loading-icon" /> : downloadView.phase === "ready" ? <Check size={18} /> : downloadOutcome === "failed" || downloadOutcome === "interrupted" ? <CircleAlert size={18} /> : <Download size={18} />}
        <span>{downloadView.label}</span>
      </div>
      {downloadView.showProgress && <div className="ai-progress"><progress aria-label="Model download" max={100} value={downloadView.percent} />{downloadView.percent !== undefined && <span>{downloadView.percent}%</span>}</div>}
      {downloadView.amount && <p className="ai-download-amount">{downloadView.amount}</p>}
      <div className="modal-actions">
        {busy !== "download" && busy !== "test" && <button className="secondary-button" disabled={!!busy || qwenBusy || refreshing} onClick={() => void check()}><RefreshCw size={16} />Check again</button>}
        {status?.status === "downloadable" && busy !== "download" && <button className="primary-button" disabled={!!busy || qwenBusy} onClick={() => void download()}><Download size={16} />{downloadOutcome === "failed" || downloadOutcome === "interrupted" ? "Retry download" : "Download model"}</button>}
        {status?.status === "available" && <button className="primary-button" disabled={!!busy || qwenBusy} onClick={() => void test()}>{busy === "test" ? <LoaderCircle size={16} className="loading-icon" /> : tested ? <Check size={16} /> : <Cpu size={16} />}Run device test</button>}
        {(busy === "download" || busy === "test") && <button className="secondary-button" onClick={() => void cancel()}><X size={16} />Cancel</button>}
      </div>
      {status?.status === "downloadable" && busy !== "download" && <p className="ai-note">Nano&apos;s model data is not installed yet. Tap Download model to start. Wi-Fi is recommended; downloading does not enable Automatic analysis.</p>}
      {status?.status === "unavailable" && <p className="ai-note">This phone&apos;s current Android/AICore configuration does not offer Nano to Dishweaver. Install offered Android, Google Play system and Android AICore updates, keep the phone online, then Check again. Updates do not guarantee support. Caption parsing, bundled text recognition and saved recipes remain usable.</p>}
    </section>
    {open && <QwenSettings disabled={!!busy || !!speechBusy} onReadyChange={setQwenReady} onBusyChange={setQwenBusy} />}
    <section className="ai-download">
      <label className="ai-toggle"><span>Automatic analysis</span><input type="checkbox" role="switch" aria-describedby="nano-automatic-help" checked={enabled} disabled={!!busy || qwenBusy || status?.status !== "available" && !qwenReady && !enabled} onChange={event => toggle(event.target.checked)} /></label>
      <p className="ai-note" id="nano-automatic-help">Off by default. Turn on after Nano or Qwen is ready to analyze missing or grouped recipe text during imports. Downloading or running a test does not enable it.</p>
    </section>
    <section className="ai-download" aria-labelledby="speech-download-title">
      <h3 id="speech-download-title">Speech recognition</h3>
      <p className="ai-note">Reads accessible audio on this phone when captions or printed text are incomplete. Speech has its own readiness checks and downloads; Nano being ready does not mean speech is ready. Advanced is preferred when ready; Basic is the fallback. Android may request audio permission for file transcription; this import path does not record from the microphone. Optional Voice &amp; speech dictation is separate: it records only after you choose Start recording, and inserts text only after review.</p>
      <div className="ai-download-state" role="status">
        {speechBusy ? <LoaderCircle size={18} className="loading-icon" /> : speech?.advanced === "available" || speech?.basic === "available" ? <Check size={18} /> : <Download size={18} />}
        <span>{speech ? `Advanced: ${speech.advanced || "unknown"} / Basic: ${speech.basic || "unknown"}` : "Not checked"}</span>
      </div>
      {speechProgress && <p className="ai-download-amount">{speechProgress}</p>}
      {speech?.message && <p className="ai-note">{speech.message}</p>}
      <div className="modal-actions" style={{marginTop:12}}>
        <button className="secondary-button" disabled={!!busy || qwenBusy || !!speechBusy} onClick={() => void checkSpeech()}>Check speech</button>
        {speech?.advanced === "downloadable" && <button className="primary-button" disabled={!!busy || qwenBusy || !!speechBusy} onClick={() => void downloadSpeech(0)}>Download advanced speech model</button>}
        {speech?.basic === "downloadable" && <button className="secondary-button" disabled={!!busy || qwenBusy || !!speechBusy} onClick={() => void downloadSpeech(1)}>Download basic speech model</button>}
      </div>
    </section>
    {error && <p className="error-message" role="alert">{error}</p>}
  </DialogContent></Dialog>;
}
