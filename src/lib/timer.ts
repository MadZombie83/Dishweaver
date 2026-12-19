const units = String.raw`(?:hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)`;
// Compound, then range, then single: the first duration written in the step wins.
const pattern = new RegExp(String.raw`(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?|m)\b|(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*(${units})\b|(\d+(?:\.\d+)?)\s*(${units})\b`);
const maxMs = 4 * 3600000;

function toMs(value: number, unit: string): number {
  const first = unit.toLowerCase()[0];
  return value * (first === "h" ? 3600000 : first === "m" ? 60000 : 1000);
}

function label(ms: number): string {
  if (ms < 60000) return `${Math.round(ms / 1000)} sec`;
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

/** Finds the first duration a cook can act on in a step, using the shorter end of a range. */
export function stepTimer(step: string): { ms: number; label: string } | null {
  const match = step.replace(/\u00a0/g, " ").toLowerCase().match(pattern);
  if (!match) return null;
  const ms = match[1]
    ? Number(match[1]) * 3600000 + Number(match[2]) * 60000
    : match[3] ? toMs(Number(match[3]), match[5]) : toMs(Number(match[6]), match[7]);
  return Number.isFinite(ms) && ms >= 1000 && ms <= maxMs ? { ms, label: label(ms) } : null;
}

/** Counts a running timer down as m:ss, or h:mm:ss past an hour. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
