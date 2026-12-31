import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, Square } from "lucide-react";
import type { PluginListenerHandle } from "@capacitor/core";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { OfflineSpeech, voiceNative, type VoiceStatus } from "@/lib/offline-speech";
import { acceptSpeechEvent, insertReviewedSpeech, suggestSpeechMeasurements, type FieldSnapshot, type SpeechPhase } from "@/lib/speech-session";

const VoiceContext = createContext<{ status: VoiceStatus | null; refresh: () => Promise<void>; openSettings: () => void }>({ status: null, refresh: async () => {}, openSettings: () => {} });

export function VoiceSpeechRoot({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const mounted = useRef(true);
  async function refresh() {
    if (!voiceNative) return;
    try { const value = await OfflineSpeech.status(); if (mounted.current) setStatus(value); }
    catch { if (mounted.current) setStatus(null); }
  }
  useEffect(() => {
    mounted.current = true; void refresh();
    let listener: PluginListenerHandle | undefined;
    if (voiceNative) void OfflineSpeech.addListener("modelProgress", value => { if (mounted.current) setStatus(value); })
      .then(value => { if (!mounted.current) void value.remove(); else listener = value; }).catch(() => {});
    const hidden = () => { if (document.hidden && voiceNative) void OfflineSpeech.cancel().catch(() => {}); };
    document.addEventListener("visibilitychange", hidden);
    return () => { mounted.current = false; void listener?.remove(); document.removeEventListener("visibilitychange", hidden); if (voiceNative) void OfflineSpeech.cancel().catch(() => {}); };
  }, []);
  async function run(action: () => Promise<VoiceStatus>) {
    setBusy(true); setError("");
    try { setStatus(await action()); } catch (e) { setError((e as Error).message); await refresh(); }
    finally { setBusy(false); }
  }
  const downloading = busy || status?.status === "downloading" || status?.phase === "verifying";
  const ready = status?.status === "ready";
  const labels: Record<string, string> = { disabled: "Disabled", unsupported: "Not available on this device", "model-required": "Model required", ready: "Model installed", downloading: "Downloading model", verifying: "Verifying model", permission: "Waiting for microphone permission", recording: "Listening", processing: "Processing on this device" };
  return <VoiceContext.Provider value={{ status, refresh, openSettings: () => { setOpen(true); void refresh(); } }}>{children}
    {voiceNative && <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) { void OfflineSpeech.cancel().then(refresh).catch(() => {}); } }}><DialogContent className="modal voice-settings"><DialogHeader><DialogTitle>Voice &amp; speech</DialogTitle><DialogDescription>Optional English dictation, processed on this device. Recording starts only when you choose it.</DialogDescription></DialogHeader>
      <p>Experimental: phone accuracy, speed and memory testing are pending. Typing, importing and FCC sync keep working with dictation disabled.</p>
      <p role="status" aria-live="polite">{status ? labels[status.phase] || labels[status.status] || "Speech unavailable" : "Speech unavailable in this build"}</p>
      {status?.microphonePermission === "denied" && <p role="status">Microphone permission denied. Typing still works. You can allow microphone access in Android&apos;s app settings before trying Start recording again.</p>}
      <label className="voice-toggle"><input type="checkbox" checked={!!status?.enabled} disabled={!status?.supported || downloading} onChange={e => void run(() => OfflineSpeech.configure({ enabled: e.target.checked }))} />Enable optional dictation</label>
      <p>Whisper Base English: 141 MiB download. Allow 400 MiB free storage for installation; recognition needs additional memory. The model is not included in the APK. Downloads use HTTPS from Hugging Face; recording and recognition use no network or Google speech service.</p>
      {downloading && <progress aria-label="Speech model download" max={status?.totalBytes || 147964211} value={status?.downloadedBytes || 0} />}
      {(status?.downloadedBytes || 0) > 0 && <p>{Math.round((status?.downloadedBytes || 0) / 1048576)} MiB downloaded; {Math.round((status?.storedBytes || 0) / 1048576)} MiB stored.</p>}
      <div className="modal-actions">
        <button className="secondary-button" type="button" disabled={downloading} onClick={() => void refresh()}>Check speech model</button>
        {status?.supported && status.enabled && !downloading && <button className="primary-button" type="button" onClick={() => void run(() => OfflineSpeech.install())}>{ready ? "Verify / repair model" : status.downloadedBytes ? "Resume speech download" : "Download speech model (141 MiB)"}</button>}
        {downloading && <button className="secondary-button" type="button" onClick={() => void OfflineSpeech.cancel().catch(e => setError(e.message))}>Cancel speech download</button>}
        {!!status?.storedBytes && <button className="secondary-button" type="button" disabled={downloading} onClick={() => void run(() => OfflineSpeech.removeModel())}>Remove speech model</button>}
      </div>
      {error && <p role="alert" className="error-message">{error}</p>}
      <p>Each recording is limited to two minutes. Audio is held in memory and discarded after recognition or cancellation. Review every transcript, especially amounts and temperatures. Nothing saves a recipe or starts a timer from speech alone.</p>
      <p>This is separate from Phone AI&apos;s Advanced/Basic transcription of imported post audio.</p>
      <p>Engine and model licenses: <a href="/licenses/whisper.cpp-MIT.txt" target="_blank" rel="noopener noreferrer">whisper.cpp MIT notice (opens in a new tab)</a>; <a href="/licenses/Whisper-MIT.txt" target="_blank" rel="noopener noreferrer">Whisper MIT notice (opens in a new tab)</a>.</p>
    </DialogContent></Dialog>}
  </VoiceContext.Provider>;
}

export function VoiceSettingsButton({ disabled = false }: { disabled?: boolean }) {
  const { openSettings } = useContext(VoiceContext);
  return voiceNative ? <button className="secondary-button voice-settings-button" type="button" disabled={disabled} aria-label="Voice & speech settings" onClick={openSettings}><Mic size={18} aria-hidden="true" /></button> : null;
}

export function DictationButton({ fieldId, label, value, onChange, multiline = false, maxLength = 24000, disabled = false }: {
  fieldId: string; label: string; value: string; onChange: (text: string) => void; multiline?: boolean; maxLength?: number; disabled?: boolean;
}) {
  const { status, refresh } = useContext(VoiceContext);
  const [open, setOpen] = useState(false), [phase, setPhase] = useState<SpeechPhase | "idle">("idle");
  const [review, setReview] = useState(""), [original, setOriginal] = useState(""), [error, setError] = useState("");
  const [mode, setMode] = useState<"selection" | "append">("selection");
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  const active = useRef<string | null>(null), snapshot = useRef<FieldSnapshot>({ value, start: value.length, end: value.length });
  const acceptedCaret = useRef<number | null>(null);
  const current = useRef(value); current.current = value;
  const alive = useRef(true);
  function cancel() { active.current = null; if (voiceNative) void OfflineSpeech.cancel().catch(() => {}); }
  function close() { cancel(); setOpen(false); setReview(""); setOriginal(""); setPhase("idle"); }
  useEffect(() => {
    alive.current = true;
    let listener: PluginListenerHandle | undefined;
    if (voiceNative) void OfflineSpeech.addListener("session", event => {
      if (!alive.current || !acceptSpeechEvent(active.current, event)) return;
      setPhase(event.phase); setError(event.message || "");
      if (event.phase === "review") { active.current = null; setOriginal(event.text || ""); setReview(event.text || ""); }
      if (event.phase === "error" || event.phase === "cancelled") active.current = null;
    }).then(value => { if (!alive.current) void value.remove(); else listener = value; }).catch(() => {});
    const hidden = () => { if (document.hidden) { cancel(); setOpen(false); setReview(""); setOriginal(""); } };
    document.addEventListener("visibilitychange", hidden);
    return () => { alive.current = false; void listener?.remove(); document.removeEventListener("visibilitychange", hidden); if (active.current) cancel(); };
  }, []);
  useEffect(() => { if (!status?.enabled) close(); }, [status?.enabled]);
  useEffect(() => { if (disabled && active.current) close(); }, [disabled]);
  function takeSnapshot() {
    const field = document.getElementById(fieldId) as HTMLInputElement | HTMLTextAreaElement | null;
    snapshot.current = { value: current.current, start: field?.selectionStart ?? current.current.length, end: field?.selectionEnd ?? current.current.length };
  }
  async function record() {
    cancel(); setError(""); setReview(""); setOriginal(""); setPhase("permission");
    const id = crypto.randomUUID(); active.current = id;
    try { await OfflineSpeech.start({ id }); }
    catch (e) { if (alive.current && active.current === id) { active.current = null; setPhase("error"); setError((e as Error).message); void refresh(); } }
  }
  if (!voiceNative || !status?.enabled) return null;
  const suggestion = suggestSpeechMeasurements(original);
  const recording = ["permission", "recording", "processing"].includes(phase);
  return <div className="voice-field-control">
    <button type="button" className="text-button voice-field-button" disabled={disabled || status.status !== "ready"} onPointerDown={takeSnapshot} onClick={() => { takeSnapshot(); setMode("selection"); setPhase("idle"); setError(""); setOpen(true); }}><Mic size={16} aria-hidden="true" />Dictate {label.toLowerCase()}</button>
    {undo && current.current === undo.after && <button className="text-button" type="button" onClick={() => { if (current.current === undo.after) onChange(undo.before); setUndo(null); }}>Undo dictation in {label.toLowerCase()}</button>}
    <Dialog open={open} onOpenChange={value => { if (!value) close(); }}><DialogContent className="modal dictation-dialog" onCloseAutoFocus={event => {
      const caret = acceptedCaret.current; acceptedCaret.current = null;
      const field = document.getElementById(fieldId) as HTMLInputElement | HTMLTextAreaElement | null;
      if (caret !== null && field?.isConnected) { event.preventDefault(); field.focus(); field.setSelectionRange(caret, caret); }
    }}><DialogHeader><DialogTitle>Dictate {label.toLowerCase()}</DialogTitle><DialogDescription>On this device · English. Review the words before inserting them into this field.</DialogDescription></DialogHeader>
      <p>Start recording asks for microphone access. Stop to review; Cancel discards the recording. Maximum two minutes. Check quantities, units, times and temperatures yourself.</p>
      <p role="status" aria-live="polite">{phase === "recording" ? "Listening — microphone on" : phase === "permission" ? "Starting microphone…" : phase === "processing" ? "Microphone off — processing on this device…" : phase === "review" ? "Microphone off — review your transcript" : "Microphone off"}</p>
      <div className="modal-actions">
        {!recording && <button type="button" className="primary-button" onClick={() => void record()}><Mic size={16} />{phase === "idle" ? "Start recording" : "Record again"}</button>}
        {phase === "recording" && <button type="button" className="primary-button" onClick={() => { const id = active.current; if (id) { setPhase("processing"); void OfflineSpeech.stop({ id }).catch(e => { cancel(); setPhase("error"); setError(e.message); }); } }}><Square size={16} />Stop and review</button>}
        <button type="button" className="secondary-button" onClick={close}>Cancel dictation</button>
      </div>
      {phase === "review" && <>
        <label className="form-label" htmlFor={`${fieldId}-speech-review`}>Review transcript for {label.toLowerCase()}</label>
        <textarea id={`${fieldId}-speech-review`} className="text-input" value={review} maxLength={24000} onChange={e => setReview(e.target.value)} />
        {original && <details><summary>Original recognized words</summary><p>{original}</p></details>}
        {suggestion !== original && <div className="voice-suggestion"><p>Suggested measurement formatting: {suggestion}</p><button type="button" className="secondary-button" onClick={() => setReview(suggestion)}>Use suggested formatting in review</button></div>}
        <label className="form-label">Insert text<select className="text-input" value={mode} onChange={e => setMode(e.target.value as "selection" | "append")}><option value="selection">At saved cursor / replace selected text</option><option value="append">Append to end</option></select></label>
        <button type="button" className="primary-button" disabled={!review.trim()} onClick={() => {
          try {
            const before = current.current;
            const after = insertReviewedSpeech(snapshot.current, before, review, mode, multiline, maxLength);
            acceptedCaret.current = mode === "append" ? after.length : after.length - before.slice(snapshot.current.end).length;
            // Invalidate immediately, including double taps, before React rerenders.
            active.current = null; current.current = after; onChange(after); setUndo({ before, after }); close(); void refresh();
          } catch (e) { setError((e as Error).message); }
        }}>Insert reviewed text</button>
      </>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </DialogContent></Dialog>
  </div>;
}
