export type BackupFrequency = 'daily' | 'weekly' | 'monthly';

const FREQUENCY_LABELS: Record<BackupFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

export function backupFrequencyLabel(enabled: boolean, frequency: BackupFrequency): string {
  return enabled ? FREQUENCY_LABELS[frequency] ?? 'Weekly' : 'Off';
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatTime(date: Date): string {
  try {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatMonthDay(date: Date): string {
  try {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function formatMonthDayYear(date: Date): string {
  try {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

/** Truthful relative label for an actual in-app copy's file date. */
export function formatBackupCopyTime(copyDate: Date, now: Date = new Date()): string {
  if (!Number.isFinite(copyDate.getTime())) return 'Unknown date';
  const time = formatTime(copyDate);
  if (isSameLocalDay(copyDate, now)) return `Today at ${time}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameLocalDay(copyDate, yesterday)) return `Yesterday at ${time}`;
  if (copyDate.getFullYear() === now.getFullYear()) {
    return `${formatMonthDay(copyDate)} at ${time}`;
  }
  return `${formatMonthDayYear(copyDate)} at ${time}`;
}

export const AUTOMATIC_BACKUP_SUBTITLE = 'Keep a copy inside PrivateCycle.';

/** Truthful status for the automatic backups sheet. */
export function backupCopyStatus(
  latestCopyDate: Date | null,
  now: Date = new Date()
): string {
  if (latestCopyDate) {
    return `Last copy in this app: ${formatBackupCopyTime(latestCopyDate, now)}`;
  }
  return 'No copy in this app yet';
}

/** Neutral row subtitle is constant; the copy date lives in the sheet. */
export function backupCopySubtitle(
  enabled: boolean,
  latestCopyDate: Date | null,
  now: Date = new Date()
): string {
  if (latestCopyDate) return backupCopyStatus(latestCopyDate, now);
  return enabled ? 'No copy in this app yet' : AUTOMATIC_BACKUP_SUBTITLE;
}

export function formatBackupFileDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return 'Unknown date';
  return formatMonthDayYear(date);
}

export function formatTrackedDays(count: number): string {
  return `${count} tracked ${count === 1 ? 'day' : 'days'}`;
}
