import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { BackupData, BackupService } from '@/services/BackupService';
import { MAX_BACKUP_BYTES } from '@/services/BackupValidation';
import { DataService, DailyData, IntimateData } from '@/services/DataService';
import { PrivateAccessService } from '@/services/PrivateAccessService';
import {
  pickBackupDirectory,
  writeBackupFileToDirectory,
} from '@/services/BackupDestination';

jest.mock('@/services/DataService', () => {
  const actual = jest.requireActual('@/services/DataService');
  return {
    DataService: {
      getAllDailyData: jest.fn(),
      getIntimateData: jest.fn(),
      clearAllData: jest.fn(),
      replaceAllData: jest.fn(),
    },
    dayHasContent: actual.dayHasContent,
  };
});

jest.mock('@/services/PrivateAccessService', () => ({
  PrivateAccessService: { isBackupEnabled: jest.fn() },
}));

jest.mock('@/services/BackupDestination', () => ({
  pickBackupDirectory: jest.fn(),
  writeBackupFileToDirectory: jest.fn(),
  isDirectoryPickerCancelled: jest.fn(),
}));

const fs = jest.mocked(FileSystem);
const mockedDataService = DataService as jest.Mocked<typeof DataService>;
const mockedPrivateAccess = PrivateAccessService as jest.Mocked<typeof PrivateAccessService>;
const mockedPickDirectory = pickBackupDirectory as jest.Mock;
const mockedWriteDestination = writeBackupFileToDirectory as jest.Mock;
const getDocumentAsync = DocumentPicker.getDocumentAsync as jest.Mock;

const root = `${fs.documentDirectory}backups/`;
const now = Date.parse('2026-03-15T10:30:00.000Z');
const oldTime = Date.parse('2026-03-10T08:00:00.000Z');

const day = (date: string, overrides: Partial<DailyData> = {}): DailyData => ({
  date,
  isPeriod: true,
  flowLevel: 'medium',
  symptoms: ['cramps'],
  mood: 'calm',
  isOvulation: false,
  ...overrides,
});

const privateDay = (date: string, note = 'private note'): IntimateData[string] => ({
  date,
  protection: 'protected',
  note,
});

const makeBackup = (
  dailyData: Record<string, DailyData>,
  intimateData?: IntimateData,
  timestamp = now - 86400000
): BackupData => {
  const dates = Object.keys(dailyData).sort();
  return {
    version: '1.0.0',
    timestamp,
    data: { dailyData, ...(intimateData ? { intimateData } : {}) },
    metadata: {
      totalDays: dates.length,
      dateRange: {
        start: dates[0] ?? null,
        end: dates[dates.length - 1] ?? null,
      },
      ...(intimateData
        ? {
            includesPrivateData: true,
            privateDays: Object.keys(intimateData).length,
          }
        : {}),
    },
  };
};

const files = new Map<string, { content: string; modified: number; directory?: boolean }>();
const seedFile = (uri: string, content: string, modified = oldTime / 1000) => {
  files.set(uri, { content, modified });
};
const backupName = (dayOfMonth: number) => `cycle_backup_2026-03-${String(dayOfMonth).padStart(2, '0')}T08-00-00-000Z.json`;
const backupPath = (dayOfMonth: number) => root + backupName(dayOfMonth);
const freshName = (offset = 0) =>
  `cycle_backup_2026-03-15T10-30-00-${String(offset).padStart(3, '0')}Z.json`;
const freshPath = (offset = 0) => root + freshName(offset);

let originalPlatform: typeof Platform.OS;

beforeEach(async () => {
  originalPlatform = Platform.OS;
  Platform.OS = 'ios';
  await AsyncStorage.clear();
  jest.spyOn(Date, 'now').mockReturnValue(now);
  files.clear();
  mockedDataService.getAllDailyData.mockReset().mockResolvedValue({});
  mockedDataService.getIntimateData.mockReset().mockResolvedValue({});
  mockedDataService.replaceAllData.mockReset().mockResolvedValue(undefined);
  mockedPrivateAccess.isBackupEnabled.mockReset().mockResolvedValue(false);
  mockedPickDirectory.mockReset().mockResolvedValue({
    status: 'picked',
    directory: { uri: 'file:///picked/' },
  });
  mockedWriteDestination
    .mockReset()
    .mockImplementation(async (_directory: unknown, filename: string) => filename);
  getDocumentAsync.mockReset().mockResolvedValue({ canceled: true, assets: [] });

  fs.getInfoAsync.mockImplementation(async (uri: string) => {
    const file = files.get(uri);
    if (uri !== root && !file) return { uri, exists: false, isDirectory: false };
    return {
      uri,
      exists: true,
      isDirectory: uri === root || !!file?.directory,
      size: Buffer.byteLength(file?.content ?? ''),
      modificationTime: file?.modified ?? 0,
    };
  });
  fs.readDirectoryAsync.mockImplementation(async (dir: string) =>
    [...files.keys()]
      .filter((uri) => uri.startsWith(dir) && uri.slice(dir.length).indexOf('/') === -1)
      .map((uri) => uri.slice(dir.length))
  );
  fs.writeAsStringAsync.mockImplementation(async (uri: string, content: string) => {
    files.set(uri, { content, modified: now / 1000 });
  });
  fs.readAsStringAsync.mockImplementation(async (uri: string) => {
    const file = files.get(uri);
    if (!file) throw new Error('missing file');
    return file.content;
  });
  fs.moveAsync.mockImplementation(async ({ from, to }: { from: string; to: string }) => {
    const source = files.get(from);
    if (!source) throw new Error('missing source');
    files.set(to, source);
    files.delete(from);
  });
  fs.deleteAsync.mockImplementation(async (uri: string) => {
    files.delete(uri);
  });
});

afterEach(() => {
  Platform.OS = originalPlatform;
  jest.restoreAllMocks();
});

const captureWrite = () => {
  const call = mockedWriteDestination.mock.calls[mockedWriteDestination.mock.calls.length - 1];
  return { directory: call[0], filename: call[1] as string, content: call[2] as string };
};

describe('BackupService.saveBackupToDestination', () => {
  it('does nothing when the destination picker is cancelled or unavailable', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const confirmed = oldTime - 86400000;
    const stored = {
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly' as const,
      keepLocalBackups: 5,
      lastBackupTime: oldTime,
      lastConfirmedBackupTime: confirmed,
    };
    await BackupService.saveBackupSettings(stored);

    mockedPickDirectory.mockResolvedValueOnce({ status: 'cancelled' });
    await expect(BackupService.saveBackupToDestination()).resolves.toEqual({ status: 'cancelled' });
    expect(mockedDataService.getAllDailyData).not.toHaveBeenCalled();
    expect(mockedDataService.getIntimateData).not.toHaveBeenCalled();
    expect(mockedWriteDestination).not.toHaveBeenCalled();
    expect(files.size).toBe(0);
    expect(await BackupService.getBackupSettings()).toEqual(stored);

    mockedPickDirectory.mockResolvedValueOnce({ status: 'error' });
    const result = await BackupService.saveBackupToDestination();
    expect(result.status).toBe('error');
    expect(mockedDataService.getAllDailyData).not.toHaveBeenCalled();
    expect(mockedWriteDestination).not.toHaveBeenCalled();
    expect(files.size).toBe(0);
    expect(await BackupService.getBackupSettings()).toEqual(stored);
    errorSpy.mockRestore();
  });

  it('reuses the newest verified copy when the full payload matches and only the timestamp differs', async () => {
    const daily = { '2026-03-14': day('2026-03-14') };
    mockedDataService.getAllDailyData.mockResolvedValue(daily);
    const existing = makeBackup(daily, undefined, oldTime);
    seedFile(backupPath(14), JSON.stringify(existing, null, 2));
    await BackupService.saveBackupSettings({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 5,
      lastBackupTime: oldTime,
      lastConfirmedBackupTime: null,
    });

    const result = await BackupService.saveBackupToDestination();

    expect(result).toMatchObject({
      status: 'saved',
      reused: true,
      destination: 'file',
      filename: backupName(14),
    });
    expect(mockedWriteDestination).toHaveBeenCalledTimes(1);
    const write = captureWrite();
    expect(write.filename).toBe(backupName(14));
    expect(JSON.parse(write.content)).toEqual(existing);
    expect(write.content).toBe(JSON.stringify(existing, null, 2));
    expect([...files.keys()]).toEqual([backupPath(14)]);
    expect(fs.writeAsStringAsync).not.toHaveBeenCalled();
    const stored = await BackupService.getBackupSettings();
    expect(stored.lastBackupTime).toBe(oldTime);
    expect(stored.lastConfirmedBackupTime).toBe(now);
    expect(mockedDataService.getAllDailyData).toHaveBeenCalledWith({ strict: true });
  });

  it('generates a fresh verified local copy when the newest copy is missing, stale or changed by same-day edits/deletes', async () => {
    await BackupService.saveBackupSettings({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 5,
      lastBackupTime: oldTime,
      lastConfirmedBackupTime: null,
    });
    mockedDataService.getAllDailyData.mockResolvedValue({ '2026-03-15': day('2026-03-15') });

    const missing = await BackupService.saveBackupToDestination();
    expect(missing).toMatchObject({ status: 'saved', reused: false });
    expect([...files.keys()]).toEqual([freshPath(0)]);
    const fresh = JSON.parse(files.get(freshPath(0))!.content);
    expect(fresh.data.dailyData['2026-03-15'].flowLevel).toBe('medium');
    expect(await BackupService.getBackupSettings()).toMatchObject({
      lastBackupTime: now,
      lastConfirmedBackupTime: now,
    });

    // Same-day edit: newer file differs from the current database.
    const edited = { '2026-03-15': day('2026-03-15', { flowLevel: 'heavy' }) };
    mockedDataService.getAllDailyData.mockResolvedValue(edited);
    seedFile(backupPath(16), JSON.stringify(makeBackup({ '2026-03-15': day('2026-03-15') }), null, 2), now / 1000 + 10);
    const afterEdit = await BackupService.saveBackupToDestination();
    expect(afterEdit).toMatchObject({ status: 'saved', reused: false });
    expect(captureWrite().filename).toBe(freshName(1));
    expect(JSON.parse(captureWrite().content).data.dailyData['2026-03-15'].flowLevel).toBe('heavy');

    // Same-day delete to an empty journal: old non-empty file must not be sent.
    mockedDataService.getAllDailyData.mockResolvedValue({});
    const afterDelete = await BackupService.saveBackupToDestination();
    expect(afterDelete).toMatchObject({ status: 'saved', reused: false });
    expect(JSON.parse(captureWrite().content).data.dailyData).toEqual({});
    expect(JSON.parse(captureWrite().content).metadata.totalDays).toBe(0);
  });

  it('replaces a corrupt or malformed newest copy with a fresh one instead of sending it', async () => {
    mockedDataService.getAllDailyData.mockResolvedValue({ '2026-03-15': day('2026-03-15') });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const bad of [
      '{not json',
      JSON.stringify({ version: '1.0.0', timestamp: now, data: { dailyData: {} }, metadata: { totalDays: 0, dateRange: { start: null, end: null } } }),
      JSON.stringify({ ...makeBackup({ '2026-03-15': day('2026-03-15'), '2026-03-14': day('2026-03-14') }), metadata: { totalDays: 99, dateRange: { start: '2026-03-14', end: '2026-03-15' } } }),
    ]) {
      files.clear();
      seedFile(backupPath(14), bad);
      const result = await BackupService.saveBackupToDestination();
      expect(result).toMatchObject({ status: 'saved', reused: false });
      const written = JSON.parse(captureWrite().content);
      expect(written.data.dailyData['2026-03-15'].date).toBe('2026-03-15');
      expect(written.metadata.totalDays).toBe(1);
    }
    errorSpy.mockRestore();
  });

  it('refuses an old copy with unknown extra fields instead of forwarding them', async () => {
    const daily = { '2026-03-15': day('2026-03-15') };
    mockedDataService.getAllDailyData.mockResolvedValue(daily);
    const extra = makeBackup({ '2026-03-15': day('2026-03-15') }) as any;
    extra.deviceLabel = 'old phone';
    extra.data.dailyData['2026-03-15'].legacyExtra = 'stale value';
    seedFile(backupPath(14), JSON.stringify(extra, null, 2));

    const result = await BackupService.saveBackupToDestination();

    expect(result).toMatchObject({ status: 'saved', reused: false });
    const written = captureWrite().content;
    expect(written).not.toContain('old phone');
    expect(written).not.toContain('legacyExtra');
    expect(written).not.toContain('stale value');
  });

  it('matches the actual private opt-in and content, never sending stale private data', async () => {
    const daily = { '2026-03-15': day('2026-03-15') };
    const privateData = { '2026-03-15': privateDay('2026-03-15', 'note 1') };
    mockedDataService.getAllDailyData.mockResolvedValue(daily);
    mockedDataService.getIntimateData.mockResolvedValue(privateData);

    // Opt-in off: an old file containing private data must not be reused.
    mockedPrivateAccess.isBackupEnabled.mockResolvedValue(false);
    seedFile(backupPath(14), JSON.stringify(makeBackup(daily, privateData), null, 2));
    const optOut = await BackupService.saveBackupToDestination();
    expect(optOut).toMatchObject({ status: 'saved', reused: false });
    const optOutContent = JSON.parse(captureWrite().content);
    expect(optOutContent.data.intimateData).toBeUndefined();
    expect(optOutContent.metadata.includesPrivateData).toBeUndefined();
    expect(captureWrite().content).not.toContain('note 1');
    expect(mockedDataService.getIntimateData).not.toHaveBeenCalled();

    // Opt-in on: an old non-private file must not be reused.
    files.clear();
    mockedPrivateAccess.isBackupEnabled.mockResolvedValue(true);
    seedFile(backupPath(14), JSON.stringify(makeBackup(daily), null, 2), now / 1000 + 10);
    const optIn = await BackupService.saveBackupToDestination();
    expect(optIn).toMatchObject({ status: 'saved', reused: false });
    expect(JSON.parse(captureWrite().content).data.intimateData).toEqual(privateData);
    expect(mockedDataService.getIntimateData).toHaveBeenCalledWith({ strict: true });

    // Opt-in on with matching content reuses the newest private copy.
    files.clear();
    seedFile(backupPath(14), JSON.stringify(makeBackup(daily, privateData), null, 2));
    await BackupService.saveBackupSettings({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 5,
      lastBackupTime: null,
      lastConfirmedBackupTime: null,
    });
    const reused = await BackupService.saveBackupToDestination();
    expect(reused).toMatchObject({ status: 'saved', reused: true });
    expect(captureWrite().content).toContain('note 1');
    expect(files.size).toBe(1);
  });

  it('fails honestly on strict read or private-preference failures without writing or green success', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedDataService.getAllDailyData.mockRejectedValueOnce(new Error('database read failed'));
    const readFailure = await BackupService.saveBackupToDestination();
    expect(readFailure.status).toBe('error');
    expect(mockedWriteDestination).not.toHaveBeenCalled();
    expect(files.size).toBe(0);

    mockedDataService.getAllDailyData.mockResolvedValue({ '2026-03-15': day('2026-03-15') });
    mockedPrivateAccess.isBackupEnabled.mockRejectedValueOnce(new Error('storage failure'));
    const prefFailure = await BackupService.saveBackupToDestination();
    expect(prefFailure.status).toBe('error');
    expect(mockedWriteDestination).not.toHaveBeenCalled();
    expect(files.size).toBe(0);
    expect(mockedDataService.getAllDailyData).toHaveBeenCalledWith({ strict: true });
    errorSpy.mockRestore();
  });

  it('deletes no local copies when the destination write fails, then prunes only after a successful write', async () => {
    const oldConfirm = Date.parse('2026-03-01T09:00:00.000Z');
    mockedDataService.getAllDailyData.mockResolvedValue({ '2026-03-15': day('2026-03-15') });
    seedFile(backupPath(11), JSON.stringify(makeBackup({ '2026-03-11': day('2026-03-11') })));
    await BackupService.saveBackupSettings({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 1,
      lastBackupTime: oldTime,
      lastConfirmedBackupTime: oldConfirm,
    });
    mockedWriteDestination.mockRejectedValueOnce(new Error('permission denied'));
    const result = await BackupService.saveBackupToDestination();
    expect(result).toMatchObject({ status: 'error' });
    // Existing local copies are preserved and the fresh verified local copy remains;
    // retention pruning waits for a verified destination write.
    expect(files.has(backupPath(11))).toBe(true);
    expect(files.has(freshPath(0))).toBe(true);
    expect(files.size).toBe(2);
    expect(fs.deleteAsync).not.toHaveBeenCalled();
    // A fresh local copy moves only the internal local timestamp; the
    // confirmed folder-save timestamp stays unchanged so the export reminder
    // is not delayed by a failed destination attempt.
    expect(await BackupService.getBackupSettings()).toEqual({
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 1,
      lastBackupTime: now,
      lastConfirmedBackupTime: oldConfirm,
    });

    mockedDataService.getAllDailyData.mockResolvedValue({
      '2026-03-15': day('2026-03-15', { flowLevel: 'heavy' }),
    });
    const saved = await BackupService.saveBackupToDestination();
    expect(saved).toMatchObject({ status: 'saved', reused: false });
    expect(files.has(backupPath(11))).toBe(false);
    expect(files.has(freshPath(0))).toBe(false);
    expect(files.has(freshPath(1))).toBe(true);
    expect(files.size).toBe(1);
    expect((await BackupService.getBackupSettings()).lastConfirmedBackupTime).toBe(now);
  });

  it('reserializes the trusted current payload with the reused timestamp instead of forwarding raw candidate JSON', async () => {
    const daily = { '2026-03-15': day('2026-03-15') };
    mockedDataService.getAllDailyData.mockResolvedValue(daily);
    const expected = makeBackup(daily, undefined, oldTime);
    const rawDuplicate = `{ "metadata": ${JSON.stringify(expected.metadata)}, "data": ${JSON.stringify(expected.data)}, "version": "1.0.0", "timestamp": ${oldTime}, "timestamp": ${oldTime} }`;
    seedFile(backupPath(14), rawDuplicate);

    const reused = await BackupService.saveBackupToDestination();
    expect(reused).toMatchObject({ status: 'saved', reused: true, filename: backupName(14) });
    const reusedContent = captureWrite().content;
    expect(reusedContent).not.toBe(rawDuplicate);
    expect(reusedContent.match(/"version"/g)).toHaveLength(1);
    expect(reusedContent).toBe(JSON.stringify(expected, null, 2));

    files.clear();
    seedFile(
      backupPath(14),
      `{"__proto__":{"polluted":true},${JSON.stringify(expected).slice(1)}`
    );
    const protoResult = await BackupService.saveBackupToDestination();
    expect(protoResult).toMatchObject({ status: 'saved', reused: false });
    const protoContent = captureWrite().content;
    expect(protoContent).not.toContain('__proto__');
    expect(protoContent).not.toContain('polluted');
    expect(JSON.parse(protoContent).data.dailyData['2026-03-15'].date).toBe('2026-03-15');
  });

  it('bounds the local candidate by MAX_BACKUP_BYTES before reading and enforces real UTF-8 bytes', async () => {
    const daily = { '2026-03-15': day('2026-03-15') };
    mockedDataService.getAllDailyData.mockResolvedValue(daily);
    const candidate = JSON.stringify(makeBackup(daily), null, 2);
    seedFile(backupPath(14), candidate);
    const baseGetInfo = fs.getInfoAsync.getMockImplementation()!;
    fs.getInfoAsync.mockImplementation(async (uri: string) => {
      if (uri === backupPath(14)) {
        return {
          uri,
          exists: true,
          isDirectory: false,
          size: MAX_BACKUP_BYTES + 1,
          modificationTime: oldTime / 1000,
        };
      }
      return baseGetInfo(uri);
    });
    fs.readAsStringAsync.mockClear();
    const oversizedMeta = await BackupService.saveBackupToDestination();
    expect(oversizedMeta).toMatchObject({ status: 'saved', reused: false });
    expect(fs.readAsStringAsync).not.toHaveBeenCalledWith(backupPath(14));

    files.clear();
    const hugeUtf8 = `{"pad":"${'ö'.repeat(MAX_BACKUP_BYTES / 2)}"}`;
    files.set(backupPath(14), { content: hugeUtf8, modified: oldTime / 1000 });
    fs.getInfoAsync.mockImplementation(async (uri: string) => {
      if (uri === backupPath(14)) {
        // Lying small size must still be caught by the real byte count after reading.
        return {
          uri,
          exists: true,
          isDirectory: false,
          size: 10,
          modificationTime: oldTime / 1000,
        };
      }
      return baseGetInfo(uri);
    });
    const utf8Result = await BackupService.saveBackupToDestination();
    expect(utf8Result).toMatchObject({ status: 'saved', reused: false });
    expect(captureWrite().content).not.toContain('"pad"');
    expect(captureWrite().content.length).toBeLessThan(MAX_BACKUP_BYTES);
  });

  it('downloads a fresh current snapshot on web and never calls a native folder picker', async () => {
    Platform.OS = 'web';
    const confirmed = oldTime - 86400000;
    const stored = {
      autoBackupEnabled: true,
      autoBackupFrequency: 'weekly' as const,
      keepLocalBackups: 5,
      lastBackupTime: oldTime,
      lastConfirmedBackupTime: confirmed,
    };
    await BackupService.saveBackupSettings(stored);
    mockedDataService.getAllDailyData.mockResolvedValue({ '2026-03-15': day('2026-03-15') });
    const download = jest
      .spyOn(BackupService as any, 'downloadInBrowser')
      .mockImplementation(() => undefined);
    const result = await BackupService.saveBackupToDestination();
    expect(result).toMatchObject({ status: 'saved', destination: 'download', reused: false });
    expect(mockedPickDirectory).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
    const [filename, content] = download.mock.calls[0];
    expect(filename).toMatch(/^cycle_backup_.*\.json$/);
    expect(JSON.parse(content as string).data.dailyData['2026-03-15'].date).toBe('2026-03-15');
    // A browser download is only an attempt; it never creates a confirmed
    // backup timestamp or changes the in-app local stamp.
    expect(await BackupService.getBackupSettings()).toEqual(stored);
  });

  it('validates the payload and real UTF-8 size before a web download', async () => {
    Platform.OS = 'web';
    const download = jest
      .spyOn(BackupService as any, 'downloadInBrowser')
      .mockImplementation(() => undefined);
    mockedDataService.getAllDailyData.mockResolvedValueOnce({
      '2026-03-15': { date: '2026-03-15' } as any,
    });
    const invalid = await BackupService.saveBackupToDestination();
    expect(invalid.status).toBe('error');
    expect(download).not.toHaveBeenCalled();

    mockedDataService.getAllDailyData.mockResolvedValueOnce({
      '2026-03-15': day('2026-03-15', { flowLevel: 'ö'.repeat(MAX_BACKUP_BYTES / 2) }),
    });
    const oversized = await BackupService.saveBackupToDestination();
    expect(oversized.status).toBe('error');
    expect(download).not.toHaveBeenCalled();
  });

  it('does not trigger a web download on a strict read failure', async () => {
    Platform.OS = 'web';
    const conflict = jest.spyOn(Date, 'now').mockReturnValue(now);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedDataService.getAllDailyData.mockRejectedValueOnce(new Error('database read failed'));
    const download = jest
      .spyOn(BackupService as any, 'downloadInBrowser')
      .mockImplementation(() => undefined);
    const result = await BackupService.saveBackupToDestination();
    expect(result.status).toBe('error');
    expect(download).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    conflict.mockRestore();
  });
});

describe('BackupService.previewBackupImport', () => {
  const fileUri = 'file:///picked/cycle_backup.json';
  const storeFile = (content: string) => files.set(fileUri, { content, modified: now / 1000 });

  it('returns cancelled without reading or changing anything when the picker is dismissed', async () => {
    const readSpy = jest.spyOn(fs, 'readAsStringAsync');
    await expect(BackupService.previewBackupImport()).resolves.toEqual({ status: 'cancelled' });
    expect(readSpy).not.toHaveBeenCalled();
    expect(mockedDataService.replaceAllData).not.toHaveBeenCalled();
  });

  it('surfaces clean errors for picker failures, malformed JSON, invalid payloads and oversized files', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    getDocumentAsync.mockRejectedValueOnce(new Error('native path /private/file'));
    const picker = await BackupService.previewBackupImport();
    expect(picker).toEqual({ status: 'error', message: 'Could not open the file picker.' });
    expect(JSON.stringify(picker)).not.toContain('/private/file');

    storeFile('{oops');
    await expect(BackupService.previewBackupImport(fileUri)).resolves.toEqual({
      status: 'error',
      message: 'Choose a valid PrivateCycle backup file.',
    });

    storeFile(JSON.stringify({ version: '1.0.0' }));
    await expect(BackupService.previewBackupImport(fileUri)).resolves.toEqual({
      status: 'error',
      message: 'Choose a valid PrivateCycle backup file.',
    });

    const read = jest.spyOn(fs, 'readAsStringAsync');
    read.mockClear();
    fs.getInfoAsync.mockResolvedValueOnce({
      exists: true,
      isDirectory: false,
      uri: fileUri,
      size: MAX_BACKUP_BYTES + 1,
      modificationTime: now,
    });
    const oversized = await BackupService.previewBackupImport(fileUri);
    expect(oversized.status).toBe('error');
    expect(oversized.status === 'error' && oversized.message).toMatch(/too large/i);
    expect(read).not.toHaveBeenCalled();
    expect(mockedDataService.replaceAllData).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('reports the actual tracked days, timestamp and private-section presence without mutating', async () => {
    const backup = makeBackup({ '2026-03-15': day('2026-03-15'), '2026-03-14': day('2026-03-14') });
    backup.metadata.totalDays = 99; // metadata can lie; the preview must not.
    backup.timestamp = new Date(2026, 11, 12, 9, 30).getTime();
    storeFile(JSON.stringify(backup));

    const result = await BackupService.previewBackupImport(fileUri);

    expect(result).toEqual({
      status: 'ready',
      preview: {
        backupData: backup,
        trackedDays: 2,
        timestamp: backup.timestamp,
        hasPrivateSection: false,
        privateDays: 0,
      },
    });
    expect(mockedDataService.replaceAllData).not.toHaveBeenCalled();

    const withPrivate = makeBackup(
      { '2026-03-15': day('2026-03-15') },
      { '2026-03-15': privateDay('2026-03-15') }
    );
    withPrivate.metadata.privateDays = 77;
    storeFile(JSON.stringify(withPrivate));
    const privateResult = await BackupService.previewBackupImport(fileUri);
    expect(privateResult).toMatchObject({
      status: 'ready',
      preview: {
        trackedDays: 1,
        hasPrivateSection: true,
        privateDays: 1,
      },
    });

    const emptyPrivate = makeBackup({ '2026-03-15': day('2026-03-15') }, {});
    emptyPrivate.metadata.includesPrivateData = true;
    emptyPrivate.metadata.privateDays = 0;
    storeFile(JSON.stringify(emptyPrivate));
    const replacedWithEmpty = await BackupService.previewBackupImport(fileUri);
    expect(replacedWithEmpty).toMatchObject({
      status: 'ready',
      preview: { hasPrivateSection: true, privateDays: 0 },
    });
  });

  it('restores exactly the reviewed payload and preserves private data when absent', async () => {
    const backup = makeBackup({ '2026-03-15': day('2026-03-15') });
    storeFile(JSON.stringify(backup));
    const result = await BackupService.previewBackupImport(fileUri);
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') return;

    await BackupService.restoreFromBackup(result.preview.backupData);

    expect(mockedDataService.replaceAllData).toHaveBeenCalledTimes(1);
    expect(mockedDataService.replaceAllData).toHaveBeenCalledWith(backup.data.dailyData, undefined);
  });

  it('counts only contentful days for preview and direct import summaries, ignoring blank legacy rows and misleading metadata', async () => {
    const legacyEmptyDay: DailyData = {
      date: '2026-03-15',
      isPeriod: false,
      flowLevel: '',
      symptoms: [],
      mood: '',
      isOvulation: false,
    };
    const backup = makeBackup(
      { '2026-03-14': day('2026-03-14'), '2026-03-15': legacyEmptyDay },
      { '2026-03-14': privateDay('2026-03-14') }
    );
    backup.metadata.totalDays = 126;
    storeFile(JSON.stringify(backup));

    const preview = await BackupService.previewBackupImport(fileUri);
    expect(preview).toMatchObject({
      status: 'ready',
      preview: {
        trackedDays: 1,
        hasPrivateSection: true,
        privateDays: 1,
        backupData: backup,
      },
    });
    expect(mockedDataService.replaceAllData).not.toHaveBeenCalled();

    const imported = await BackupService.importBackup(fileUri);
    expect(imported.success).toBe(true);
    expect(imported.stats.totalDays).toBe(1);
    expect(imported.message).toBe('Successfully imported backup with 1 day of data');
    expect(imported.stats.includesPrivateData).toBe(true);
    expect(mockedDataService.replaceAllData).toHaveBeenCalledWith(
      backup.data.dailyData,
      backup.data.intimateData
    );
  });

  it('removes picker-created temp copies under cache/DocumentPicker after success and failure', async () => {
    const tempUri = 'file:///cache/DocumentPicker/cycle_backup_temp.json';
    const backup = makeBackup({ '2026-03-15': day('2026-03-15') });
    const pick = (uri: string, size?: number) =>
      getDocumentAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri, name: 'cycle_backup_temp.json', size }],
      });

    files.set(tempUri, { content: JSON.stringify(backup), modified: now / 1000 });
    pick(tempUri);
    await expect(BackupService.previewBackupImport()).resolves.toMatchObject({ status: 'ready' });
    expect(getDocumentAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'application/json', copyToCacheDirectory: true, base64: false })
    );
    expect(files.has(tempUri)).toBe(false);

    files.set(tempUri, { content: '{broken', modified: now / 1000 });
    pick(tempUri);
    await expect(BackupService.previewBackupImport()).resolves.toEqual({
      status: 'error',
      message: 'Choose a valid PrivateCycle backup file.',
    });
    expect(files.has(tempUri)).toBe(false);

    files.set(tempUri, { content: JSON.stringify(backup), modified: now / 1000 });
    pick(tempUri, MAX_BACKUP_BYTES + 1);
    const readSpy = jest.spyOn(fs, 'readAsStringAsync');
    readSpy.mockClear();
    await expect(BackupService.previewBackupImport()).resolves.toMatchObject({ status: 'error' });
    expect(readSpy).not.toHaveBeenCalledWith(tempUri);
    expect(files.has(tempUri)).toBe(false);

    files.set(tempUri, { content: JSON.stringify(backup), modified: now / 1000 });
    pick(tempUri);
    fs.readAsStringAsync.mockRejectedValueOnce(new Error('read failure'));
    await expect(BackupService.previewBackupImport()).resolves.toEqual({
      status: 'error',
      message: 'Could not read this backup file.',
    });
    expect(files.has(tempUri)).toBe(false);
  });

  it('does not mask a picker result or validation error when temp cleanup fails', async () => {
    const tempUri = 'file:///cache/DocumentPicker/cycle_backup_temp.json';
    const backup = makeBackup({ '2026-03-15': day('2026-03-15') });
    files.set(tempUri, { content: JSON.stringify(backup), modified: now / 1000 });
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: tempUri, name: 'cycle_backup_temp.json' }],
    });
    fs.deleteAsync.mockRejectedValueOnce(new Error('locked by scanner'));
    await expect(BackupService.previewBackupImport()).resolves.toMatchObject({ status: 'ready' });
    expect(files.has(tempUri)).toBe(true);

    files.set(tempUri, { content: '{broken', modified: now / 1000 });
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: tempUri, name: 'cycle_backup_temp.json' }],
    });
    fs.deleteAsync.mockRejectedValueOnce(new Error('locked by scanner'));
    await expect(BackupService.previewBackupImport()).resolves.toEqual({
      status: 'error',
      message: 'Choose a valid PrivateCycle backup file.',
    });
  });

  it('never deletes external files, directories, cache siblings or caller-supplied paths', async () => {
    const backup = makeBackup({ '2026-03-15': day('2026-03-15') });
    const content = JSON.stringify(backup);
    const guarded: Array<{ uri: string; isDirectory?: boolean }> = [
      { uri: 'file:///external/cycle_backup.json' },
      { uri: 'file:///cache/sibling.json' },
      { uri: 'file:///cache/DocumentPicker/subdir.json', isDirectory: true },
      { uri: 'file:///cache/DocumentPicker/../secret.json' },
      { uri: 'file:///cache/DocumentPicker/%2e%2e%2fsecret.json' },
    ];
    for (const entry of guarded) {
      files.clear();
      files.set(entry.uri, {
        content,
        modified: now / 1000,
        directory: entry.isDirectory,
      });
      if (entry.isDirectory) {
        // A directory URI should not be read or deleted even if it has bytes-like metadata.
        getDocumentAsync.mockResolvedValueOnce({
          canceled: false,
          assets: [{ uri: entry.uri, name: 'subdir.json' }],
        });
        await BackupService.previewBackupImport();
      } else {
        getDocumentAsync.mockResolvedValueOnce({
          canceled: false,
          assets: [{ uri: entry.uri, name: 'cycle_backup.json' }],
        });
        await expect(BackupService.previewBackupImport()).resolves.toMatchObject({ status: 'ready' });
      }
      expect(files.has(entry.uri)).toBe(true);
    }

    const callerUri = 'file:///cache/DocumentPicker/caller_supplied.json';
    files.clear();
    files.set(callerUri, { content, modified: now / 1000 });
    await expect(BackupService.previewBackupImport(callerUri)).resolves.toMatchObject({
      status: 'ready',
    });
    expect(files.has(callerUri)).toBe(true);
    expect(getDocumentAsync).toHaveBeenCalled();
  });

  it('revokes picker-created blob URLs on web for success/error but not caller-supplied blob paths', async () => {
    Platform.OS = 'web';
    const revoke = jest.fn();
    const hadRevoke = typeof URL.revokeObjectURL === 'function';
    const originalRevoke = URL.revokeObjectURL;
    (URL as any).revokeObjectURL = revoke;
    const good = JSON.stringify(makeBackup({ '2026-03-15': day('2026-03-15') }));
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input: any) => ({
      headers: { get: () => null },
      text: async () => (String(input).includes('bad') ? '{broken' : good),
    }) as any);
    getDocumentAsync.mockClear();
    try {
      getDocumentAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'blob:http://localhost/good-temp', name: 'good.json' }],
      });
      await expect(BackupService.previewBackupImport()).resolves.toMatchObject({ status: 'ready' });
      expect(revoke).toHaveBeenCalledWith('blob:http://localhost/good-temp');

      getDocumentAsync.mockResolvedValueOnce({
        canceled: false,
        assets: [{ uri: 'blob:http://localhost/bad-temp', name: 'bad.json' }],
      });
      await expect(BackupService.previewBackupImport()).resolves.toEqual({
        status: 'error',
        message: 'Choose a valid PrivateCycle backup file.',
      });
      expect(revoke).toHaveBeenCalledWith('blob:http://localhost/bad-temp');

      await expect(
        BackupService.previewBackupImport('blob:http://localhost/caller-supplied')
      ).resolves.toMatchObject({ status: 'ready' });
      expect(revoke).not.toHaveBeenCalledWith('blob:http://localhost/caller-supplied');
    } finally {
      fetchSpy.mockRestore();
      if (hadRevoke) (URL as any).revokeObjectURL = originalRevoke;
      else delete (URL as any).revokeObjectURL;
    }
  });
});
