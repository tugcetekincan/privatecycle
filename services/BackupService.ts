import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DataService, DailyData, IntimateData } from './DataService';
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
  lastBackupTime: number | null;
}

function normalizeSettings(value?: Partial<BackupSettings> | null): BackupSettings {
  const { autoBackupEnabled, autoBackupFrequency, keepLocalBackups, lastBackupTime } = value ?? {};
  return {
    autoBackupEnabled: autoBackupEnabled === true,
    autoBackupFrequency: autoBackupFrequency === 'daily' || autoBackupFrequency === 'monthly'
      ? autoBackupFrequency : 'weekly',
    keepLocalBackups: typeof keepLocalBackups === 'number' && Number.isInteger(keepLocalBackups)
      && keepLocalBackups >= 1 && keepLocalBackups <= 10 ? keepLocalBackups : 5,
    lastBackupTime: typeof lastBackupTime === 'number' && lastBackupTime > 0
      && Number.isFinite(new Date(lastBackupTime).getTime()) ? lastBackupTime : null,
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

  static async getBackupSettings(): Promise<BackupSettings> {
    return this.readSettings().catch(() => normalizeSettings());
  }

  static async saveBackupSettings(settings: BackupSettings): Promise<void> {
    await AsyncStorage.setItem(this.BACKUP_SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
  }

  static async updateBackupPreferences(
    changes: Partial<Pick<BackupSettings, 'autoBackupEnabled' | 'autoBackupFrequency'>>
  ): Promise<void> {
    await runLocal(async () => {
      const current = await this.readSettings();
      await this.saveBackupSettings({
        ...current,
        autoBackupEnabled: changes.autoBackupEnabled ?? current.autoBackupEnabled,
        autoBackupFrequency: changes.autoBackupFrequency ?? current.autoBackupFrequency,
      });
    });
  }

  static async createBackup(): Promise<BackupData> {
    try {
      const dailyData = await DataService.getAllDailyData();
      const dates = Object.keys(dailyData).sort();

      // Private calendar data is opt-in and excluded by default. A failure to
      // read the preference must not break normal cycle backups.
      let intimateData: IntimateData | undefined;
      try {
        if (await PrivateAccessService.isBackupEnabled()) {
          const loaded = await DataService.getIntimateData();
          if (Object.keys(loaded).length > 0) {
            intimateData = loaded;
          }
        }
      } catch {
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

  private static async saveLocalBackup(backupData: BackupData, filename?: string): Promise<string> {
    if (this.isWeb) throw new Error('Local backups are unavailable on web');
    const content = JSON.stringify(backupData, null, 2);
    if (this.getContentByteLength(content) > MAX_BACKUP_BYTES) throw new Error(this.tooLargeMessage());

    const path = await writeLocalBackup(content, filename);
    // Never replace unreadable preferences with defaults or prune on a failed read.
    const settings = await this.readSettings();
    await this.saveBackupSettings({ ...settings, lastBackupTime: Date.now() });

    try {
      const backups = await listLocalBackups();
      // Reserve one slot for this verified file even if the device clock went back.
      if (!backups.some(backup => backup.path === path)) return path;
      const previous = backups.filter(backup => backup.path !== path);
      for (const old of previous.slice(settings.keepLocalBackups - 1).reverse()) {
        await deleteLocalBackup(old.path);
      }
    } catch {
      // The backup is complete. A later successful save retries any excess.
    }
    return path;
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
          this.downloadInBrowser(filename, JSON.stringify(backupData, null, 2));
          const settings = await this.getBackupSettings();
          settings.lastBackupTime = Date.now();
          await this.saveBackupSettings(settings);
          return filename;
        }

        const tempPath = `${FileSystem.cacheDirectory}${filename}`;
        await FileSystem.writeAsStringAsync(tempPath, JSON.stringify(backupData, null, 2));
        filePath = tempPath;
      }

      if (shareOptions.shareFile && await Sharing.isAvailableAsync()) {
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

  static async importBackup(filePath?: string): Promise<{ success: boolean; message: string; cancelled?: boolean; stats?: any }> {
    try {
      let backupFilePath = filePath;
      
      if (!backupFilePath) {
        const result = await DocumentPicker.getDocumentAsync({
          type: 'application/json',
          copyToCacheDirectory: true,
        });

        if (result.canceled) {
          return { success: false, cancelled: true, message: 'Import cancelled' };
        }

        if (!result.assets[0]?.uri) {
          return { success: false, message: 'No file selected' };
        }

        backupFilePath = result.assets[0].uri;
      }

      if (!backupFilePath) {
        return { success: false, message: 'No backup file path provided' };
      }

      // DocumentPicker returns a blob URL on web, which FileSystem can't read; fetch it.
      let backupContent: string;

      if (this.isWeb) {
        const response = await fetch(backupFilePath);
        const declaredLength = Number(response.headers.get('content-length'));
        if (Number.isFinite(declaredLength) && declaredLength > MAX_BACKUP_BYTES) {
          return { success: false, message: this.tooLargeMessage() };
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
          return { success: false, message: this.tooLargeMessage() };
        }
        backupContent = await FileSystem.readAsStringAsync(backupFilePath);
      }

      // Content-Length is not always available (blob URLs); check the actual
      // text before parsing so an oversized file never reaches validation.
      if (this.getContentByteLength(backupContent) > MAX_BACKUP_BYTES) {
        return { success: false, message: this.tooLargeMessage() };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(backupContent);
      } catch {
        return { success: false, message: 'This file is not valid JSON.' };
      }

      if (!this.validateBackupData(parsed)) {
        return { success: false, message: 'Invalid backup file format' };
      }

      const backupData = parsed;
      await this.restoreFromBackup(backupData);

      const totalDays = Object.keys(backupData.data.dailyData).length;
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
        message: `Successfully imported backup with ${totalDays} days of data`,
        stats
      };
    } catch (error) {
      console.error('Error importing backup');
      return { success: false, message: `Import failed: ${error instanceof Error ? error.message : 'Unknown error'}` };
    }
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
