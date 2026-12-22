/**
 * Bug-report diagnostics for Dishweaver.
 *
 * Only allowlisted, non-personal values are collected. Recipes, links, photos,
 * pairing details, household data, custom URLs, file names and storage contents
 * are never read here. Auto-collected strings pass through redactSensitive().
 */

export const BUG_REPORT_APP = "Dishweaver";
export const BUG_REPORT_REPO_URL = "https://github.com/MadZombie83/Dishweaver";
export const MAX_REPORT_ERRORS = 5;
export const MAX_ERROR_LENGTH = 200;
export const MAX_ISSUE_BODY_LENGTH = 6000;

export interface BugReportEnvironment {
  context: string;
  userAgent: string;
  platform: string;
  language: string;
  online: string;
  displayMode: string;
  screen: string;
  viewport: string;
  pixelRatio: string;
}

export interface CapturedError {
  message: string;
  at: string;
}

export interface BugReportInput {
  version: string;
  environment: BugReportEnvironment;
  errors?: CapturedError[];
  notes?: string;
  now?: Date;
}

/** Remove e-mail addresses, URLs, IP addresses, file paths and long tokens. */
export function redactSensitive(value: unknown): string {
  return String(value ?? "")
    .replace(/[\w.+-]+@[\w.-]+(?:\.[A-Za-z]{2,})+/g, "[email]")
    .replace(/\bhttps?:\/\/[^\s<>"']+/gi, "[url]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .replace(/\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b/g, "[ip]")
    .replace(/\b(?:[0-9a-fA-F]{1,4}:){1,7}:(?:[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){0,6})?\b/g, "[ip]")
    .replace(/\b[A-Za-z]:\\[^\s<>"']+/g, "[path]")
    .replace(/(^|\s)(?:\/(?:Users|home|var|tmp|etc|opt|root|mnt|srv|private|storage|data|sdcard|Android|system|proc)\/[^\s<>"']+)/g, "$1[path]")
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, "[token]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[token]");
}

function cleanLine(value: unknown, maxLength: number): string {
  return redactSensitive(value).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export interface ErrorLog {
  add(message: unknown, at?: Date): void;
  list(): CapturedError[];
  clear(): void;
}

/** Small in-memory ring buffer for recent error messages. Nothing is persisted. */
export function createErrorLog(limit = MAX_REPORT_ERRORS): ErrorLog {
  const errors: CapturedError[] = [];
  return {
    add(message: unknown, at: Date = new Date()) {
      const text = cleanLine(message, MAX_ERROR_LENGTH);
      if (!text) return;
      errors.push({ message: text, at: at.toISOString() });
      while (errors.length > limit) errors.shift();
    },
    list() {
      return errors.map(error => ({ ...error }));
    },
    clear() {
      errors.length = 0;
    },
  };
}

export const appErrorLog = createErrorLog();

/** Capture window error and unhandled rejection messages (message text only). */
export function installErrorCapture(win: Window = window, log: ErrorLog = appErrorLog): () => void {
  const onError = (event: ErrorEvent) => {
    const message = event.message || (event.error instanceof Error ? event.error.message : "Script error");
    log.add(message || "Script error");
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "Unhandled rejection";
    log.add(message || "Unhandled rejection");
  };
  win.addEventListener("error", onError);
  win.addEventListener("unhandledrejection", onRejection);
  return () => {
    win.removeEventListener("error", onError);
    win.removeEventListener("unhandledrejection", onRejection);
  };
}

/** Collect an allowlisted snapshot of the current browser or Android WebView. */
export function collectEnvironment(
  win: Window = window,
  options: { nativeApp?: boolean } = {},
): BugReportEnvironment {
  const nav = win.navigator;
  const standalone = typeof win.matchMedia === "function"
    ? win.matchMedia("(display-mode: standalone)").matches
    : false;
  const iosStandalone = (nav as Navigator & { standalone?: boolean }).standalone === true;
  const isStandalone = standalone || iosStandalone;
  const context = options.nativeApp
    ? "Android app (Capacitor WebView)"
    : isStandalone
      ? "Web app (standalone window)"
      : "Web browser";
  const screenSize = win.screen ? `${win.screen.width}x${win.screen.height}` : "unknown";
  const viewportSize = `${win.innerWidth}x${win.innerHeight}`;
  const ratio = typeof win.devicePixelRatio === "number" ? `${Math.round(win.devicePixelRatio * 100) / 100}` : "unknown";
  return {
    context,
    userAgent: cleanLine(nav.userAgent, 200),
    platform: cleanLine(nav.platform || "unknown", 60),
    language: cleanLine(nav.language || "unknown", 20),
    online: nav.onLine === false ? "no" : "yes",
    displayMode: isStandalone ? "standalone" : "browser",
    screen: cleanLine(screenSize, 20),
    viewport: cleanLine(viewportSize, 20),
    pixelRatio: cleanLine(ratio, 10),
  };
}

/** Timestamp used for file names: YYYYMMDD-HHMMSS in UTC. */
export function reportTimestamp(now: Date = new Date()): string {
  const iso = now.toISOString();
  return `${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 19).replace(/:/g, "")}`;
}

export function safeVersion(version: string): string {
  const value = String(version ?? "").replace(/[^0-9A-Za-z._-]+/g, "-").replace(/^-+|-+$/g, "");
  return value || "unknown";
}

export function reportFileName(version: string, now: Date = new Date()): string {
  return `bug-report-${BUG_REPORT_APP.toLowerCase()}-${safeVersion(version)}-${reportTimestamp(now)}.txt`;
}

/** Build the plain-text report. Auto-collected parts are redacted; notes stay as typed. */
export function formatBugReport(input: BugReportInput): string {
  const now = input.now ?? new Date();
  const env = input.environment;
  const errors = (input.errors ?? []).slice(-MAX_REPORT_ERRORS).map(error => ({
    at: error.at,
    message: cleanLine(error.message, MAX_ERROR_LENGTH) || "[empty]",
  }));
  const notes = String(input.notes ?? "").trim();
  const lines = [
    `${BUG_REPORT_APP} bug report`,
    `Generated: ${now.toISOString()}`,
    "",
    "App",
    `- Name: ${BUG_REPORT_APP}`,
    `- Version: ${safeVersion(input.version)}`,
    `- Context: ${cleanLine(env.context, 60)}`,
    "",
    "Environment",
    `- User agent: ${cleanLine(env.userAgent, 200) || "unknown"}`,
    `- Platform: ${cleanLine(env.platform, 60) || "unknown"}`,
    `- Language: ${cleanLine(env.language, 20) || "unknown"}`,
    `- Online: ${env.online === "no" ? "no" : "yes"}`,
    `- Display mode: ${cleanLine(env.displayMode, 30) || "unknown"}`,
    `- Screen: ${cleanLine(env.screen, 20)}`,
    `- Viewport: ${cleanLine(env.viewport, 20)}`,
    `- Pixel ratio: ${cleanLine(env.pixelRatio, 10)}`,
    "",
    "Recent errors",
    ...(errors.length ? errors.map(error => `- [${error.at}] ${error.message}`) : ["- None captured"]),
    "",
    "What the user added",
    notes || "(none provided)",
    "",
    "Collected on this device. Nothing is sent until the user chooses to copy, download or open a GitHub issue.",
  ];
  return lines.join("\n");
}

export function issueTitle(notes?: string): string {
  const firstLine = String(notes ?? "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .find(Boolean) ?? "";
  const shortened = firstLine.replace(/\s+/g, " ").slice(0, 80).trim();
  return shortened ? `[Bug] ${shortened}` : "[Bug] Bug report";
}

/** Build the prefilled GitHub new-issue URL, shortened to a safe body length. */
export function buildIssueUrl(input: BugReportInput): string {
  const report = formatBugReport(input);
  let body = report;
  if (body.length > MAX_ISSUE_BODY_LENGTH) {
    const note = "\n\n[Report shortened to fit a GitHub issue link. Use Copy report or Download report for the full text.]";
    body = `${body.slice(0, MAX_ISSUE_BODY_LENGTH - note.length).trimEnd()}${note}`;
  }
  const query = new URLSearchParams({ title: issueTitle(input.notes), body });
  return `${BUG_REPORT_REPO_URL}/issues/new?${query.toString()}`;
}
