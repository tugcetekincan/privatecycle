import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DataService, DailyData, IntimateData, dayHasContent } from './DataService';
import { PrivateAccessService } from './PrivateAccessService';
import {
  clearLocalBackups,
  deleteLocalBackup,
  initializeBackupFolder,
  listLocalBackups,
  LocalBackup,
  writeLocalBackup,
} from './LocalBackupFiles';
import {
  BACKUP_VERSION,
  MAX_BACKUP_BYTES,
  validateBackupPayload,
} from './BackupValidation';
import { backupMatchesCurrentData } from './BackupFreshness';
import {
  pickBackupDirectory,
  writeBackupFileToDirectory,
} from './BackupDestination';

export interface BackupData {
  version: string;
  timestamp: number;
  data: {
    dailyData: { [date: string]: DailyData };
    /** Present only when the user opted into including the private calendar. */
    intimateData?: IntimateData;
  };
  metadata: {
    totalDays: number;
    dateRange: {
      start: string | null;
      end: string | null;
    };
    /** True when this file contains the private intimacy calendar. */
    includesPrivateData?: boolean;
    /** Number of private days in the file, when included. */
    privateDays?: number;
  };
}

export interface BackupSettings {
  autoBackupEnabled: boolean;
  autoBackupFrequency: 'daily' | 'weekly' | 'monthly';
  keepLocalBackups: number;
  /**
   * When the newest verified in-app local copy was created. Used only for
   * automatic-backup scheduling and internal local-copy stats.
   */
  lastBackupTime: number | null;
  /**
   * When a backup was last confirmed saved to a folder the user picked.
   * Drives the Settings date and the 30-day mobile backup reminder. Legacy
   * installs only had `lastBackupTime`, which is never inferred as confirmed.
   */
  lastConfirmedBackupTime: number | null;
}

export type BackupSaveResult =
  | { status: 'cancelled' }
  | {
      status: 'saved';
      filename: string;
      reused: boolean;
      destination: 'file' | 'download';
    }
  | { status: 'error'; message: string };

export interface BackupFilePreview {
  backupData: BackupData;
  /** Actual entries in data.dailyData, not metadata.totalDays. */
  trackedDays: number;
  timestamp: number;
  /** True when data.intimateData is present (even if it is empty). */
  hasPrivateSection: boolean;
  privateDays: number;
}

export type BackupPreviewResult =
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'ready'; preview: BackupFilePreview };

type BackupFileLoadResult =
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'ready'; backupData: BackupData };

function normalizeSettings(value?: Partial<BackupSettings> | null): BackupSettings {
  const {
    autoBackupEnabled,
    autoBackupFrequency,
    keepLocalBackups,
    lastBackupTime,
    lastConfirmedBackupTime,
  } = value ?? {};
  const validTime = (time: unknown): time is number =>
    typeof time === 'number' &&
    Number.isFinite(time) &&
    time > 0 &&
    Number.isFinite(new Date(time).getTime());
  return {
    autoBackupEnabled: autoBackupEnabled === true,
    autoBackupFrequency: autoBackupFrequency === 'daily' || autoBackupFrequency === 'monthly'
      ? autoBackupFrequency : 'weekly',
    keepLocalBackups: typeof keepLocalBackups === 'number' && Number.isInteger(keepLocalBackups)
      && keepLocalBackups >= 1 && keepLocalBackups <= 10 ? keepLocalBackups : 5,
    lastBackupTime: validTime(lastBackupTime) ? lastBackupTime : null,
    // Never derive this from the legacy local timestamp: existing installs
    // have never confirmed a user-visible folder save.
    lastConfirmedBackupTime: validTime(lastConfirmedBackupTime) ? lastConfirmedBackupTime : null,
  };
}

// Include the auto-backup due check and file listings in the same queue as
// writes, retention and explicit deletion. Never expose native errors with paths.
let localQueue: Promise<unknown> = Promise.resolve();

function runLocal<T>(operation: () => Promise<T>): Promise<T> {
  const result = localQueue.then(operation).catch(() => {
    throw new Error('Local backup operation failed');
  });
  localQueue = result.then(() => undefined, () => undefined);
  return result;
}

export class BackupService {
  private static readonly BACKUP_SETTINGS_KEY = 'backup_settings';

  // The local-file backup features rely on expo-file-system's document directory,
  // which doesn't exist on web. On web we degrade gracefully: export/import work via
  // browser download / file picker, and folder-based operations become no-ops.
  private static get isWeb(): boolean {
    return Platform.OS === 'web';
  }

  // Trigger a browser download of the given text content (web only).
  private static downloadInBrowser(filename: string, content: string): void {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  static async initializeBackupFolder(): Promise<void> {
    if (!this.isWeb) await runLocal(initializeBackupFolder);
  }

  private static async readSettings(): Promise<BackupSettings> {
    const raw = await AsyncStorage.getItem(this.BACKUP_SETTINGS_KEY);
    try {
      return normalizeSettings(raw ? JSON.parse(raw) : null);
    } catch {
      return normalizeSettings();
    }
  }

  /** Must be called from inside the local queue (or by saveBackupSettings). */
  private static async writeSettings(settings: BackupSettings): Promise<void> {
    await AsyncStorage.setItem(this.BACKUP_SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
  }

  static async getBackupSettings(): Promise<BackupSettings> {
    return this.readSettings().catch(() => normalizeSettings());
  }

  static async saveBackupSettings(settings: BackupSettings): Promise<void> {
    await runLocal(() => this.writeSettings(settings));
  }

  static async updateBackupPreferences(
    changes: Partial<Pick<BackupSettings, 'autoBackupEnabled' | 'autoBackupFrequency'>>
  ): Promise<void> {
    await runLocal(async () => {
      const current = await this.readSettings();
      await this.writeSettings({
        ...current,
        autoBackupEnabled: changes.autoBackupEnabled ?? current.autoBackupEnabled,
        autoBackupFrequency: changes.autoBackupFrequency ?? current.autoBackupFrequency,
      });
    });
  }

  static async createBackup(options: { strict?: boolean } = {}): Promise<BackupData> {
    const strict = options.strict === true;
    try {
      const dailyData = strict
        ? await DataService.getAllDailyData({ strict: true })
        : await DataService.getAllDailyData();
      const dates = Object.keys(dailyData).sort();

      // Private calendar data is opt-in and excluded by default. A failure to
      // read the preference must not break normal cycle backups. Strict manual
      // exports fail instead of silently omitting private entries or opt-out.
      let intimateData: IntimateData | undefined;
      try {
        if (await PrivateAccessService.isBackupEnabled()) {
          const loaded = strict
            ? await DataService.getIntimateData({ strict: true })
            : await DataService.getIntimateData();
          if (Object.keys(loaded).length > 0) {
            intimateData = loaded;
          }
        }
      } catch (error) {
        if (strict) throw error;
        console.error('Error checking private backup preference');
      }

      const backupData: BackupData = {
        version: BACKUP_VERSION,
        timestamp: Date.now(),
        data: {
          dailyData,
          ...(intimateData ? { intimateData } : {}),
        },
        metadata: {
          totalDays: dates.length,
          dateRange: {
            start: dates.length > 0 ? dates[0] : null,
            end: dates.length > 0 ? dates[dates.length - 1] : null,
          },
          ...(intimateData
            ? {
                includesPrivateData: true,
                privateDays: Object.keys(intimateData).length,
              }
            : {}),
        },
      };

      return backupData;
    } catch (error) {
      console.error('Error creating backup');
      throw error;
    }
  }

  static async saveBackupToFile(backupData: BackupData, filename?: string): Promise<string> {
    return runLocal(() => this.saveLocalBackup(backupData, filename));
  }

  private static async saveLocalBackup(
    backupData: BackupData,
    filename?: string,
    options: { prune?: boolean } = {}
  ): Promise<string> {
    if (this.isWeb) throw new Error('Local backups are unavailable on web');
    const content = JSON.stringify(backupData, null, 2);
    if (this.getContentByteLength(content) > MAX_BACKUP_BYTES) throw new Error(this.tooLargeMessage());

    const path = await writeLocalBackup(content, filename);
    // Never replace unreadable preferences with defaults or prune on a failed
    // read. This records only the app-private local copy time; it is not a
    // confirmed user-visible export.
    const settings = await this.readSettings();
    await this.writeSettings({ ...settings, lastBackupTime: Date.now() });

    if (options.prune !== false) await this.pruneLocalBackups(path);
    return path;
  }

  private static async pruneLocalBackups(savedPath: string): Promise<void> {
    try {
      const settings = await this.readSettings();
      const backups = await listLocalBackups();
      // Reserve one slot for this verified file even if the device clock went back.
      if (!backups.some(backup => backup.path === savedPath)) return;
      const previous = backups.filter(backup => backup.path !== savedPath);
      for (const old of previous.slice(settings.keepLocalBackups - 1).reverse()) {
        await deleteLocalBackup(old.path);
      }
    } catch {
      // The backup is complete. A later successful save retries any excess.
    }
  }

  private static serializeBackupForSave(backupData: BackupData): string {
    if (!this.validateBackupData(backupData)) throw new Error('Invalid backup data');
    const content = JSON.stringify(backupData, null, 2);
    if (this.getContentByteLength(content) > MAX_BACKUP_BYTES) {
      throw new Error(this.tooLargeMessage());
    }
    return content;
  }

  static async exportBackup(shareOptions: { saveToDevice?: boolean; shareFile?: boolean } = { shareFile: true }): Promise<string> {
    try {
      let filePath: string;
      if (!this.isWeb && shareOptions.saveToDevice) {
        // Queue the snapshot too: Clear All must not race an in-flight database read.
        filePath = await runLocal(async () => this.saveLocalBackup(await this.createBackup()));
      } else {
        const backupData = await this.createBackup();
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `cycle_backup_${timestamp}.json`;
        if (this.isWeb) {
          // Starting a browser download is only an attempt: the browser does
          // not confirm that a file was delivered or kept.
          this.downloadInBrowser(filename, JSON.stringify(backupData, null, 2));
          return filename;
        }

        const tempPath = `${FileSystem.cacheDirectory}${filename}`;
        await FileSystem.writeAsStringAsync(tempPath, JSON.stringify(backupData, null, 2));
        filePath = tempPath;
      }

      if (shareOptions.shareFile && await Sharing.isAvailableAsync()) {
        // expo-sharing resolves void and cannot report unavailable, cancel or
        // actual delivery. Never treat this legacy share path as a confirmed
        // save; only saveToDevice above records a local in-app copy.
        await Sharing.shareAsync(filePath, {
          mimeType: 'application/json',
          dialogTitle: 'Export Cycle Tracker Backup',
        });
      }

      return filePath;
    } catch (error) {
      console.error('Error exporting backup');
      throw error;
    }
  }

  /**
   * One save action from Settings. On native the user picks only a destination
   * folder; the newest verified in-app copy is reused when it matches current
   * data and private opt-in, otherwise a fresh verified copy is generated.
   * Nothing is written on cancellation, and destination files are never
   * overwritten.
   */
  static async saveBackupToDestination(): Promise<BackupSaveResult> {
    if (this.isWeb) {
      try {
        return await runLocal(async () => {
          const backup = await this.createBackup({ strict: true });
          const content = this.serializeBackupForSave(backup);
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const filename = `cycle_backup_${timestamp}.json`;
          this.downloadInBrowser(filename, content);
          // The browser may still cancel or discard the download, so it is
          // only an attempt. Leave local and confirmed timestamps untouched.
          return {
            status: 'saved' as const,
            filename,
            reused: false,
            destination: 'download' as const,
          };
        });
      } catch {
        return { status: 'error', message: 'Couldn’t prepare the backup file. Try again.' };
      }
    }

    const picked = await pickBackupDirectory();
    if (picked.status === 'cancelled') return { status: 'cancelled' };
    if (picked.status === 'error') {
      return { status: 'error', message: 'Couldn’t open the folder picker. Try again.' };
    }

    try {
      return await runLocal(async () => {
        const current = await this.createBackup({ strict: true });
        let content: string | null = null;
        let filename: string | null = null;
        let reused = false;
        let savedPath: string | null = null;

        try {
          const backups = await listLocalBackups();
          const newest = backups[0];
          if (newest) {
            const info = await FileSystem.getInfoAsync(newest.path);
            const readableFile =
              info.exists &&
              info.isDirectory === false &&
              typeof info.size === 'number' &&
              Number.isSafeInteger(info.size) &&
              info.size > 0 &&
              info.size <= MAX_BACKUP_BYTES;
            if (readableFile) {
              const existingContent = await FileSystem.readAsStringAsync(newest.path);
              if (this.getContentByteLength(existingContent) <= MAX_BACKUP_BYTES) {
                let parsed: unknown = null;
                try {
                  parsed = JSON.parse(existingContent);
                } catch {
                  parsed = null;
                }
                if (
                  parsed !== null &&
                  this.validateBackupData(parsed) &&
                  backupMatchesCurrentData(parsed, current)
                ) {
                  // Never forward the raw candidate bytes (duplicate keys, odd
                  // formatting or prototype-shaped extras). Reserialize the
                  // trusted current payload with the reused timestamp only.
                  const trustedReuse: BackupData = {
                    ...current,
                    timestamp: parsed.timestamp,
                  };
                  content = this.serializeBackupForSave(trustedReuse);
                  filename = newest.name;
                  reused = true;
                }
              }
            }
          }
        } catch {
          content = null;
          filename = null;
          reused = false;
        }

        if (content === null || filename === null) {
          const freshContent = this.serializeBackupForSave(current);
          savedPath = await this.saveLocalBackup(current, undefined, { prune: false });
          filename = this.basenameFromPath(savedPath);
          content = freshContent;
        }

        const savedName = await writeBackupFileToDirectory(
          picked.directory,
          filename,
          content
        );
        // Only a verified write to the picked folder counts as a confirmed
        // backup file save, including when a matching in-app copy was reused.
        // Re-read inside the queue so concurrent preference edits survive.
        const confirmedSettings = await this.readSettings();
        await this.writeSettings({
          ...confirmedSettings,
          lastConfirmedBackupTime: Date.now(),
        });
        if (savedPath) await this.pruneLocalBackups(savedPath);
        return {
          status: 'saved' as const,
          filename: savedName,
          reused,
          destination: 'file' as const,
        };
      });
    } catch {
      return { status: 'error', message: 'Couldn’t save the backup file. Try again.' };
    }
  }

  private static basenameFromPath(path: string): string {
    const clean = path.split(/[?#]/)[0];
    const tail = clean.slice(clean.lastIndexOf('/') + 1);
    try {
      return decodeURIComponent(tail) || 'cycle_backup.json';
    } catch {
      return tail || 'cycle_backup.json';
    }
  }

  private static async cleanupPickerTempFile(uri: string): Promise<void> {
    try {
      if (this.isWeb) {
        if (
          uri.startsWith('blob:') &&
          typeof URL !== 'undefined' &&
          typeof URL.revokeObjectURL === 'function'
        ) {
          URL.revokeObjectURL(uri);
        }
        return;
      }

      const cacheDir = FileSystem.cacheDirectory;
      if (typeof cacheDir !== 'string' || !cacheDir) return;
      const cacheRoot = cacheDir.endsWith('/') ? cacheDir : `${cacheDir}/`;
      const tempRoot = `${cacheRoot}DocumentPicker/`;
      if (!uri.startsWith(tempRoot)) return;
      const rawName = uri.slice(tempRoot.length);
      if (!rawName || rawName === '.' || rawName === '..') return;
      if (/[\\/?#]/.test(rawName)) return;
      let decodedName: string;
      try {
        decodedName = decodeURIComponent(rawName);
      } catch {
        return;
      }
      if (
        !decodedName ||
        decodedName === '.' ||
        decodedName === '..' ||
        /[\\/]/.test(decodedName)
      ) {
        return;
      }

      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || info.isDirectory !== false) return;
      await FileSystem.deleteAsync(uri);
    } catch {
      // Cleanup is best effort and must never mask the picker outcome.
    }
  }

  private static async loadBackupFile(filePath?: string): Promise<BackupFileLoadResult> {
    let pickerTempUri: string | null = null;
    try {
      let backupFilePath = filePath;

      if (!backupFilePath) {
        let result;
        try {
          result = await DocumentPicker.getDocumentAsync({
            type: 'application/json',
            copyToCacheDirectory: true,
            base64: false,
          });
        } catch {
          return { status: 'error', message: 'Could not open the file picker.' };
        }

        if (result.canceled) {
          return { status: 'cancelled' };
        }

        const asset = result.assets?.[0];
        if (!asset?.uri) {
          return { status: 'error', message: 'No file selected' };
        }

        backupFilePath = asset.uri;
        pickerTempUri = asset.uri;
        if (
          typeof asset.size === 'number' &&
          Number.isFinite(asset.size) &&
          asset.size > MAX_BACKUP_BYTES
        ) {
          return { status: 'error', message: this.tooLargeMessage() };
        }
      }

      if (!backupFilePath) {
        return { status: 'error', message: 'No backup file path provided' };
      }

      // DocumentPicker returns a blob URL on web, which FileSystem can't read; fetch it.
      let backupContent: string;

      if (this.isWeb) {
        const response = await fetch(backupFilePath);
        const declaredLength = Number(response.headers.get('content-length'));
        if (Number.isFinite(declaredLength) && declaredLength > MAX_BACKUP_BYTES) {
          return { status: 'error', message: this.tooLargeMessage() };
        }
        backupContent = await response.text();
      } else {
        const fileInfo = await FileSystem.getInfoAsync(backupFilePath);
        if (
          fileInfo.exists &&
          'size' in fileInfo &&
          typeof fileInfo.size === 'number' &&
          fileInfo.size > MAX_BACKUP_BYTES
        ) {
          return { status: 'error', message: this.tooLargeMessage() };
        }
        backupContent = await FileSystem.readAsStringAsync(backupFilePath);
      }

      // Content-Length is not always available (blob URLs); check the actual
      // text before parsing so an oversized file never reaches validation.
      if (this.getContentByteLength(backupContent) > MAX_BACKUP_BYTES) {
        return { status: 'error', message: this.tooLargeMessage() };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(backupContent);
      } catch {
        return { status: 'error', message: 'Choose a valid PrivateCycle backup file.' };
      }

      if (!this.validateBackupData(parsed)) {
        return { status: 'error', message: 'Choose a valid PrivateCycle backup file.' };
      }

      return { status: 'ready', backupData: parsed };
    } catch {
      console.error('Error importing backup');
      return { status: 'error', message: 'Could not read this backup file.' };
    } finally {
      if (pickerTempUri) await this.cleanupPickerTempFile(pickerTempUri);
    }
  }

  /** Reads, caps and validates a backup file without mutating anything. */
  static async previewBackupImport(filePath?: string): Promise<BackupPreviewResult> {
    const loaded = await this.loadBackupFile(filePath);
    if (loaded.status === 'cancelled') return { status: 'cancelled' };
    if (loaded.status === 'error') return loaded;

    const backupData = loaded.backupData;
    const intimateData = backupData.data.intimateData;
    return {
      status: 'ready',
      preview: {
        backupData,
        trackedDays: this.countTrackedDays(backupData.data.dailyData),
        timestamp: backupData.timestamp,
        hasPrivateSection: intimateData !== undefined,
        privateDays: intimateData ? Object.keys(intimateData).length : 0,
      },
    };
  }

  static async importBackup(filePath?: string): Promise<{ success: boolean; message: string; cancelled?: boolean; stats?: any }> {
    try {
      const loaded = await this.loadBackupFile(filePath);
      if (loaded.status === 'cancelled') {
        return { success: false, cancelled: true, message: 'Import cancelled' };
      }
      if (loaded.status === 'error') {
        return { success: false, message: loaded.message };
      }

      const backupData = loaded.backupData;
      await this.restoreFromBackup(backupData);

      const totalDays = this.countTrackedDays(backupData.data.dailyData);
      const privateDays = backupData.data.intimateData
        ? Object.keys(backupData.data.intimateData).length
        : 0;
      const stats = {
        version: backupData.version,
        timestamp: new Date(backupData.timestamp).toLocaleString(),
        totalDays,
        dateRange: backupData.metadata.dateRange,
        includesPrivateData: backupData.data.intimateData !== undefined,
        privateDays,
      };

      return {
        success: true,
        message: `Successfully imported backup with ${totalDays} ${totalDays === 1 ? 'day' : 'days'} of data`,
        stats
      };
    } catch (error) {
      console.error('Error importing backup');
      return { success: false, message: `Import failed: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
  }

  private static countTrackedDays(dailyData: { [date: string]: DailyData }): number {
    return Object.values(dailyData).filter(dayHasContent).length;
  }

  private static tooLargeMessage(): string {
    return `Backup file is too large. The maximum supported size is ${this.formatFileSize(MAX_BACKUP_BYTES)}.`;
  }

  private static getContentByteLength(content: string): number {
    try {
      return new TextEncoder().encode(content).length;
    } catch {
      // UTF-8 bytes are never fewer than UTF-16 code units, so this is a safe
      // lower bound if the runtime has no TextEncoder.
      return content.length;
    }
  }

  static async restoreFromBackup(backupData: BackupData): Promise<void> {
    // Validate here as well as in importBackup: restore is the only path that
    // mutates the database, so every caller (including future import preview
    // and merge flows) must go through the same safety check. Invalid input is
    // a user error, not an app failure, so it is not logged as one.
    if (!this.validateBackupData(backupData)) {
      throw new Error('Invalid backup data');
    }

    try {
      // One DataService transaction replaces the cycle data and, when the file
      // includes it, the private calendar. A failed write rolls everything back
      // instead of leaving the user with cleared tables.
      await DataService.replaceAllData(
        backupData.data.dailyData,
        backupData.data.intimateData
      );
    } catch (error) {
      console.error('Error restoring from backup');
      throw error;
    }
  }

  static validateBackupData(data: unknown): data is BackupData {
    return validateBackupPayload(data);
  }

  static async getLocalBackups(): Promise<LocalBackup[]> {
    if (this.isWeb) return [];
    return runLocal(listLocalBackups).catch(() => []);
  }

  static async deleteBackup(filePath: string): Promise<void> {
    if (!this.isWeb) await runLocal(() => deleteLocalBackup(filePath));
  }

  static async performAutoBackup(): Promise<boolean> {
    if (this.isWeb) return false;
    return runLocal(async () => {
      const settings = await this.getBackupSettings();
      if (!settings.autoBackupEnabled) return false;

      const elapsed = Date.now() - (settings.lastBackupTime ?? 0);
      if (elapsed < this.getFrequencyInMs(settings.autoBackupFrequency)) return false;

      await this.saveLocalBackup(await this.createBackup());
      return true;
    }).catch(() => false);
  }

  static getFrequencyInMs(frequency: 'daily' | 'weekly' | 'monthly'): number {
    const day = 24 * 60 * 60 * 1000;
    switch (frequency) {
      case 'daily':
        return day;
      case 'weekly':
        return day * 7;
      case 'monthly':
        return day * 30;
      default:
        return day * 7;
    }
  }

  static async clearAllData(): Promise<void> {
    await runLocal(async () => {
      await DataService.clearAllData();
      if (!this.isWeb) await clearLocalBackups();
      await AsyncStorage.removeItem(this.BACKUP_SETTINGS_KEY);
    });
  }

  static formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  static async getBackupStats(): Promise<{
    totalBackups: number;
    totalSize: number;
    lastBackup: Date | null;
    nextAutoBackup: Date | null;
  }> {
    try {
      const backups = await this.getLocalBackups();
      const settings = await this.getBackupSettings();
      
      const totalSize = backups.reduce((sum, backup) => sum + backup.size, 0);
      
      let lastBackup: Date | null = null;
      if (backups.length > 0) {
        const latestBackup = backups[0];
        const epochTime = new Date(0).getTime();
        if (latestBackup.date.getTime() > epochTime) {
          lastBackup = latestBackup.date;
        }
      }
      
      if (!lastBackup && settings.lastBackupTime && settings.lastBackupTime > 0) {
        lastBackup = new Date(settings.lastBackupTime);
      }
      
      let nextAutoBackup: Date | null = null;
      if (settings.autoBackupEnabled && settings.lastBackupTime) {
        const frequencyMs = this.getFrequencyInMs(settings.autoBackupFrequency);
        nextAutoBackup = new Date(settings.lastBackupTime + frequencyMs);
      }

      return {
        totalBackups: backups.length,
        totalSize,
        lastBackup,
        nextAutoBackup,
      };
    } catch {
      console.error('Error getting backup stats');
      return {
        totalBackups: 0,
        totalSize: 0,
        lastBackup: null,
        nextAutoBackup: null,
      };
    }
  }


}
