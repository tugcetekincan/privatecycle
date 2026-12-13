import * as FileSystem from 'expo-file-system/legacy';
import { MAX_BACKUP_BYTES, validateBackupPayload } from './BackupValidation';

export type LocalBackup = { name: string; path: string; size: number; date: Date };

const STAGING_SUFFIX = '.privatecycle-pending';

function folder(): string {
  if (!FileSystem.documentDirectory) throw new Error('No local backup directory');
  return `${FileSystem.documentDirectory}backups/`;
}

// Accept only app-generated basenames (including the older seconds-only form).
// Round-trip the UTC timestamp: Date.parse alone normalizes e.g. February 30.
function filenameDate(name: string): Date | null {
  const match = /^cycle_backup_(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})(?:-(\d{3})Z)?\.json$/.exec(name);
  if (!match) return null;
  const [, hour, minute, second, millis = '000'] = match;
  const iso = `${hour}:${minute}:${second}.${millis}Z`;
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString() === iso ? date : null;
}

function filenameAt(time: number): string {
  return `cycle_backup_${new Date(time).toISOString().replace(/[:.]/g, '-')}.json`;
}

export async function initializeBackupFolder(): Promise<void> {
  const path = folder();
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(path, { intermediates: true });
  } else if (!info.isDirectory) {
    throw new Error('Invalid local backup directory');
  }
}

export async function listLocalBackups(): Promise<LocalBackup[]> {
  await initializeBackupFolder();
  const names = await FileSystem.readDirectoryAsync(folder());
  const backups: LocalBackup[] = [];
  for (const name of new Set(names)) {
    const fallback = filenameDate(name);
    if (!fallback) continue;
    const path = folder() + name;
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists || info.isDirectory !== false) continue;
    // Expo's modificationTime is in seconds; the filename is always UTC.
    const modified = new Date(info.modificationTime * 1000);
    const date = Number.isFinite(info.modificationTime) && modified.getTime() > 0 ? modified : fallback;
    backups.push({ name, path, size: info.size, date });
  }

  return backups.sort((a, b) =>
    b.date.getTime() - a.date.getTime() || (a.name < b.name ? 1 : -1)
  );
}

// Expo deletes directories recursively. Check the target again at deletion time.
async function removeFile(path: string, skipNonFiles = false): Promise<void> {
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists || info.isDirectory !== false) {
    if (skipNonFiles) return;
    throw new Error('Not a local backup file');
  }
  await FileSystem.deleteAsync(path);
}

export async function deleteLocalBackup(path: string): Promise<void> {
  const root = folder();
  if (!path.startsWith(root) || !filenameDate(path.slice(root.length))) {
    throw new Error('Invalid local backup path');
  }
  await removeFile(path);
}

export async function clearLocalBackups(): Promise<void> {
  await initializeBackupFolder();
  // An interrupted save can leave sensitive data in a staging file.
  for (const name of await FileSystem.readDirectoryAsync(folder())) {
    const base = name.endsWith(STAGING_SUFFIX) ? name.slice(0, -STAGING_SUFFIX.length) : name;
    if (filenameDate(base)) await removeFile(folder() + name, true);
  }
}

async function verifyFile(path: string, expected: string): Promise<void> {
  const info = await FileSystem.getInfoAsync(path);
  if (
    !info.exists || info.isDirectory !== false ||
    !Number.isSafeInteger(info.size) || info.size <= 0 || info.size > MAX_BACKUP_BYTES ||
    (await FileSystem.readAsStringAsync(path)) !== expected
  ) {
    throw new Error('Local backup verification failed');
  }
}

// Called inside BackupService's queue. Never open an existing file for writing,
// including when the clock repeats or a prior save left a staging file behind.
export async function writeLocalBackup(content: string, name = filenameAt(Date.now())): Promise<string> {
  const date = filenameDate(name);
  if (!date || !validateBackupPayload(JSON.parse(content))) throw new Error('Invalid local backup');
  await initializeBackupFolder();
  for (let attempt = 0; attempt < 1000; attempt++) {
    const path = folder() + (attempt ? filenameAt(date.getTime() + attempt) : name);
    const staging = path + STAGING_SUFFIX;
    if ((await FileSystem.getInfoAsync(path)).exists || (await FileSystem.getInfoAsync(staging)).exists) {
      continue;
    }

    let promoting = false;
    try {
      await FileSystem.writeAsStringAsync(staging, content);
      await verifyFile(staging, content);
      // Expo's native move can replace the destination, even on iOS.
      if ((await FileSystem.getInfoAsync(path)).exists) throw new Error('Backup name in use');
      promoting = true;
      await FileSystem.moveAsync({ from: staging, to: path });
      await verifyFile(path, content);
      return path;
    } catch (error) {
      await removeFile(staging).catch(() => {});
      if (promoting) await removeFile(path).catch(() => {});
      throw error;
    }
  }
  throw new Error('No free local backup name');
}
