import {
  summarizePeriodDays,
  toPeriodRunContext,
} from './BleedingModel';
import { buildCycleModel, CyclePhase } from './CycleModel';
import {
  addDaysToDateKey,
  dateKeyAtTimeInTimeZone,
  formatDateKey,
  getDateKeyInTimeZone,
  parseDateKey,
} from './dateKey';
import {
  backupReminderCopy,
  fertileWindowCopy,
  lateCheckInCopy,
  loggingReminderCopy,
  periodReminderCopy,
  phaseTipCopy,
  weeklySummaryCopy,
} from './NotificationCopy';
import type { NotificationSettings } from './NotificationSettings';

/**
 * Pure reminder planner: turns cycle history + notification preferences into
 * the concrete notifications to schedule. It has no Expo/notification imports
 * so the dates and copy can be unit-tested on any platform.
 *
 * The service schedules a rolling horizon and re-runs on app foreground and
 * after cycle data changes. Cycle reminders cover the next three predicted
 * cycles; daily logging reminders cover two weeks. That keeps the pending
 * count comfortably below iOS's 64-notification limit.
 */

export type PlannedNotificationKind =
  | 'period'
  | 'latePeriod'
  | 'fertile'
  | 'phase'
  | 'logging'
  | 'backup'
  | 'weeklySummary';

export interface PlannedNotification {
  /** Stable id, prefixed so the service can cancel only its own notifications. */
  id: string;
  kind: PlannedNotificationKind;
  date: Date;
  dateKey: string;
  title: string;
  body: string;
  channelId: string;
  data: { url: string };
}

export interface NotificationPlanInput {
  settings: NotificationSettings;
  /** Reference "now" (absolute instant; local getters may be stale). */
  now: Date;
  /**
   * Live device timezone from `Intl` (not Hermes's cached default). When set,
   * "today" and every trigger timestamp are computed in this zone.
   */
  timeZone?: string;
  /** Recorded period start day keys, ascending. */
  periodStarts: string[];
  /** Recorded ovulation day keys, ascending. */
  ovulationDays: string[];
  /** Recorded period day keys, ascending; used for the learned span. */
  periodDays?: string[];
  /** Whether today already has a saved entry (suppresses today's log nudge). */
  todayHasData: boolean;
  /**
   * `BackupService` lastConfirmedBackupTime: a verified backup file saved to a
   * user-picked folder, or null when none was ever confirmed. Local in-app
   * copies and legacy timestamps are deliberately not accepted here.
   */
  lastConfirmedBackupAt: number | null;
  /** Number of days with a saved entry. */
  trackedDays: number;
  /** Earliest tracked day key, used to anchor the no-confirmation reminder. */
  firstTrackedDay?: string | null;
}

export const NOTIFICATION_ID_PREFIX = 'pc-';

export const NOTIFICATION_CHANNELS = {
  cycle: 'cycle',
  logging: 'logging',
  backup: 'backup',
  insights: 'insights',
} as const;

export const CYCLE_URL = '/(tabs)';
export const INSIGHTS_URL = '/(tabs)/insights';
export const SETTINGS_URL = '/(tabs)/settings';

const PERIOD_TIME = '09:00';
const PHASE_TIME = '08:00';
const BACKUP_TIME = '10:00';
const WEEKLY_SUMMARY_TIME = '18:00';
const LATE_CHECK_IN_DAYS = 2;
const PREDICTED_CYCLES_TO_SCHEDULE = 3;
const LOGGING_DAYS = 14;
const LOGGING_WEEKS = 8;
const WEEKLY_SUMMARY_WEEKS = 8;
const BACKUP_INTERVAL_DAYS = 30;
const BACKUP_GRACE_DAYS = 7;
const HORIZON_DAYS = 90;
const MAX_NOTIFICATIONS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_LEAD_MS = 60 * 1000;

const addDaysKey = (dateKey: string, days: number): string =>
  addDaysToDateKey(dateKey, days);

const atLocalTime = (dateKey: string, time: string, timeZone?: string): Date => {
  const [hour, minute] = time.split(':').map(Number);

  if (timeZone) {
    return dateKeyAtTimeInTimeZone(dateKey, hour, minute, timeZone);
  }

  const date = parseDateKey(dateKey);
  date.setHours(hour, minute, 0, 0);
  return date;
};

/** Days until the next Sunday, 0 when today is Sunday. */
const daysUntilSunday = (todayKey: string): number => {
  const [year, month, day] = todayKey.split('-').map(Number);
  return (7 - new Date(Date.UTC(year, month - 1, day)).getUTCDay()) % 7;
};

const isFuture = (date: Date, now: Date): boolean =>
  date.getTime() > now.getTime() + MIN_LEAD_MS;

const isWithinHorizon = (date: Date, now: Date): boolean =>
  date.getTime() <= now.getTime() + HORIZON_DAYS * DAY_MS;

const validDayKey = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? value
    : null;
};

export function buildNotificationPlan(input: NotificationPlanInput): PlannedNotification[] {
  const {
    settings,
    now,
    periodStarts,
    ovulationDays,
    periodDays = [],
    todayHasData,
    timeZone,
  } = input;
  // "Today" must come from the live Intl zone, not Hermes's cached Date zone.
  const todayKey = timeZone ? getDateKeyInTimeZone(now, timeZone) : formatDateKey(now);
  const periodLength = summarizePeriodDays(periodDays, todayKey);
  const items: PlannedNotification[] = [];
  const seen = new Set<string>();

  const add = (item: PlannedNotification): void => {
    if (seen.has(item.id) || !isFuture(item.date, now) || !isWithinHorizon(item.date, now)) {
      return;
    }
    seen.add(item.id);
    items.push(item);
  };

  const model = buildCycleModel({
    periodStarts,
    ovulationDays,
    today: parseDateKey(todayKey),
    ...toPeriodRunContext(periodLength),
  });
  const futureStarts = model.futurePeriodStarts.slice(0, PREDICTED_CYCLES_TO_SCHEDULE);
  const windowByEnd = new Map(model.windows.map((window) => [window.end, window]));

  for (const start of futureStarts) {
    if (settings.periodReminder) {
      const dateKey = addDaysKey(start, -settings.periodLeadDays);
      const copy = periodReminderCopy(settings, settings.periodLeadDays);
      add({
        id: `${NOTIFICATION_ID_PREFIX}period-${start}`,
        kind: 'period',
        date: atLocalTime(dateKey, PERIOD_TIME, timeZone),
        dateKey,
        title: copy.title,
        body: copy.body,
        channelId: NOTIFICATION_CHANNELS.cycle,
        data: { url: CYCLE_URL },
      });
    }

    if (settings.lateCheckIn && start === model.currentCycle?.expectedPeriodStart) {
      const dateKey = addDaysKey(start, LATE_CHECK_IN_DAYS);
      const copy = lateCheckInCopy(settings);
      add({
        id: `${NOTIFICATION_ID_PREFIX}late-${start}`,
        kind: 'latePeriod',
        date: atLocalTime(dateKey, PERIOD_TIME, timeZone),
        dateKey,
        title: copy.title,
        body: copy.body,
        channelId: NOTIFICATION_CHANNELS.cycle,
        data: { url: CYCLE_URL },
      });
    }

    const window = windowByEnd.get(start);
    if (!window) continue;

    if (settings.fertileWindow) {
      const dateKey = addDaysKey(window.fertileWindowStart, -1);
      const copy = fertileWindowCopy(settings);
      add({
        id: `${NOTIFICATION_ID_PREFIX}fertile-${window.fertileWindowStart}`,
        kind: 'fertile',
        date: atLocalTime(dateKey, PERIOD_TIME, timeZone),
        dateKey,
        title: copy.title,
        body: copy.body,
        channelId: NOTIFICATION_CHANNELS.cycle,
        data: { url: CYCLE_URL },
      });
    }

    if (settings.phaseTips && !window.predictedStart) {
      const phaseDates: { phase: CyclePhase; dateKey: string }[] = [
        { phase: 'menstrual', dateKey: window.start },
        {
          phase: 'follicular',
          dateKey: addDaysKey(window.start, window.menstrualPhaseDays),
        },
        { phase: 'ovulation', dateKey: window.ovulationPhaseStart },
        { phase: 'luteal', dateKey: addDaysKey(window.ovulationPhaseEnd, 1) },
      ];

      for (const entry of phaseDates) {
        // A very short cycle can clamp the ovulation/luteal bound onto the
        // next period start; do not label that day with the previous phase.
        if (entry.dateKey >= window.end) continue;
        const copy = phaseTipCopy(settings, entry.phase);
        add({
          id: `${NOTIFICATION_ID_PREFIX}phase-${entry.phase}-${entry.dateKey}`,
          kind: 'phase',
          date: atLocalTime(entry.dateKey, PHASE_TIME, timeZone),
          dateKey: entry.dateKey,
          title: copy.title,
          body: copy.body,
          channelId: NOTIFICATION_CHANNELS.cycle,
          data: { url: INSIGHTS_URL },
        });
      }
    }
  }

  if (settings.loggingReminder) {
    const copy = loggingReminderCopy(settings, settings.loggingCadence);

    if (settings.loggingCadence === 'daily') {
      for (let offset = 0; offset < LOGGING_DAYS; offset++) {
        if (offset === 0 && todayHasData) continue;
        const dateKey = addDaysKey(todayKey, offset);
        add({
          id: `${NOTIFICATION_ID_PREFIX}log-${dateKey}`,
          kind: 'logging',
          date: atLocalTime(dateKey, settings.loggingTime, timeZone),
          dateKey,
          title: copy.title,
          body: copy.body,
          channelId: NOTIFICATION_CHANNELS.logging,
          data: { url: CYCLE_URL },
        });
      }
    } else {
      const sundayOffset = daysUntilSunday(todayKey);
      for (let index = 0; index < LOGGING_WEEKS; index++) {
        if (index === 0 && todayHasData) continue;
        const dateKey = addDaysKey(todayKey, sundayOffset + index * 7);
        add({
          id: `${NOTIFICATION_ID_PREFIX}log-${dateKey}`,
          kind: 'logging',
          date: atLocalTime(dateKey, settings.loggingTime, timeZone),
          dateKey,
          title: copy.title,
          body: copy.body,
          channelId: NOTIFICATION_CHANNELS.logging,
          data: { url: CYCLE_URL },
        });
      }
    }
  }

  if (settings.weeklySummary && input.trackedDays > 0) {
    const copy = weeklySummaryCopy(settings);
    const sundayOffset = daysUntilSunday(todayKey);
    for (let index = 0; index < WEEKLY_SUMMARY_WEEKS; index++) {
      const dateKey = addDaysKey(todayKey, sundayOffset + index * 7);
      add({
        id: `${NOTIFICATION_ID_PREFIX}weekly-${dateKey}`,
        kind: 'weeklySummary',
        date: atLocalTime(dateKey, WEEKLY_SUMMARY_TIME, timeZone),
        dateKey,
        title: copy.title,
        body: copy.body,
        channelId: NOTIFICATION_CHANNELS.insights,
        data: { url: INSIGHTS_URL },
      });
    }
  }

  if (settings.backupReminder && input.trackedDays > 0) {
    const intervalMs = BACKUP_INTERVAL_DAYS * DAY_MS;
    const confirmedAt =
      typeof input.lastConfirmedBackupAt === 'number' &&
      Number.isFinite(input.lastConfirmedBackupAt) &&
      input.lastConfirmedBackupAt > 0
        ? input.lastConfirmedBackupAt
        : null;
    let due: { dateKey: string; date: Date } | null = null;

    const futureOccurrence = (
      dateKeyAt: (step: number) => string,
      maxSteps = 2400
    ): { dateKey: string; date: Date } | null => {
      for (let step = 0; step < maxSteps; step++) {
        const dateKey = dateKeyAt(step);
        const date = atLocalTime(dateKey, BACKUP_TIME, timeZone);
        if (isFuture(date, now)) return { dateKey, date };
      }
      return null;
    };

    if (confirmedAt !== null) {
      // Every 30 days after a confirmed file save. Advance by whole 30-day
      // intervals when a slot was missed instead of rolling it to tomorrow on
      // each foreground.
      const confirmedMs = confirmedAt;
      due = futureOccurrence((step) => {
        const dueMs = confirmedMs + intervalMs * (step + 1);
        return timeZone
          ? getDateKeyInTimeZone(new Date(dueMs), timeZone)
          : formatDateKey(new Date(dueMs));
      });
    } else if (input.trackedDays >= BACKUP_GRACE_DAYS) {
      const firstTracked = validDayKey(input.firstTrackedDay);
      if (firstTracked) {
        // Anchor the first reminder to the data instead of "tomorrow": the
        // same plan is produced on every foreground until the date arrives,
        // then the next 30-day slot takes over while no file is confirmed.
        due = futureOccurrence((step) =>
          addDaysKey(firstTracked, BACKUP_GRACE_DAYS + step * BACKUP_INTERVAL_DAYS)
        );
      } else {
        // Stable calendar fallback when a caller cannot supply an earliest
        // tracked day: the first of next month at 10:00.
        const [year, month] = todayKey.split('-').map(Number);
        due = futureOccurrence((step) => {
          const monthIndex = month - 1 + 1 + step;
          const date = new Date(Date.UTC(year, monthIndex, 1));
          return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
            date.getUTCDate()
          ).padStart(2, '0')}`;
        }, 1200);
      }
    }

    if (due) {
      const copy = backupReminderCopy(settings);
      add({
        id: `${NOTIFICATION_ID_PREFIX}backup-${due.dateKey}`,
        kind: 'backup',
        date: due.date,
        dateKey: due.dateKey,
        title: copy.title,
        body: copy.body,
        channelId: NOTIFICATION_CHANNELS.backup,
        data: { url: SETTINGS_URL },
      });
    }
  }

  items.sort((left, right) => left.date.getTime() - right.date.getTime());
  return items.slice(0, MAX_NOTIFICATIONS);
}
