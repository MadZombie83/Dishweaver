import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_INFO_KEY, BACKUP_SNOOZE_KEY, backupReminderDue, loadBackupInfo,
  loadBackupReminderSnooze, recordBackup, snoozeBackupReminder,
} from '../src/lib/backup-status.ts';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
  };
}

test('a cookbook with recipes and no backup is due; an empty cookbook is not', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = fakeStorage();
  try {
    assert.equal(backupReminderDue(null, 0, 1000), false);
    assert.equal(backupReminderDue(null, 1, 1000), true);
  } finally { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; }
});

test('last backup time is stored and the reminder returns after 14 days', () => {
  const previous = globalThis.localStorage;
  const storage = fakeStorage();
  globalThis.localStorage = storage;
  const day = 86_400_000;
  const now = 1_800_000_000_000;
  try {
    const info = recordBackup(7, now);
    assert.deepEqual(info, { lastBackupAt: now, recipeCount: 7 });
    assert.deepEqual(loadBackupInfo(), info);
    assert.equal(JSON.parse(storage.getItem(BACKUP_INFO_KEY)).recipeCount, 7);
    assert.equal(backupReminderDue(info, 7, now + 13 * day), false);
    assert.equal(backupReminderDue(info, 7, now + 14 * day), true);
  } finally { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; }
});

test('Not now snoozes the reminder for a week; a successful backup clears the snooze', () => {
  const previous = globalThis.localStorage;
  const storage = fakeStorage();
  globalThis.localStorage = storage;
  const day = 86_400_000;
  const now = 1_900_000_000_000;
  try {
    const until = snoozeBackupReminder(now);
    assert.equal(until, now + 7 * day);
    assert.equal(loadBackupReminderSnooze(), until);
    assert.equal(backupReminderDue(null, 3, now + day, until), false);
    assert.equal(backupReminderDue(null, 3, now + 8 * day, until), true);
    recordBackup(3, now + day);
    assert.equal(storage.getItem(BACKUP_SNOOZE_KEY), null);
    assert.equal(loadBackupReminderSnooze(), 0);
  } finally { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; }
});

test('damaged backup metadata is ignored instead of hiding the reminder', () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = fakeStorage({ [BACKUP_INFO_KEY]: '{not json', [BACKUP_SNOOZE_KEY]: 'nonsense' });
  try {
    assert.equal(loadBackupInfo(), null);
    assert.equal(loadBackupReminderSnooze(), 0);
    assert.equal(backupReminderDue(loadBackupInfo(), 2, 1000), true);
  } finally { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; }
});
