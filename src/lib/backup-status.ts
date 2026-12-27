/**
 * Remembers when the cook last exported a full cookbook backup and decides when
 * to show the export reminder again. The cookbook itself stays in SQLite.
 */
export type BackupInfo = { lastBackupAt: number; recipeCount: number };

export const BACKUP_INFO_KEY = "reelcipe-backup-info";
export const BACKUP_SNOOZE_KEY = "reelcipe-backup-reminder-snooze";
export const BACKUP_REMINDER_DAYS = 14;
export const BACKUP_SNOOZE_DAYS = 7;
const DAY_MS = 86_400_000;

function storage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

function readTimestamp(key: string): number {
  try {
    const raw = storage()?.getItem(key);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch { return 0; }
}

export function loadBackupInfo(): BackupInfo | null {
  try {
    const raw = storage()?.getItem(BACKUP_INFO_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { lastBackupAt?: unknown; recipeCount?: unknown } | null;
    if (!value || typeof value.lastBackupAt !== "number" || !Number.isFinite(value.lastBackupAt) || value.lastBackupAt <= 0) return null;
    const count = typeof value.recipeCount === "number" && Number.isFinite(value.recipeCount) && value.recipeCount >= 0 ? Math.floor(value.recipeCount) : 0;
    return { lastBackupAt: value.lastBackupAt, recipeCount: count };
  } catch { return null; }
}

/** Call only after a full-cookbook export finished and was not cancelled. */
export function recordBackup(recipeCount: number, now = Date.now()): BackupInfo {
  const info: BackupInfo = { lastBackupAt: now, recipeCount: Math.max(0, Math.floor(recipeCount)) };
  try {
    storage()?.setItem(BACKUP_INFO_KEY, JSON.stringify(info));
    storage()?.removeItem(BACKUP_SNOOZE_KEY);
  } catch { /* the reminder still updates for this session */ }
  return info;
}

export function loadBackupReminderSnooze(): number {
  return readTimestamp(BACKUP_SNOOZE_KEY);
}

/** Hide the reminder for a week; it comes back sooner than the 14-day backup period. */
export function snoozeBackupReminder(now = Date.now()): number {
  const until = now + BACKUP_SNOOZE_DAYS * DAY_MS;
  try { storage()?.setItem(BACKUP_SNOOZE_KEY, String(until)); } catch { /* shown again on the next launch */ }
  return until;
}

/** True when the cook has recipes but no recent full backup, after any snooze ends. */
export function backupReminderDue(info: BackupInfo | null, recipeCount: number, now = Date.now(), snoozeUntil = 0): boolean {
  if (recipeCount <= 0) return false;
  if (info && now - info.lastBackupAt < BACKUP_REMINDER_DAYS * DAY_MS) return false;
  return now >= snoozeUntil;
}
