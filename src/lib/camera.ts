/** Camera controls are optional: Android/WebView decides which lenses it exposes. */
export const DEFAULT_CAMERA_KEY = "reelcipe-default-camera";
export type CameraRange = { min: number; max: number; step: number };
export type CameraCapabilities = { zoom?: CameraRange; focusDistance?: CameraRange; focusMode: string[] };
export type CameraSettings = { deviceId?: string; zoom?: number; focusDistance?: number; focusMode?: string };
export type CameraControls = { zoom?: number; focusDistance?: number; focusMode?: string };

export function readDefaultCamera(): string {
  try { return localStorage.getItem(DEFAULT_CAMERA_KEY) || ""; } catch { return ""; }
}
export function saveDefaultCamera(id: string): void {
  if (id) localStorage.setItem(DEFAULT_CAMERA_KEY, id);
  else localStorage.removeItem(DEFAULT_CAMERA_KEY);
}

function range(value: unknown): CameraRange | undefined {
  const r = value as Partial<CameraRange> | undefined;
  if (!r || !Number.isFinite(r.min) || !Number.isFinite(r.max) || r.min! >= r.max!) return;
  return { min: r.min!, max: r.max!, step: Number.isFinite(r.step) && r.step! > 0 ? r.step! : (r.max! - r.min!) / 100 };
}
export function cameraCapabilities(track: MediaStreamTrack): CameraCapabilities {
  let caps: Record<string, unknown> = {};
  try { caps = track.getCapabilities?.() as Record<string, unknown> || {}; } catch { /* older WebView */ }
  return {
    zoom: range(caps.zoom), focusDistance: range(caps.focusDistance),
    focusMode: Array.isArray(caps.focusMode) ? caps.focusMode.filter((v): v is string => typeof v === "string") : [],
  };
}
export function cameraSettings(track: MediaStreamTrack): CameraSettings {
  try { return track.getSettings() as CameraSettings; } catch { return {}; }
}
export function cameraValue(value: number, limits: CameraRange): number {
  const bounded = Math.min(limits.max, Math.max(limits.min, Number.isFinite(value) ? value : limits.min));
  return Math.min(limits.max, Math.max(limits.min, Number((limits.min + Math.round((bounded - limits.min) / limits.step) * limits.step).toFixed(6))));
}
export function applyCameraControls(track: MediaStreamTrack, controls: CameraControls): Promise<void> {
  // Image Capture extends the track constraints beyond TypeScript's DOM declarations.
  return track.applyConstraints({ advanced: [controls as MediaTrackConstraintSet] });
}
export function stopCamera(stream?: MediaStream): void {
  stream?.getTracks().forEach(track => track.stop());
}

export async function openCamera(media: Pick<MediaDevices, "getUserMedia">, id: string, cancelled: () => boolean = () => false): Promise<{ stream: MediaStream; fallback: boolean }> {
  const base = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  try {
    const stream = await media.getUserMedia({ audio: false, video: id
      ? { ...base, deviceId: { exact: id } }
      : { ...base, facingMode: { ideal: "environment" } } });
    return { stream, fallback: false };
  } catch (failure) {
    // A stale saved device ID should not prevent scanning. Permission failures
    // must not trigger a second camera permission request.
    const name = (failure as Error).name;
    if (!id || cancelled() || !["NotFoundError", "OverconstrainedError"].includes(name)) throw failure;
    const stream = await media.getUserMedia({ audio: false, video: { ...base, facingMode: { ideal: "environment" } } });
    return { stream, fallback: true };
  }
}
