import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { BackupData, BackupService, BackupSettings } from '@/services/BackupService';
import { MAX_BACKUP_BYTES } from '@/services/BackupValidation';
import { DataService } from '@/services/DataService';
import { PrivateAccessService } from '@/services/PrivateAccessService';

jest.mock('@/services/DataService', () => {
  const actual = jest.requireActual('@/services/DataService');
  return {
    DataService: {
      getAllDailyData: jest.fn(),
      getIntimateData: jest.fn(),
      clearAllData: jest.fn(),
    },
    dayHasContent: actual.dayHasContent,
  };
});

const fs = jest.mocked(FileSystem);
const root = `${fs.documentDirectory}backups/`;
const now = Date.parse('2026-03-15T10:30:00.000Z');
const backup: BackupData = {
  version: '1.0.0',
  timestamp: now,
  data: { dailyData: {} },
  metadata: { totalDays: 0, dateRange: { start: null, end: null } },
};
const settings: BackupSettings = {
  autoBackupEnabled: true,
  autoBackupFrequency: 'daily',
  keepLocalBackups: 2,
  lastBackupTime: 1,
  lastConfirmedBackupTime: null,
};
const name = (day: number) => `cycle_backup_2026-03-${day}T10-30-00-000Z.json`;
const path = (day: number) => root + name(day);
const files = new Map<string, { content: string; modified: number; directory?: boolean }>();
const seed = (uri: string, modified = 0) => files.set(uri, { content: 'original', modified });
const paths = async () => (await BackupService.getLocalBackups()).map(b => b.path);

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(Date, 'now').mockReturnValue(now);
  jest.mocked(DataService.getAllDailyData).mockResolvedValue({});
  jest.spyOn(PrivateAccessService, 'isBackupEnabled').mockResolvedValue(false);
  files.clear();
  fs.getInfoAsync.mockImplementation(async uri => {
    const file = files.get(uri);
    if (uri !== root && !file) return { uri, exists: false, isDirectory: false };
    return {
      uri, exists: true, isDirectory: uri === root || !!file?.directory,
      size: Buffer.byteLength(file?.content ?? ''), modificationTime: file?.modified ?? 0,
    };
  });
  fs.readDirectoryAsync.mockImplementation(async dir =>
    [...files.keys()].filter(uri => uri.startsWith(dir)).map(uri => uri.slice(dir.length))
  );
  fs.writeAsStringAsync.mockImplementation(async (uri, content) => {
    files.set(uri, { content, modified: now / 1000 });
  });
  fs.readAsStringAsync.mockImplementation(async uri => files.get(uri)!.content);
  fs.moveAsync.mockImplementation(async ({ from, to }) => {
    files.set(to, files.get(from)!);
    files.delete(from);
  });
  fs.deleteAsync.mockImplementation(async uri => {
    files.delete(uri);
  });
});

afterEach(() => jest.restoreAllMocks());

describe('local backup files and settings', () => {
  it('returns an empty list and falls back to the stored backup time when listing fails', async () => {
    await expect(BackupService.getLocalBackups()).resolves.toEqual([]);
    await BackupService.saveBackupSettings({ ...settings, lastBackupTime: now });
    seed(path(12));
    fs.readDirectoryAsync.mockRejectedValue(new Error(`Failed to read ${root}`));
    await expect(BackupService.getLocalBackups()).resolves.toEqual([]);
    await expect(BackupService.getBackupStats()).resolves.toEqual({
      totalBackups: 0, totalSize: 0, lastBackup: new Date(now), nextAutoBackup: new Date(now + 86400000),
    });
  });

  it.each([undefined, null, false, '2', -1, 0, 1.5, 11])('defaults invalid retention %p to five', async value => {
    await AsyncStorage.setItem('backup_settings', JSON.stringify({ ...settings, keepLocalBackups: value }));
    await expect(BackupService.getBackupSettings()).resolves.toEqual({ ...settings, keepLocalBackups: 5 });
  });

  it('recovers corrupt preferences and only persists bounded integer limits', async () => {
    await AsyncStorage.setItem('backup_settings', '{broken');
    await expect(BackupService.getBackupSettings()).resolves.toMatchObject({
      autoBackupEnabled: false,
      keepLocalBackups: 5,
      lastBackupTime: null,
      lastConfirmedBackupTime: null,
    });
    for (const limit of [1, 10, Infinity, NaN, 12, 3.5]) {
      await BackupService.saveBackupSettings({ ...settings, keepLocalBackups: limit });
      const stored = JSON.parse((await AsyncStorage.getItem('backup_settings'))!);
      expect(stored.keepLocalBackups).toBe([1, 10].includes(limit) ? limit : 5);
    }
  });

  it('uses seconds, falls back to the full UTC filename, and breaks ties independent of listing order', async () => {
    const legacy = root + 'cycle_backup_2026-03-14T10-30-00.json';
    const fractional = root + 'cycle_backup_2026-03-14T10-30-00-123Z.json';
    seed(path(11), now / 1000);
    seed(legacy);
    seed(path(12), now / 1000);
    seed(fractional, NaN);
    const expected = [path(12), path(11), fractional, legacy];
    expect(await paths()).toEqual(expected);
    fs.readDirectoryAsync.mockResolvedValueOnce(expected.map(uri => uri.slice(root.length)));
    const listed = await BackupService.getLocalBackups();
    expect(listed.map(b => b.path)).toEqual(expected);
    expect(listed.map(b => b.date.getTime())).toEqual([now, now, now - 86400000 + 123, now - 86400000]);
  });

  it('ignores unrelated files, traversal, bad dates, missing files and directories even on clear-all', async () => {
    const unsafe = [
      'notes.json', 'cycle_backup_notes.json', 'cycle_backup_2026-02-30T10-30-00.json',
      `../${name(10)}`, `sub/${name(10)}`, `..\\${name(10)}`, `%2e%2e%2f${name(10)}`,
      `${name(10)}.tmp`, `${name(10)}?x`, name(11),
    ];
    for (const value of unsafe) seed(root + value);
    files.get(path(11))!.directory = true;
    const outside = `file:///cache/${name(13)}`;
    seed(outside);
    const preserved = new Map(files);
    seed(path(12));
    seed(path(13));
    fs.readDirectoryAsync.mockResolvedValueOnce([...unsafe, name(12), name(13), name(14)]);
    expect(await paths()).toEqual([path(13), path(12)]);
    for (const uri of [outside, root, ...unsafe.map(n => root + n)]) {
      await expect(BackupService.deleteBackup(uri)).rejects.toThrow();
    }
    await expect(BackupService.saveBackupToFile(backup, `../${name(10)}`)).rejects.toThrow();
    expect(fs.deleteAsync).not.toHaveBeenCalled();
    await BackupService.deleteBackup(path(12));
    await BackupService.saveBackupSettings({ ...settings, keepLocalBackups: 1 });
    await BackupService.saveBackupToFile(backup);
    expect(await paths()).toEqual([path(15)]);
    await BackupService.clearAllData();
    expect(DataService.clearAllData).toHaveBeenCalled();
    expect(files).toEqual(preserved);
    expect(await AsyncStorage.getItem('backup_settings')).toBeNull();
  });

  it('keeps legacy local timestamps separate from confirmed folder saves', async () => {
    const legacy = {
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 2,
      lastBackupTime: now,
    };
    await AsyncStorage.setItem('backup_settings', JSON.stringify(legacy));
    await expect(BackupService.getBackupSettings()).resolves.toEqual({
      ...legacy,
      lastConfirmedBackupTime: null,
    });

    await AsyncStorage.setItem(
      'backup_settings',
      JSON.stringify({ ...legacy, lastConfirmedBackupTime: 'not-a-time' })
    );
    await expect(BackupService.getBackupSettings()).resolves.toMatchObject({
      lastBackupTime: now,
      lastConfirmedBackupTime: null,
    });

    const confirmed = now - 3 * 24 * 60 * 60 * 1000;
    await AsyncStorage.setItem(
      'backup_settings',
      JSON.stringify({ ...legacy, lastConfirmedBackupTime: confirmed })
    );
    await expect(BackupService.getBackupSettings()).resolves.toMatchObject({
      lastBackupTime: now,
      lastConfirmedBackupTime: confirmed,
    });
  });

  it('does no local file work on the web', async () => {
    const os = Platform.OS;
    Platform.OS = 'web';
    try {
      expect(await paths()).toEqual([]);
      expect(await BackupService.performAutoBackup()).toBe(false);
      await BackupService.clearAllData();
      expect(fs.getInfoAsync).not.toHaveBeenCalled();
      expect(fs.readDirectoryAsync).not.toHaveBeenCalled();
      expect(fs.writeAsStringAsync).not.toHaveBeenCalled();
    } finally {
      Platform.OS = os;
    }
  });
});

describe('verified local saves', () => {
  beforeEach(async () => {
    await BackupService.saveBackupSettings(settings);
    seed(path(11));
    seed(path(12));
  });

  it('keeps the default five files and removes only the excess oldest first', async () => {
    await AsyncStorage.clear();
    for (const day of [14, 10, 13]) seed(path(day));
    await BackupService.saveBackupToFile(backup);
    expect(await paths()).toEqual([15, 14, 13, 12, 11].map(path));
    expect(fs.deleteAsync.mock.calls).toEqual([[path(10)]]);
    expect((await BackupService.getBackupSettings()).lastBackupTime).toBe(now);
  });

  it('keeps the just-saved manual copy under clock skew and leaves share-only exports outside retention', async () => {
    await BackupService.saveBackupSettings({ ...settings, keepLocalBackups: 1 });
    seed(path(18), now / 1000 + 60);
    await BackupService.exportBackup({ shareFile: true });
    expect(await paths()).toEqual([path(18), path(12), path(11)]);
    expect(await BackupService.getBackupSettings()).toEqual({
      ...settings,
      keepLocalBackups: 1,
      lastConfirmedBackupTime: null,
    });
    const saved = await BackupService.exportBackup({ saveToDevice: true });
    expect(await paths()).toEqual([saved]);
    expect(JSON.parse(files.get(saved)!.content)).toEqual(backup);
  });

  it('records only the local copy time for local saves and legacy exports, never a confirmed folder save', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const confirmed = now - 5 * 24 * 60 * 60 * 1000;
    await BackupService.saveBackupSettings({
      ...settings,
      keepLocalBackups: 1,
      lastConfirmedBackupTime: confirmed,
    });
    const sharingAvailable = jest
      .spyOn(Sharing, 'isAvailableAsync')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const share = jest
      .spyOn(Sharing, 'shareAsync')
      .mockRejectedValueOnce(new Error('share cancelled'))
      .mockResolvedValue(undefined as never);

    // Share-only exports do not create an in-app copy or confirm delivery.
    await expect(BackupService.exportBackup({ shareFile: true })).rejects.toThrow();
    expect(await BackupService.getBackupSettings()).toEqual({
      ...settings,
      keepLocalBackups: 1,
      lastConfirmedBackupTime: confirmed,
    });

    // Sharing unavailable is not a confirmed save either.
    await BackupService.exportBackup({ shareFile: true });
    expect(await BackupService.getBackupSettings()).toEqual({
      ...settings,
      keepLocalBackups: 1,
      lastConfirmedBackupTime: confirmed,
    });

    // saveToDevice creates a local in-app copy (local stamp only), even when
    // expo-sharing resolves without reporting whether anything was delivered.
    await BackupService.exportBackup({ saveToDevice: true });
    expect(await BackupService.getBackupSettings()).toEqual({
      ...settings,
      keepLocalBackups: 1,
      lastBackupTime: now,
      lastConfirmedBackupTime: confirmed,
    });
    expect(sharingAvailable).toHaveBeenCalled();
    expect(share).toHaveBeenCalled();
    errorSpy.mockRestore();
    sharingAvailable.mockRestore();
    share.mockRestore();
  });

  it('keeps the local and confirmed stamps across concurrent preference edits, due saves and Clear All', async () => {
    const confirmed = now - 4 * 24 * 60 * 60 * 1000;
    await BackupService.saveBackupSettings({
      ...settings,
      keepLocalBackups: 5,
      lastConfirmedBackupTime: confirmed,
    });
    const [, saved] = await Promise.all([
      BackupService.updateBackupPreferences({ autoBackupFrequency: 'monthly' }),
      BackupService.performAutoBackup(),
      BackupService.updateBackupPreferences({ autoBackupEnabled: false }),
    ]);
    expect(saved).toBe(true);
    await expect(BackupService.getBackupSettings()).resolves.toEqual({
      autoBackupEnabled: false,
      autoBackupFrequency: 'monthly',
      keepLocalBackups: 5,
      lastBackupTime: now,
      lastConfirmedBackupTime: confirmed,
    });

    await BackupService.clearAllData();
    await expect(BackupService.getBackupSettings()).resolves.toEqual({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 5,
      lastBackupTime: null,
      lastConfirmedBackupTime: null,
    });
  });

  it('serializes simultaneous due checks, respects the private opt-in, and applies the same limit', async () => {
    const intimateData = { '2026-03-10': { date: '2026-03-10', protection: 'na', note: '🌸' } } as const;
    jest.mocked(PrivateAccessService.isBackupEnabled).mockResolvedValue(true);
    jest.mocked(DataService.getIntimateData).mockResolvedValue(intimateData);
    const checks = await Promise.all([BackupService.performAutoBackup(), BackupService.performAutoBackup()]);
    expect(checks).toEqual([true, false]);
    expect(await paths()).toEqual([path(15), path(12)]);
    expect(JSON.parse(files.get(path(15))!.content).data.intimateData).toEqual(intimateData);
    expect(await BackupService.getBackupSettings()).toEqual({
      ...settings,
      lastBackupTime: now,
      lastConfirmedBackupTime: null,
    });
  });

  it('orders manual snapshots, foreground due checks and Clear All without resurrecting data', async () => {
    const [, automatic] = await Promise.all([
      BackupService.exportBackup({ saveToDevice: true }),
      BackupService.performAutoBackup(),
      BackupService.clearAllData(),
    ]);
    expect(automatic).toBe(false);
    expect(fs.moveAsync).toHaveBeenCalledTimes(1);
    expect(files.size).toBe(0);
    expect(await AsyncStorage.getItem('backup_settings')).toBeNull();
  });

  it('merges overlapping preference edits around a due save without losing the new stamp or limit', async () => {
    const staleToggle = { autoBackupEnabled: false, lastBackupTime: null, keepLocalBackups: 5 };
    const [, saved] = await Promise.all([
      BackupService.updateBackupPreferences({ autoBackupFrequency: 'monthly' }),
      BackupService.performAutoBackup(),
      BackupService.updateBackupPreferences(staleToggle),
    ]);
    expect(saved).toBe(true);
    expect(await BackupService.getBackupSettings()).toEqual({
      autoBackupEnabled: false,
      autoBackupFrequency: 'monthly',
      keepLocalBackups: 2,
      lastBackupTime: now,
      lastConfirmedBackupTime: null,
    });
    expect(await paths()).toEqual([path(15), path(12)]);
  });

  it('does not overwrite settings or prune files when preferences cannot be read', async () => {
    const error = new Error('Storage unavailable');
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(error).mockRejectedValueOnce(error);
    await expect(BackupService.updateBackupPreferences({ autoBackupEnabled: false })).rejects.toThrow();
    await expect(BackupService.saveBackupToFile(backup)).rejects.toThrow();
    expect(await BackupService.getBackupSettings()).toEqual(settings);
    expect(files.get(path(11))?.content).toBe('original');
    expect(files.get(path(12))?.content).toBe('original');
    expect(fs.deleteAsync).not.toHaveBeenCalled();
  });

  it('keeps overlapping same-name saves distinct without clobbering old files or pending writes', async () => {
    await BackupService.saveBackupSettings({ ...settings, keepLocalBackups: 5 });
    seed(path(15));
    const pending = root + 'cycle_backup_2026-03-15T10-30-00-001Z.json.privatecycle-pending';
    seed(pending);
    const [first, second] = await Promise.all([
      BackupService.saveBackupToFile(backup, name(15)),
      BackupService.saveBackupToFile({ ...backup, timestamp: now + 1 }, name(15)),
    ]);
    expect(await paths()).toEqual([second, first, path(15), path(12), path(11)]);
    expect(JSON.parse(files.get(first)!.content).timestamp).toBe(now);
    expect(JSON.parse(files.get(second)!.content).timestamp).toBe(now + 1);
    expect(files.get(path(15))!.content).toBe('original');
    expect(files.get(pending)!.content).toBe('original');
    await BackupService.clearAllData();
    expect(files.size).toBe(0);
  });

  it('rejects invalid nested data and oversized UTF-8 before old backups can be displaced', async () => {
    const invalid = { ...backup, metadata: { ...backup.metadata, dateRange: { start: '2026-02-30', end: null } } };
    const oversized = { ...backup, extra: 'ö'.repeat(MAX_BACKUP_BYTES / 2) };
    await expect(BackupService.saveBackupToFile(invalid)).rejects.toThrow();
    await expect(BackupService.saveBackupToFile(oversized)).rejects.toThrow();
    expect(await paths()).toEqual([path(12), path(11)]);
    expect(await BackupService.getBackupSettings()).toEqual(settings);
    expect(fs.moveAsync).not.toHaveBeenCalled();
  });

  it.each(['write', 'short write', 'valid but different', 'read', 'move', 'bad promotion'])(
    'preserves every original and the due time on a failed %s; the next save retries',
    async failure => {
      const originals = new Map(files);
      const error = new Error(`I/O failed at ${path(15)}`);
      if (failure === 'write') fs.writeAsStringAsync.mockRejectedValueOnce(error);
      if (failure === 'short write') fs.writeAsStringAsync.mockImplementationOnce(async (uri, text) => {
        files.set(uri, { content: text.slice(0, -1), modified: 0 });
      });
      if (failure === 'valid but different') {
        fs.readAsStringAsync.mockResolvedValueOnce(JSON.stringify({ ...backup, timestamp: now - 1 }, null, 2));
      }
      if (failure === 'read') fs.readAsStringAsync.mockRejectedValueOnce(error);
      if (failure === 'move') fs.moveAsync.mockRejectedValueOnce(error);
      if (failure === 'bad promotion') fs.moveAsync.mockImplementationOnce(async ({ from, to }) => {
        files.delete(from);
        seed(to);
      });
      expect(await BackupService.performAutoBackup()).toBe(false);
      expect(files).toEqual(originals);
      expect(await BackupService.getBackupSettings()).toEqual(settings);
      expect(await BackupService.performAutoBackup()).toBe(true);
      expect(await paths()).toEqual([path(15), path(12)]);
    }
  );

  it.each(['listing', 'deletion'])('keeps a verified save despite cleanup %s failure and retries later', async failure => {
    const error = new Error('Storage busy');
    if (failure === 'listing') fs.readDirectoryAsync.mockRejectedValueOnce(error);
    else fs.deleteAsync.mockRejectedValueOnce(error);
    const saved = await BackupService.saveBackupToFile(backup);
    expect(await paths()).toEqual([saved, path(12), path(11)]);
    expect((await BackupService.getBackupSettings()).lastBackupTime).toBe(now);
    const next = await BackupService.saveBackupToFile(backup);
    expect(await paths()).toEqual([next, saved]);
  });
});
