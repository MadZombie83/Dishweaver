import type { PhoneAiDownload, PhoneAiStatus } from "./local-store";

export type DownloadOutcome = "complete" | "failed" | "interrupted" | null;

export function formatDownloadBytes(bytes: number): string {
  const value = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  const units = ["B", "KB", "MB", "GB"];
  const unit = value > 0 ? Math.max(0, Math.min(3, Math.floor(Math.log(value) / Math.log(1000)))) : 0;
  return `${(value / 1000 ** unit).toLocaleString("en-US", { maximumFractionDigits: unit ? 1 : 0 })} ${units[unit]}`;
}

export function phoneAiDownloadView(status: PhoneAiStatus["status"] | undefined, progress: PhoneAiDownload | null, active: boolean, outcome: DownloadOutcome, checking = false) {
  const received = Number.isFinite(progress?.downloadedBytes) ? Math.max(0, progress!.downloadedBytes) : 0;
  const total = Number.isFinite(progress?.totalBytes) ? Math.max(0, progress!.totalBytes) : 0;
  const percent = total > 0 ? Math.min(progress?.complete ? 100 : 99, Math.floor(100 * received / total)) : undefined;
  const amount = total > 0 ? `${formatDownloadBytes(received)} of ${formatDownloadBytes(total)}` : received > 0 ? `${formatDownloadBytes(received)} downloaded; total size unavailable` : "Total size not yet reported";
  if (status === "available") return { phase: "ready", label: "Installed and ready", amount: "", percent: undefined, showProgress: false };
  if (outcome === "failed" || outcome === "interrupted") return { phase: outcome, label: outcome === "failed" ? "Download failed" : "Download request interrupted", amount: progress ? amount : "", percent, showProgress: !!progress };
  if (active || status === "downloading") {
    if (progress?.complete) return { phase: "finalizing", label: "Download complete; preparing model...", amount: total > 0 ? formatDownloadBytes(total) : "", percent: total > 0 ? 100 : undefined, showProgress: true };
    return { phase: "downloading", label: active && !progress ? "Waiting for Android..." : "Downloading...", amount, percent, showProgress: true };
  }
  return { phase: "idle", label: checking ? "Checking..." : status === "downloadable" ? "Not downloaded" : status === "unavailable" ? "Unavailable on this device" : "Not checked", amount: "", percent: undefined, showProgress: false };
}
