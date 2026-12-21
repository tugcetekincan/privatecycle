import { Directory } from 'expo-file-system';
import {
  isDirectoryPickerCancelled,
  pickBackupDirectory,
  writeBackupFileToDirectory,
} from '@/services/BackupDestination';

const pickDirectoryAsync = (Directory as unknown as { pickDirectoryAsync: jest.Mock })
  .pickDirectoryAsync;

type FakeEntry = { name: string; uri?: string; isDirectory?: boolean };

function fakeDirectory(
  entries: FakeEntry[],
  options: { failList?: boolean; failCreate?: boolean } = {}
) {
  const created: FakeEntry[] = [];
  let stored = '';
  const file = {
    write: jest.fn(async (content: string) => {
      stored = content;
    }),
    text: jest.fn(async () => stored),
    delete: jest.fn(() => undefined),
  };
  const directory = {
    list: jest.fn(() => {
      if (options.failList) throw new Error('permission denied');
      return [...entries, ...created];
    }),
    createFile: jest.fn((name: string) => {
      if (options.failCreate) throw new Error('denied');
      // Refuse to silently reuse an existing name, like a real SAF/Java file.
      if ([...entries, ...created].some((entry) => entry.name === name)) {
        throw new Error('file already exists');
      }
      created.push({ name, uri: 'content://picked/' + name });
      return file;
    }),
  };
  return { directory: directory as unknown as Directory, raw: directory, file, created, getStored: () => stored };
}

describe('BackupDestination', () => {
  beforeEach(() => {
    pickDirectoryAsync.mockReset();
  });

  it.each(['ERR_PICKER_CANCELLED', 'ERR_FILE_PICKING_CANCELLED'])(
    'recognises picker cancellation code %s',
    async (code) => {
      pickDirectoryAsync.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code }));
      expect(isDirectoryPickerCancelled({ code })).toBe(true);
      await expect(pickBackupDirectory()).resolves.toEqual({ status: 'cancelled' });
    }
  );

  it('does not treat other picker failures as cancellation', async () => {
    pickDirectoryAsync.mockRejectedValueOnce(
      Object.assign(new Error('picker missing'), { code: 'ERR_UNAVAILABLE' })
    );
    expect(isDirectoryPickerCancelled({ code: 'ERR_UNAVAILABLE' })).toBe(false);
    await expect(pickBackupDirectory()).resolves.toEqual({ status: 'error' });
  });

  it('returns the picked directory', async () => {
    const fake = fakeDirectory([]);
    pickDirectoryAsync.mockResolvedValueOnce(fake.directory);
    await expect(pickBackupDirectory()).resolves.toEqual({
      status: 'picked',
      directory: fake.directory,
    });
  });

  it('writes a new file and verifies it by reading it back', async () => {
    const fake = fakeDirectory([]);
    const content = '{"version":"1.0.0"}';
    await expect(
      writeBackupFileToDirectory(fake.directory, 'cycle_backup_2026-01-01T10-30-00-000Z.json', content)
    ).resolves.toBe('cycle_backup_2026-01-01T10-30-00-000Z.json');
    expect(fake.raw.createFile).toHaveBeenCalledWith(
      'cycle_backup_2026-01-01T10-30-00-000Z.json',
      'application/json'
    );
    expect(fake.file.write).toHaveBeenCalledWith(content);
    expect(fake.file.text).toHaveBeenCalledTimes(1);
    expect(fake.file.delete).not.toHaveBeenCalled();
  });

  it('never overwrites an existing file, including case-insensitive names', async () => {
    const fake = fakeDirectory([
      { name: 'cycle_backup_2026-01-01T10-30-00-000Z.json' },
      { name: 'CYCLE_BACKUP_2026-01-01T10-30-00-000Z-2.JSON' },
    ]);
    const content = '{"version":"1.0.0"}';
    await expect(
      writeBackupFileToDirectory(fake.directory, 'cycle_backup_2026-01-01T10-30-00-000Z.json', content)
    ).resolves.toBe('cycle_backup_2026-01-01T10-30-00-000Z-3.json');
    expect(fake.raw.createFile).toHaveBeenCalledTimes(1);
    expect(fake.raw.createFile).toHaveBeenCalledWith(
      'cycle_backup_2026-01-01T10-30-00-000Z-3.json',
      'application/json'
    );
  });

  it('sanitises path-like names so a destination stays inside the picked folder', async () => {
    const fake = fakeDirectory([]);
    await expect(
      writeBackupFileToDirectory(fake.directory, '../secret/backup.json', '{}')
    ).resolves.toBe('backup.json');
  });

  it('rejects without creating when the directory cannot be listed', async () => {
    const fake = fakeDirectory([], { failList: true });
    await expect(
      writeBackupFileToDirectory(fake.directory, 'cycle_backup.json', '{}')
    ).rejects.toThrow();
    expect(fake.raw.createFile).not.toHaveBeenCalled();
  });

  it('cleans up a newly created partial file when writing or verification fails', async () => {
    const writeFail = fakeDirectory([]);
    writeFail.file.write.mockRejectedValueOnce(new Error('disk full'));
    await expect(
      writeBackupFileToDirectory(writeFail.directory, 'cycle_backup.json', '{}')
    ).rejects.toThrow();
    expect(writeFail.file.delete).toHaveBeenCalledTimes(1);

    const verifyFail = fakeDirectory([]);
    verifyFail.file.write.mockImplementationOnce(async () => undefined);
    verifyFail.file.text.mockResolvedValueOnce('different');
    await expect(
      writeBackupFileToDirectory(verifyFail.directory, 'cycle_backup.json', '{}')
    ).rejects.toThrow();
    expect(verifyFail.file.delete).toHaveBeenCalledTimes(1);
  });

  it('cleans up only the new candidate on failure and leaves existing destination files alone', async () => {
    const fake = fakeDirectory([
      { name: 'cycle_backup_2026-01-01T10-30-00-000Z.json' },
    ]);
    fake.file.write.mockRejectedValueOnce(new Error('disk full'));
    await expect(
      writeBackupFileToDirectory(
        fake.directory,
        'cycle_backup_2026-01-01T10-30-00-000Z.json',
        '{}'
      )
    ).rejects.toThrow();
    expect(fake.created.map((entry) => entry.name)).toEqual([
      'cycle_backup_2026-01-01T10-30-00-000Z-2.json',
    ]);
    expect(fake.file.delete).toHaveBeenCalledTimes(1);
  });

  it('does not try to delete anything when creation itself fails', async () => {
    const fake = fakeDirectory([], { failCreate: true });
    await expect(
      writeBackupFileToDirectory(fake.directory, 'cycle_backup.json', '{}')
    ).rejects.toThrow();
    expect(fake.file.delete).not.toHaveBeenCalled();
  });
});
