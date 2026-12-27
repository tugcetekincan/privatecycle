import {
  AUTOMATIC_BACKUP_SUBTITLE,
  backupCopyStatus,
  backupCopySubtitle,
  backupFrequencyLabel,
  formatBackupCopyTime,
  formatBackupFileDate,
  formatTrackedDays,
} from '@/services/BackupPresentation';
import { backupMatchesCurrentData, stableStringify } from '@/services/BackupFreshness';
import type { BackupData } from '@/services/BackupService';

const base = (): BackupData => ({
  version: '1.0.0',
  timestamp: 1000,
  data: {
    dailyData: {
      '2026-01-02': {
        date: '2026-01-02',
        isPeriod: false,
        flowLevel: '',
        symptoms: [],
        mood: 'calm',
        isOvulation: false,
      },
      '2026-01-01': {
        date: '2026-01-01',
        isPeriod: true,
        flowLevel: 'medium',
        symptoms: ['cramps'],
        mood: '',
        isOvulation: false,
      },
    },
  },
  metadata: {
    totalDays: 2,
    dateRange: { start: '2026-01-01', end: '2026-01-02' },
  },
});

describe('BackupPresentation', () => {
  const now = new Date(2026, 11, 20, 14, 0);

  it('labels an actual copy truthfully as today, yesterday or an older date', () => {
    expect(formatBackupCopyTime(new Date(2026, 11, 20, 9, 30), now)).toBe('Today at 9:30 AM');
    expect(formatBackupCopyTime(new Date(2026, 11, 19, 9, 30), now)).toBe('Yesterday at 9:30 AM');
    expect(formatBackupCopyTime(new Date(2026, 10, 12, 9, 30), now)).toBe('Nov 12 at 9:30 AM');
    expect(formatBackupCopyTime(new Date(2025, 10, 12, 9, 30), now)).toBe(
      'Nov 12, 2025 at 9:30 AM'
    );
    expect(formatBackupCopyTime(new Date(Number.NaN), now)).toBe('Unknown date');
  });

  it('never invents a last copy when none exists', () => {
    expect(backupCopySubtitle(false, null, now)).toBe('Keep a copy inside PrivateCycle.');
    expect(backupCopySubtitle(true, null, now)).toBe('No copy in this app yet');
    expect(backupCopySubtitle(false, new Date(2026, 11, 20, 9, 30), now)).toBe(
      'Last copy in this app: Today at 9:30 AM'
    );
    expect(backupCopySubtitle(true, new Date(2026, 11, 12, 9, 30), now)).toBe(
      'Last copy in this app: Dec 12 at 9:30 AM'
    );
    expect(AUTOMATIC_BACKUP_SUBTITLE).toBe('Keep a copy inside PrivateCycle.');
    expect(backupCopyStatus(null, now)).toBe('No copy in this app yet');
    expect(backupCopyStatus(new Date(2026, 11, 20, 9, 30), now)).toBe(
      'Last copy in this app: Today at 9:30 AM'
    );
  });

  it('labels frequency and preview dates/counts', () => {
    expect(backupFrequencyLabel(false, 'weekly')).toBe('Off');
    expect(backupFrequencyLabel(true, 'daily')).toBe('Daily');
    expect(backupFrequencyLabel(true, 'weekly')).toBe('Weekly');
    expect(backupFrequencyLabel(true, 'monthly')).toBe('Monthly');
    expect(formatBackupFileDate(new Date(2026, 11, 12, 9, 30).getTime())).toBe('Dec 12, 2026');
    expect(formatTrackedDays(0)).toBe('0 tracked days');
    expect(formatTrackedDays(1)).toBe('1 tracked day');
    expect(formatTrackedDays(126)).toBe('126 tracked days');
  });
});

describe('backupMatchesCurrentData', () => {
  it('ignores object key order and the backup timestamp only', () => {
    const current = base();
    const candidate = {
      metadata: { dateRange: { end: '2026-01-02', start: '2026-01-01' }, totalDays: 2 },
      data: {
        dailyData: {
          '2026-01-01': { ...current.data.dailyData['2026-01-01'] },
          '2026-01-02': { ...current.data.dailyData['2026-01-02'] },
        },
      },
      version: '1.0.0',
      timestamp: current.timestamp + 999999,
    };
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(backupMatchesCurrentData(candidate, current)).toBe(true);
  });

  it('rejects stale data, metadata mismatches and unknown extra fields', () => {
    const current = base();
    const changedDay = base();
    changedDay.data.dailyData['2026-01-02'].mood = 'tired';
    expect(backupMatchesCurrentData(changedDay, current)).toBe(false);

    const wrongCount = base();
    wrongCount.metadata.totalDays = 3;
    expect(backupMatchesCurrentData(wrongCount, current)).toBe(false);

    const extraDayField = base();
    (extraDayField.data.dailyData['2026-01-02'] as any).legacyExtra = 'stale';
    expect(backupMatchesCurrentData(extraDayField, current)).toBe(false);

    const extraTopLevel = { ...base(), deviceName: 'old phone' } as any;
    expect(backupMatchesCurrentData(extraTopLevel, current)).toBe(false);

    const extraMetadata = base();
    (extraMetadata.metadata as any).exportedBy = 'old';
    expect(backupMatchesCurrentData(extraMetadata, current)).toBe(false);
  });

  it('detects private section and opt-in content differences', () => {
    const withoutPrivate = base();
    const withPrivate = base();
    withPrivate.data.intimateData = {
      '2026-01-01': { date: '2026-01-01', protection: 'protected', note: 'note' },
    };
    withPrivate.metadata.includesPrivateData = true;
    withPrivate.metadata.privateDays = 1;

    expect(backupMatchesCurrentData(withPrivate, withoutPrivate)).toBe(false);
    expect(backupMatchesCurrentData(withoutPrivate, withPrivate)).toBe(false);
    expect(backupMatchesCurrentData(withPrivate, withPrivate)).toBe(true);

    const changedPrivate = JSON.parse(JSON.stringify(withPrivate));
    changedPrivate.data.intimateData['2026-01-01'].note = 'changed';
    expect(backupMatchesCurrentData(withPrivate, changedPrivate)).toBe(false);
    expect(backupMatchesCurrentData(changedPrivate, changedPrivate)).toBe(true);
  });
});
