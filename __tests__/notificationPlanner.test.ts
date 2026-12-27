import {
  buildNotificationPlan,
  NOTIFICATION_CHANNELS,
} from '@/services/NotificationPlanner';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NotificationSettings,
} from '@/services/NotificationSettings';
import {
  addDaysToDateKey,
  dateKeyAtTimeInTimeZone,
  getDateKeyInTimeZone,
  getDateTimeInTimeZone,
} from '@/services/dateKey';

const baseSettings = (overrides: Partial<NotificationSettings> = {}): NotificationSettings => ({
  ...DEFAULT_NOTIFICATION_SETTINGS,
  configured: true,
  enabled: true,
  privacy: 'detailed',
  tone: 'friendly',
  periodReminder: false,
  lateCheckIn: false,
  fertileWindow: false,
  phaseTips: false,
  loggingReminder: false,
  backupReminder: false,
  weeklySummary: false,
  ...overrides,
});

const periodStarts = ['2026-09-01', '2026-09-29'];
const today = new Date(2026, 9, 20, 12, 0, 0); // Tue Oct 20 2026, local noon

const planFor = (settings: NotificationSettings, extra: Partial<Parameters<typeof buildNotificationPlan>[0]> = {}) =>
  buildNotificationPlan({
    settings,
    now: today,
    periodStarts,
    ovulationDays: [],
    todayHasData: false,
    lastConfirmedBackupAt: null,
    trackedDays: 0,
    firstTrackedDay: null,
    ...extra,
  });

describe('buildNotificationPlan', () => {
  it('returns no cycle reminders without period history', () => {
    const plan = planFor(
      baseSettings({
        periodReminder: true,
        lateCheckIn: true,
        fertileWindow: true,
        phaseTips: true,
      }),
      { periodStarts: [] }
    );

    expect(plan).toEqual([]);
  });

  it('schedules the period reminder at 09:00 with the configured lead time', () => {
    const plan = planFor(baseSettings({ periodReminder: true, periodLeadDays: 2 }));
    const reminder = plan.find((item) => item.kind === 'period');

    expect(reminder).toBeDefined();
    expect(reminder?.dateKey).toBe('2026-10-25');
    expect(reminder?.date.getHours()).toBe(9);
    expect(reminder?.date.getMinutes()).toBe(0);
    expect(reminder?.body).toBe(
      "Your period is predicted in 2 days. Open PrivateCycle when you're ready."
    );
    expect(reminder?.channelId).toBe(NOTIFICATION_CHANNELS.cycle);
  });

  it('schedules a late-period check-in two days after the prediction', () => {
    const plan = planFor(baseSettings({ lateCheckIn: true }));
    const checkIn = plan.find((item) => item.kind === 'latePeriod');

    expect(checkIn).toBeDefined();
    expect(checkIn?.dateKey).toBe('2026-10-29');
    expect(checkIn?.body).toContain('predicted start has passed');
  });

  it('does not schedule reminders in the past or outside the horizon', () => {
    const plan = planFor(baseSettings({ periodReminder: true, periodLeadDays: 5 }));
    // The first prediction is Oct 27; a 5-day lead would land on Oct 22, which
    // is still future. The second prediction (Nov 24) is within 90 days, the
    // third (Dec 22) is 63 days out, so all three are scheduled.
    expect(plan.every((item) => item.date.getTime() > today.getTime())).toBe(true);
    expect(plan.length).toBe(3);
  });

  it('uses the predicted fertile window and keeps the wellness caveat', () => {
    const plan = planFor(baseSettings({ fertileWindow: true }));
    const reminder = plan.find((item) => item.kind === 'fertile');

    expect(reminder).toBeDefined();
    expect(reminder?.dateKey).toBe('2026-11-04');
    expect(reminder?.body).toContain('not contraception');
  });

  it('schedules phase tips only inside the recorded current cycle', () => {
    const plan = planFor(baseSettings({ phaseTips: true }), {
      periodStarts: ['2026-09-01', '2026-09-29'],
      now: new Date(2026, 8, 29, 6),
    });
    const phases = plan.filter((item) => item.kind === 'phase');

    expect(phases).toHaveLength(4);
    expect(phases.every((item) => item.dateKey < '2026-10-27')).toBe(true);
    expect(phases.some((item) => item.title === 'Luteal phase')).toBe(true);
    expect(phases.every((item) => item.date.getHours() === 8)).toBe(true);
  });

  it('uses the learned bleeding duration for phase tips', () => {
    const plan = planFor(baseSettings({ phaseTips: true }), {
      periodStarts: ['2026-08-04', '2026-09-01', '2026-09-29'],
      periodDays: [
        '2026-08-04', '2026-08-05', '2026-08-06', '2026-08-07',
        '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04',
        '2026-09-29',
      ],
      now: new Date(2026, 8, 29, 6),
    });
    const follicular = plan.find((item) => item.title === 'Follicular phase');

    // Two complete 4-day runs -> the follicular tip lands four days after the
    // recorded start, not the old fixed six.
    expect(follicular?.dateKey).toBe('2026-10-03');
  });

  it('does not turn future predictions into late check-ins or phase tips', () => {
    const plan = planFor(baseSettings({ lateCheckIn: true, phaseTips: true }), {
      now: new Date(2026, 10, 1, 12),
    });
    expect(plan).toEqual([]);
  });

  it('checks in only about the open recorded cycle and resets after a new start', () => {
    const settings = baseSettings({ lateCheckIn: true });
    expect(planFor(settings).map((item) => item.dateKey)).toEqual(['2026-10-29']);
    const updated = planFor(settings, {
      now: new Date(2026, 9, 28, 12),
      periodStarts: [...periodStarts, '2026-10-28'],
    });
    expect(updated).toHaveLength(1);
    expect(updated[0].dateKey).not.toBe('2026-10-29');
  });

  it('hides cycle words when the privacy setting is discreet', () => {
    const plan = planFor(
      baseSettings({ periodReminder: true, lateCheckIn: true, privacy: 'discreet' })
    );

    for (const item of plan) {
      expect(item.title).toBe('PrivateCycle');
      expect(item.body.toLowerCase()).not.toContain('period');
      expect(item.body.toLowerCase()).not.toContain('fertile');
    }
  });

  it('changes the voice in detailed copy', () => {
    const friendly = planFor(
      baseSettings({ periodReminder: true, tone: 'friendly' })
    ).find((item) => item.kind === 'period');
    const girly = planFor(
      baseSettings({ periodReminder: true, tone: 'girly' })
    ).find((item) => item.kind === 'period');
    const formal = planFor(
      baseSettings({ periodReminder: true, tone: 'formal' })
    ).find((item) => item.kind === 'period');

    expect(friendly?.body).toContain('when you');
    expect(girly?.body).toContain('💕');
    expect(formal?.body).toContain('Review or update');
  });

  it('skips today’s logging nudge when today already has an entry', () => {
    const plan = planFor(
      baseSettings({ loggingReminder: true, loggingCadence: 'daily', loggingTime: '20:00' }),
      { todayHasData: true }
    );
    const logging = plan.filter((item) => item.kind === 'logging');

    expect(logging.some((item) => item.dateKey === '2026-10-20')).toBe(false);
    expect(logging.some((item) => item.dateKey === '2026-10-21')).toBe(true);
    expect(logging.length).toBe(13);
  });

  it('supports a weekly logging cadence on Sunday', () => {
    const plan = planFor(
      baseSettings({
        loggingReminder: true,
        loggingCadence: 'weekly',
        loggingTime: '20:00',
      })
    );
    const logging = plan.filter((item) => item.kind === 'logging');

    expect(logging[0].dateKey).toBe('2026-10-25');
    expect(logging.every((item) => item.date.getDay() === 0)).toBe(true);
  });

  it('schedules a weekly summary on Sunday at 18:00', () => {
    const plan = planFor(baseSettings({ weeklySummary: true }), { trackedDays: 7 });
    const summary = plan.find((item) => item.kind === 'weeklySummary');

    expect(summary?.dateKey).toBe('2026-10-25');
    expect(summary?.date.getHours()).toBe(18);
    expect(summary?.channelId).toBe(NOTIFICATION_CHANNELS.insights);
  });

  it('schedules a backup reminder once the user has a week of data', () => {
    const plan = planFor(baseSettings({ backupReminder: true }), {
      trackedDays: 7,
      firstTrackedDay: '2026-10-14',
    });
    const backup = plan.find((item) => item.kind === 'backup');

    expect(backup?.dateKey).toBe('2026-10-21');
    expect(backup?.date.getHours()).toBe(10);
  });

  it('anchors the no-confirmation reminder to tracked data instead of rolling it on every foreground', () => {
    const settings = baseSettings({ backupReminder: true });
    const first = planFor(settings, {
      trackedDays: 7,
      firstTrackedDay: '2026-10-14',
      now: new Date(2026, 9, 20, 12),
    }).find((item) => item.kind === 'backup');
    const nextDay = planFor(settings, {
      trackedDays: 8,
      firstTrackedDay: '2026-10-14',
      now: new Date(2026, 9, 22, 12),
    }).find((item) => item.kind === 'backup');
    const later = planFor(settings, {
      trackedDays: 10,
      firstTrackedDay: '2026-10-14',
      now: new Date(2026, 9, 25, 12),
    }).find((item) => item.kind === 'backup');

    expect(first?.dateKey).toBe('2026-10-21');
    expect(nextDay?.dateKey).toBe('2026-11-20');
    expect(later?.dateKey).toBe('2026-11-20');
  });

  it('uses a stable fallback date when no earliest tracked day is supplied', () => {
    const settings = baseSettings({ backupReminder: true });
    const first = planFor(settings, {
      trackedDays: 7,
      now: new Date(2026, 9, 20, 12),
    }).find((item) => item.kind === 'backup');
    const later = planFor(settings, {
      trackedDays: 8,
      now: new Date(2026, 9, 24, 12),
    }).find((item) => item.kind === 'backup');

    expect(first?.dateKey).toBe('2026-11-01');
    expect(later?.dateKey).toBe('2026-11-01');
  });

  it('does not nudge for a backup while there is no data', () => {
    const plan = planFor(baseSettings({ backupReminder: true }), { trackedDays: 3 });
    expect(plan.some((item) => item.kind === 'backup')).toBe(false);
  });

  it('does not send a weekly summary before anything is tracked', () => {
    const plan = planFor(baseSettings({ weeklySummary: true }), { trackedDays: 0 });
    expect(plan.some((item) => item.kind === 'weeklySummary')).toBe(false);
  });

  it('waits 30 days after a recently confirmed file save', () => {
    const twoDaysAgo = today.getTime() - 2 * 24 * 60 * 60 * 1000;
    const plan = planFor(baseSettings({ backupReminder: true }), {
      lastConfirmedBackupAt: twoDaysAgo,
      trackedDays: 30,
    });
    const backup = plan.find((item) => item.kind === 'backup');

    expect(backup).toBeDefined();
    expect(backup?.dateKey).toBe('2026-11-17');
  });

  it('advances a stale confirmed save by full 30-day intervals instead of moving it to tomorrow', () => {
    const stale = today.getTime() - 40 * 24 * 60 * 60 * 1000;
    const settings = baseSettings({ backupReminder: true });
    const dayOne = planFor(settings, {
      lastConfirmedBackupAt: stale,
      trackedDays: 30,
    }).find((item) => item.kind === 'backup');
    const dayTwo = planFor(settings, {
      lastConfirmedBackupAt: stale,
      trackedDays: 30,
      now: new Date(2026, 9, 21, 12),
    }).find((item) => item.kind === 'backup');

    expect(dayOne?.dateKey).toBe('2026-11-09');
    expect(dayTwo?.dateKey).toBe('2026-11-09');
  });

  it('tells the user to keep the backup file outside the app', () => {
    const plan = planFor(baseSettings({ backupReminder: true }), {
      trackedDays: 7,
      firstTrackedDay: '2026-10-14',
    });
    const backup = plan.find((item) => item.kind === 'backup');

    expect(backup?.body).toContain('outside the app');
  });

  it('keeps the plan sorted and within the pending-notification limit', () => {
    const plan = planFor(
      baseSettings({
        periodReminder: true,
        lateCheckIn: true,
        fertileWindow: true,
        phaseTips: true,
        loggingReminder: true,
        backupReminder: true,
        weeklySummary: true,
      }),
      { trackedDays: 30 }
    );

    expect(plan.length).toBeLessThanOrEqual(60);
    for (let index = 1; index < plan.length; index++) {
      expect(plan[index].date.getTime()).toBeGreaterThanOrEqual(
        plan[index - 1].date.getTime()
      );
    }
  });
});

describe('live timezone planning', () => {
  const kiritimati = 'Pacific/Kiritimati';
  const newYork = 'America/New_York';

  it('uses the live zone for "today" and the logging time', () => {
    const settings = baseSettings({
      loggingReminder: true,
      loggingCadence: 'daily',
      loggingTime: '20:00',
    });
    const now = new Date('2026-01-01T22:30:00Z');

    const kiritimatiFirst = planFor(settings, {
      now,
      timeZone: kiritimati,
    }).find((item) => item.kind === 'logging');
    const newYorkFirst = planFor(settings, {
      now,
      timeZone: newYork,
    }).find((item) => item.kind === 'logging');

    expect(kiritimatiFirst?.dateKey).toBe('2026-01-02');
    expect(newYorkFirst?.dateKey).toBe('2026-01-01');
    expect(getDateTimeInTimeZone(kiritimatiFirst!.date, kiritimati).hour).toBe(20);
    expect(getDateTimeInTimeZone(newYorkFirst!.date, newYork).hour).toBe(20);
    expect(kiritimatiFirst?.date.toISOString()).toBe('2026-01-02T06:00:00.000Z');
    expect(newYorkFirst?.date.toISOString()).toBe('2026-01-02T01:00:00.000Z');
  });

  it('keeps cycle reminder times local in the provided zone', () => {
    const now = new Date('2026-10-20T12:00:00Z');
    const plan = planFor(
      baseSettings({ periodReminder: true, periodLeadDays: 2 }),
      { now, timeZone: 'Asia/Tokyo' }
    );
    const reminder = plan.find((item) => item.kind === 'period');

    expect(reminder).toBeDefined();
    expect(getDateTimeInTimeZone(reminder!.date, 'Asia/Tokyo').hour).toBe(9);
    // 09:00 in Tokyo is 00:00 UTC.
    expect(reminder?.date.getUTCHours()).toBe(0);
  });

  it('adds calendar days without going through the default timezone', () => {
    expect(addDaysToDateKey('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDaysToDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysToDateKey('2025-12-31', 1)).toBe('2026-01-01');
  });

  it('builds local wall-clock instants in the live zone', () => {
    const date = dateKeyAtTimeInTimeZone('2026-01-02', 20, 0, kiritimati);

    expect(getDateKeyInTimeZone(date, kiritimati)).toBe('2026-01-02');
    expect(getDateTimeInTimeZone(date, kiritimati).hour).toBe(20);
    expect(date.toISOString()).toBe('2026-01-02T06:00:00.000Z');
  });

  it('keeps the same local hour across DST', () => {
    const zone = 'Europe/Berlin';
    const winter = dateKeyAtTimeInTimeZone('2026-01-15', 20, 0, zone);
    const summer = dateKeyAtTimeInTimeZone('2026-07-15', 20, 0, zone);

    expect(getDateTimeInTimeZone(winter, zone).hour).toBe(20);
    expect(getDateTimeInTimeZone(summer, zone).hour).toBe(20);
    // CET is UTC+1, CEST is UTC+2.
    expect(winter.getUTCHours()).toBe(19);
    expect(summer.getUTCHours()).toBe(18);
  });
});
