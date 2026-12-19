"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CircleAlert } from "lucide-react";
import {
  applyCameraControls, cameraCapabilities, cameraSettings, cameraValue,
  openCamera, readDefaultCamera, saveDefaultCamera, stopCamera,
  type CameraCapabilities, type CameraControls,
} from "@/lib/camera";

type Decoder = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;
const noCapabilities: CameraCapabilities = { focusMode: [] };
const focusNames: Record<string, string> = { continuous: "Continuous autofocus", "single-shot": "Autofocus once", manual: "Manual focus" };

export function FccScan({ onResult, onCancel }: { onResult: (text: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const result = useRef(onResult);
  result.current = onResult;
  const [saved, setSaved] = useState(readDefaultCamera);
  const [requested, setRequested] = useState(readDefaultCamera);
  const [selected, setSelected] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [caps, setCaps] = useState<CameraCapabilities>(noCapabilities);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState("");
  const [distance, setDistance] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [scanned, setScanned] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  const controls = useRef<CameraControls>({});
  const controlQueue = useRef(Promise.resolve());
  const changeNumber = useRef(0);

  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer = 0;
    let stopped = false;
    const element = video.current;
    setReady(false); setScanned(false); setError(""); setNotice(""); setCaps(noCapabilities);
    track.current = null; controls.current = {}; changeNumber.current++;
    if (!visible) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    function release() {
      window.clearInterval(timer);
      stopCamera(stream);
      if (element && element.srcObject === stream) element.srcObject = null;
      if (track.current === stream?.getVideoTracks()[0]) track.current = null;
    }
    async function listCameras() {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (!stopped) setDevices(list.filter(d => d.kind === "videoinput" && d.deviceId));
      } catch { /* Scanning still works when enumeration is unavailable. */ }
    }
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This device can't open a camera here. Type the pairing code instead.");
        const module = await import("jsqr").catch(() => null) as { default?: Decoder } | null;
        if (stopped) return;
        const decode = module?.default;
        if (!decode || !context) throw new Error("The QR scanner isn't available here. Type the pairing code instead.");
        const opened = await openCamera(navigator.mediaDevices, requested, () => stopped);
        stream = opened.stream;
        if (stopped || !element) { release(); return; }
        const current = stream.getVideoTracks()[0];
        if (!current) throw new Error("No camera video is available. Try another camera or type the pairing code.");
        track.current = current;
        const settings = cameraSettings(current);
        const capabilities = cameraCapabilities(current);
        const modes = capabilities.focusMode.filter(mode => mode in focusNames && (mode !== "manual" || capabilities.focusDistance));
        setSelected(settings.deviceId || requested);
        setCaps({ ...capabilities, focusMode: modes });
        setZoom(capabilities.zoom ? cameraValue(settings.zoom ?? 1, capabilities.zoom) : 1);
        setDistance(capabilities.focusDistance ? cameraValue(settings.focusDistance ?? capabilities.focusDistance.min, capabilities.focusDistance) : 0);
        setFocus(settings.focusMode || "");
        if (opened.fallback) setNotice("That camera is unavailable. Using the phone's rear camera; you can choose and save another default.");
        if (modes.includes("continuous")) {
          try {
            await applyCameraControls(current, { focusMode: "continuous" });
            if (!stopped) { controls.current = { focusMode: "continuous" }; setFocus("continuous"); }
          } catch { /* Retain the phone's existing focus if it refuses autofocus. */ }
        }
        if (stopped) { release(); return; }
        element.srcObject = stream;
        await element.play();
        if (stopped) { release(); return; }
        setReady(true);
        void listCameras();
        current.addEventListener("ended", () => {
          if (stopped) return;
          release(); setReady(false); setError("The camera stopped. Reopen it or type the pairing code.");
        }, { once: true });
        timer = window.setInterval(() => {
          if (stopped || element.readyState < 2 || !element.videoWidth) return;
          try {
            // Keep the complete frame visible and decoded; cap work on high-res cameras.
            const scale = Math.min(1, 1280 / element.videoWidth);
            canvas.width = Math.round(element.videoWidth * scale);
            canvas.height = Math.round(element.videoHeight * scale);
            context.drawImage(element, 0, 0, canvas.width, canvas.height);
            const frame = context.getImageData(0, 0, canvas.width, canvas.height);
            const found = decode(frame.data, frame.width, frame.height);
            if (found?.data) {
              stopped = true; release(); setReady(false); setScanned(true);
              result.current(found.data);
            }
          } catch {
            release(); setReady(false); setError("The camera preview couldn't be read. Reopen it or type the pairing code.");
          }
        }, 400);
      } catch (failure) {
        release();
        if (!stopped) setError((failure as Error).message.includes("pairing code")
          ? (failure as Error).message
          : "The camera couldn't be opened. Allow camera access for Dishweaver, try another camera, or type the pairing code.");
      }
    }
    void start();
    navigator.mediaDevices?.addEventListener?.("devicechange", listCameras);
    return () => {
      stopped = true; release();
      navigator.mediaDevices?.removeEventListener?.("devicechange", listCameras);
    };
  }, [requested, visible, retry]);

  function adjust(next: CameraControls) {
    const current = track.current;
    if (!current) return;
    const desired = { ...controls.current, ...next };
    if (desired.focusMode !== "manual") delete desired.focusDistance;
    controls.current = desired;
    const number = ++changeNumber.current;
    // Coalesce slider updates and never apply settings to a replacement camera.
    controlQueue.current = controlQueue.current.then(async () => {
      if (track.current !== current || number !== changeNumber.current) return;
      try {
        await applyCameraControls(current, desired);
        if (track.current !== current || number !== changeNumber.current) return;
        const actual = cameraSettings(current);
        if (actual.zoom != null) setZoom(actual.zoom);
        if (actual.focusMode) setFocus(actual.focusMode);
        if (actual.focusDistance != null) setDistance(actual.focusDistance);
        setNotice("");
      } catch {
        if (track.current !== current || number !== changeNumber.current) return;
        const actual = cameraSettings(current);
        controls.current = { zoom: actual.zoom, focusMode: actual.focusMode, focusDistance: actual.focusDistance };
        if (actual.zoom != null) setZoom(actual.zoom);
        setFocus(actual.focusMode || "");
        if (actual.focusDistance != null) setDistance(actual.focusDistance);
        setNotice("This camera couldn't apply that setting. Try another camera or move the phone slightly farther from the QR code.");
      }
    });
  }
  function makeDefault() {
    try { saveDefaultCamera(selected); setSaved(selected); setNotice("Default camera saved for next time."); }
    catch { setNotice("The default couldn't be saved on this device. You can still switch cameras."); }
  }

  return <div className="fcc-scan">
    <video ref={video} className="fcc-scan-video" muted playsInline aria-label="Camera looking for a pairing QR code" hidden={!ready} />
    {error && <p className="error-message" role="alert"><CircleAlert size={16} /> {error}</p>}
    {!error && !ready && <p role="status">{scanned ? "QR code read. If pairing fails, scan again or type a code." : visible ? "Opening camera…" : "Camera paused while Dishweaver is in the background."}</p>}
    <div className="fcc-camera-controls">
      <label htmlFor="fcc-camera">Camera</label>
      <select id="fcc-camera" value={selected} disabled={!devices.length} onChange={event => {
        setSelected(event.target.value); setRequested(event.target.value); setRetry(n => n + 1);
      }}>
        {!devices.some(d => d.deviceId === selected) && <option value={selected}>Automatic rear camera</option>}
        {devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}{device.deviceId === saved ? " (default)" : ""}</option>)}
      </select>
      <div className="fcc-camera-actions">
        <button className="secondary-button" type="button" disabled={!ready || !selected || saved === selected} onClick={makeDefault}>{saved && saved === selected ? "Default camera" : "Use as default"}</button>
        {saved && <button className="text-button" type="button" onClick={() => {
          try { saveDefaultCamera(""); setSaved(""); setNotice("Default cleared. The phone will choose a rear camera next time."); }
          catch { setNotice("The default couldn't be cleared on this device."); }
        }}>Clear default</button>}
      </div>
      {ready && caps.zoom && <label className="fcc-camera-slider">Zoom <output>{Number(zoom.toFixed(2))}×</output>
        <input aria-label="Camera zoom" type="range" min={caps.zoom.min} max={caps.zoom.max} step={caps.zoom.step} value={zoom} onChange={event => {
          const value = cameraValue(Number(event.target.value), caps.zoom!); setZoom(value); adjust({ zoom: value });
        }} />
      </label>}
      {ready && caps.focusMode.length > 0 && <>
        <label htmlFor="fcc-focus">Focus</label>
        <select id="fcc-focus" value={focus} onChange={event => { setFocus(event.target.value); adjust({ focusMode: event.target.value }); }}>
          {!caps.focusMode.includes(focus) && <option value={focus}>Phone autofocus</option>}
          {caps.focusMode.map(mode => <option key={mode} value={mode}>{focusNames[mode]}</option>)}
        </select>
        {focus === "single-shot" && <button className="secondary-button" type="button" onClick={() => adjust({ focusMode: "single-shot" })}>Refocus</button>}
        {focus === "manual" && caps.focusDistance && <label className="fcc-camera-slider">Focus distance
          <input aria-label="Camera focus distance" type="range" min={caps.focusDistance.min} max={caps.focusDistance.max} step={caps.focusDistance.step} value={distance} onChange={event => {
            const value = cameraValue(Number(event.target.value), caps.focusDistance!); setDistance(value); adjust({ focusMode: "manual", focusDistance: value });
          }} />
        </label>}
      </>}
      {ready && (!caps.zoom || !caps.focusMode.length) && <p className="ai-note">{!caps.zoom && !caps.focusMode.length ? "Zoom and focus are managed by the phone for this camera." : !caps.zoom ? "Zoom is managed by the phone for this camera." : "Focus is managed by the phone for this camera."} Try another camera or move slightly farther away if the code looks blurry.</p>}
    </div>
    {notice && <p className="ai-note" role="status">{notice}</p>}
    <p className="ai-note"><Camera size={15} /> Point the camera at the QR code in Family Command Center → Settings → Devices. Choose another camera if the preview is blurry.</p>
    <div className="modal-actions">{(error || scanned) && <button className="secondary-button" type="button" onClick={() => setRetry(n => n + 1)}>{scanned ? "Scan again" : "Reopen camera"}</button>}<button className="secondary-button" type="button" onClick={onCancel}>Type a code instead</button></div>
  </div>;
}
