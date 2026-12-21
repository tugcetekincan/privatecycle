import { Directory } from 'expo-file-system';
import type { File } from 'expo-file-system';
import { MAX_BACKUP_BYTES } from './BackupValidation';

export const PICKER_CANCELLED_CODES = [
  'ERR_PICKER_CANCELLED',
  'ERR_FILE_PICKING_CANCELLED',
] as const;

export type PickedBackupDirectory =
  | { status: 'picked'; directory: Directory }
  | { status: 'cancelled' }
  | { status: 'error' };

export function isDirectoryPickerCancelled(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return (
    typeof code === 'string' &&
    (PICKER_CANCELLED_CODES as readonly string[]).includes(code)
  );
}

export async function pickBackupDirectory(): Promise<PickedBackupDirectory> {
  try {
    const directory = await Directory.pickDirectoryAsync();
    if (!directory) return { status: 'error' };
    return { status: 'picked', directory };
  } catch (error) {
    if (isDirectoryPickerCancelled(error)) return { status: 'cancelled' };
    return { status: 'error' };
  }
}

function safeBackupFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  if (!base || base === '.' || base === '..') return 'cycle_backup.json';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'cycle_backup.json';
  return cleaned.toLowerCase().endsWith('.json') ? cleaned : `${cleaned}.json`;
}

function candidateFilename(filename: string, attempt: number): string {
  if (attempt === 0) return filename;
  const index = filename.toLowerCase().lastIndexOf('.json');
  const stem = index >= 0 ? filename.slice(0, index) : filename;
  const ext = index >= 0 ? filename.slice(index) : '';
  return `${stem}-${attempt + 1}${ext}`;
}

/**
 * Write a verified backup into a user-picked directory. Existing files are
 * never overwritten: a free name is chosen from the directory listing before
 * creating the file, and the written content is read back before returning.
 */
export async function writeBackupFileToDirectory(
  directory: Directory,
  filename: string,
  content: string
): Promise<string> {
  if (content.length <= 0 || content.length > MAX_BACKUP_BYTES) {
    throw new Error('Invalid backup content');
  }

  let existingNames: Set<string>;
  try {
    const entries = directory.list();
    existingNames = new Set(
      entries
        .map((entry) => {
          const named = entry as { name?: unknown; uri?: unknown };
          if (typeof named.name === 'string' && named.name) return named.name;
          if (typeof named.uri === 'string') {
            const tail = named.uri.split('/').filter(Boolean).pop() ?? '';
            try {
              return decodeURIComponent(tail);
            } catch {
              return tail;
            }
          }
          return '';
        })
        .filter(Boolean)
        .map((name) => name.toLowerCase())
    );
  } catch {
    throw new Error('Could not read destination folder');
  }

  const base = safeBackupFilename(filename);
  for (let attempt = 0; attempt < 1000; attempt++) {
    const candidate = candidateFilename(base, attempt);
    if (existingNames.has(candidate.toLowerCase())) continue;

    let created: File | null = null;
    try {
      created = directory.createFile(candidate, 'application/json');
      if (!created) throw new Error('Could not create destination file');
      await created.write(content);
      const written = await created.text();
      if (written !== content) throw new Error('Destination verification failed');
      return candidate;
    } catch (error) {
      if (created) {
        try {
          created.delete();
        } catch {
          // Best effort cleanup of the file we just created.
        }
      }
      throw new Error('Could not save backup file');
    }
  }
  throw new Error('No free backup filename');
}
