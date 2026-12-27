import React from 'react';
import { AppState, AppStateStatus, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SettingsTab from '@/app/(tabs)/settings';
import { ThemeProvider } from '@/hooks/useTheme';
import { useAutoBackup } from '@/hooks/useAutoBackup';
import { BackupService, BackupSettings } from '@/services/BackupService';
import { PrivateAccessService } from '@/services/PrivateAccessService';
import { OnboardingService } from '@/services/OnboardingService';
import { NotificationService } from '@/services/NotificationService';

jest.setTimeout(15000);

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => {
  const ReactModule = require('react');
  const RN = require('react-native');
  return {
    SafeAreaProvider: ({ children }: any) => ReactModule.createElement(ReactModule.Fragment, null, children),
    SafeAreaView: ({ children, ...props }: any) => ReactModule.createElement(RN.View, props, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('@/services/NotificationService', () => ({
  NotificationService: { syncSchedule: jest.fn(async () => 0) },
}));

function Root({ autoBackup = false }: { autoBackup?: boolean }) {
  if (autoBackup) useAutoBackup();
  return <ThemeProvider><SettingsTab /></ThemeProvider>;
}

const defaults: BackupSettings = {
  autoBackupEnabled: false,
  autoBackupFrequency: 'weekly',
  keepLocalBackups: 5,
  lastBackupTime: null,
  lastConfirmedBackupTime: null,
};

const copy = (overrides: Partial<{ name: string; path: string; size: number; date: Date }> = {}) => ({
  name: 'cycle_backup_2026-12-20T09-30-00-000Z.json',
  path: 'file:///document/backups/cycle_backup_2026-12-20T09-30-00-000Z.json',
  size: 512,
  date: (() => {
    const date = new Date();
    date.setHours(9, 30, 0, 0);
    return date;
  })(),
  ...overrides,
});

const backupData = (day = '2026-12-20') => ({
  version: '1.0.0',
  timestamp: new Date(2026, 11, 12, 9, 30).getTime(),
  data: {
    dailyData: {
      [day]: {
        date: day,
        isPeriod: true,
        flowLevel: 'medium',
        symptoms: [],
        mood: '',
        isOvulation: false,
      },
    },
  },
  metadata: { totalDays: 1, dateRange: { start: day, end: day } },
});

const previewFor = (overrides: Record<string, unknown> = {}) => ({
  backupData: backupData(),
  trackedDays: 126,
  timestamp: new Date(2026, 11, 12, 9, 30).getTime(),
  hasPrivateSection: false,
  privateDays: 0,
  ...overrides,
});

function setupBackups(options: {
  settings?: Partial<BackupSettings>;
  copies?: ReturnType<typeof copy>[];
} = {}) {
  let settings: BackupSettings = { ...defaults, ...options.settings };
  let copies = options.copies ?? [];
  const getSettings = jest
    .spyOn(BackupService, 'getBackupSettings')
    .mockImplementation(async () => settings);
  const getCopies = jest
    .spyOn(BackupService, 'getLocalBackups')
    .mockImplementation(async () => copies);
  const update = jest
    .spyOn(BackupService, 'updateBackupPreferences')
    .mockImplementation(async (changes) => {
      settings = {
        ...settings,
        autoBackupEnabled: changes.autoBackupEnabled ?? settings.autoBackupEnabled,
        autoBackupFrequency: changes.autoBackupFrequency ?? settings.autoBackupFrequency,
      };
    });
  const remove = jest.spyOn(BackupService, 'deleteBackup').mockImplementation(async (path) => {
    copies = copies.filter((entry) => entry.path !== path);
  });
  return {
    getSettings,
    getCopies,
    update,
    remove,
    setCopies(next: ReturnType<typeof copy>[]) {
      copies = next;
    },
    setSettings(next: Partial<BackupSettings>) {
      settings = { ...settings, ...next };
    },
    getSettingsValue() {
      return settings;
    },
  };
}

let originalPlatform: typeof Platform.OS;

beforeEach(async () => {
  originalPlatform = Platform.OS;
  Platform.OS = 'ios';
  await AsyncStorage.clear();
  jest.mocked(NotificationService.syncSchedule).mockClear();
});

afterEach(() => {
  Platform.OS = originalPlatform;
  jest.restoreAllMocks();
});

describe('Settings backup & restore redesign', () => {
  it('renders the approved card, both actions, hidden illustration and privacy note without legacy rows', async () => {
    setupBackups();
    const screen = render(<Root />);

    expect(await screen.findByText('Your cycle history')).toBeTruthy();
    expect(
      screen.getByText('Save your latest entries in a file you can use on another phone.')
    ).toBeTruthy();
    expect(screen.getByTestId('settings-backup-card')).toBeTruthy();
    expect(screen.getByTestId('settings-export')).toBeTruthy();
    expect(screen.getByTestId('settings-import')).toBeTruthy();
    expect(screen.getByText('Save a backup file')).toBeTruthy();
    expect(screen.getByText('Restore from a file')).toBeTruthy();
    expect(
      screen.getByTestId('settings-backup-illustration', { includeHiddenElements: true }).props
        .accessible
    ).toBe(false);
    expect(
      screen.getByText(
        'Your backup file has no password. Save it somewhere only you can access.'
      )
    ).toBeTruthy();
    expect(screen.queryByTestId('settings-create-backup')).toBeNull();
    expect(screen.queryByTestId('settings-delete-backup')).toBeNull();
    expect(screen.queryByText('Export backup')).toBeNull();
    expect(screen.queryByText('Create backup')).toBeNull();
    expect(screen.queryByText('BACKUP INFORMATION')).toBeNull();
    expect(screen.queryByTestId('settings-last-backup-saved')).toBeNull();
    expect(screen.queryByText(/Last backup file saved/)).toBeNull();
  });

  it('shows the last confirmed backup file date and hides legacy local-copy timestamps', async () => {
    const confirmed = new Date(2026, 11, 3).getTime();
    setupBackups({
      settings: {
        lastBackupTime: new Date(2026, 11, 20).getTime(),
        lastConfirmedBackupTime: confirmed,
      },
    });
    const screen = render(<Root />);
    expect(
      await screen.findByText('Last backup file saved: Dec 3, 2026')
    ).toBeTruthy();
    expect(screen.getByTestId('settings-last-backup-saved')).toBeTruthy();
    screen.unmount();

    setupBackups({
      settings: {
        lastBackupTime: new Date(2026, 11, 20).getTime(),
        lastConfirmedBackupTime: null,
      },
    });
    const legacy = render(<Root />);
    await legacy.findByTestId('settings-backup-card');
    expect(legacy.queryByTestId('settings-last-backup-saved')).toBeNull();
    expect(legacy.queryByText(/Last backup file saved/)).toBeNull();
  });

  it('keeps the automatic row neutral and shows the last in-app copy date inside the sheet', async () => {
    setupBackups({ settings: { autoBackupEnabled: false }, copies: [copy()] });
    const screen = render(<Root />);

    const row = await screen.findByTestId('settings-automatic-backups');
    await waitFor(() =>
      expect(
        within(row).getByText('Keep a copy inside PrivateCycle.', {
          includeHiddenElements: true,
        })
      ).toBeTruthy()
    );
    expect(screen.queryByText(/Last copy in this app/)).toBeNull();
    expect(
      within(row).getByText('Off', {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    expect(screen.getByTestId('settings-backup-privacy')).toBeTruthy();

    fireEvent.press(row);
    const sheet = await screen.findByTestId('auto-backup-sheet');
    await waitFor(() =>
      expect(
        within(sheet).getByText('Last copy in this app: Today at 9:30 AM')
      ).toBeTruthy()
    );
  });

  it('keeps the Keep a copy inside PrivateCycle subtitle neutral when off or enabled', async () => {
    setupBackups({ settings: { autoBackupEnabled: false }, copies: [] });
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');
    const subtitle = screen.getByText('Keep a copy inside PrivateCycle.', {
      includeHiddenElements: true,
    });
    expect(subtitle).toBeTruthy();
    expect(StyleSheet.flatten(subtitle.props.style).color).toBe('#6C6359');
    expect(
      within(screen.getByTestId('settings-automatic-backups')).getByText('Off', {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    screen.unmount();

    setupBackups({
      settings: { autoBackupEnabled: true, autoBackupFrequency: 'weekly' },
      copies: [copy()],
    });
    const enabled = render(<Root />);
    await enabled.findByTestId('settings-automatic-backups');
    expect(
      enabled.getByText('Keep a copy inside PrivateCycle.', { includeHiddenElements: true })
    ).toBeTruthy();
    expect(
      within(enabled.getByTestId('settings-automatic-backups')).getByText('Weekly', {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    expect(enabled.queryByText(/Last copy in this app/)).toBeNull();
  });

  it('reflects an enabled frequency and never claims a missing copy exists', async () => {
    setupBackups({ settings: { autoBackupEnabled: true, autoBackupFrequency: 'daily' } });
    const screen = render(<Root />);

    const row = await screen.findByTestId('settings-automatic-backups');
    expect(
      within(row).getByText('Daily', {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    expect(screen.getByText('Keep a copy inside PrivateCycle.')).toBeTruthy();
    expect(screen.queryByText(/Last copy in this app/)).toBeNull();
    expect(screen.queryByText('No copy in this app yet')).toBeNull();

    fireEvent.press(row);
    const sheet = await screen.findByTestId('auto-backup-sheet');
    await waitFor(() =>
      expect(within(sheet).getByTestId('settings-last-in-app-copy')).toHaveTextContent(
        'No copy in this app yet'
      )
    );
  });

  it('opens the Automatic backups sheet and updates toggle and frequency with busy guards', async () => {
    const state = setupBackups({ copies: [copy()] });
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');

    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    const sheet = await screen.findByTestId('auto-backup-sheet');
    expect(StyleSheet.flatten(sheet.props.style).height).toBe('66%');
    expect(within(sheet).getByText('Automatic backups')).toBeTruthy();
    expect(within(sheet).getByText('These copies stay inside PrivateCycle.')).toBeTruthy();
    expect(within(sheet).getByText('Back up automatically')).toBeTruthy();
    expect(
      within(sheet).getByText(
        'PrivateCycle makes a due backup the next time you open or return to the app. It can’t run in the background.'
      )
    ).toBeTruthy();
    expect(
      within(sheet).getByText(
        'These copies stay in app storage, aren’t encrypted, and you can’t browse them from Files.'
      )
    ).toBeTruthy();
    expect(
      within(sheet).getByText(
        'If you lose your phone or uninstall the app, these copies go with it. Save a backup file somewhere outside the app to keep it safe.'
      )
    ).toBeTruthy();
    expect(
      within(sheet).getByText('Last copy in this app: Today at 9:30 AM')
    ).toBeTruthy();
    expect(
      within(sheet).getByTestId('settings-auto-backup-switch').props.value
    ).toBe(false);
    expect(
      within(sheet).getByTestId('settings-backup-frequency')
    ).toBeTruthy();
    expect(within(sheet).getByText('Weekly', { includeHiddenElements: true })).toBeTruthy();

    fireEvent(screen.getByTestId('settings-auto-backup-switch'), 'valueChange', true);
    await waitFor(() => expect(state.update).toHaveBeenCalledWith({ autoBackupEnabled: true }));
    await waitFor(() =>
      expect(screen.getByTestId('settings-auto-backup-switch').props.value).toBe(true)
    );
    await waitFor(() =>
      expect(
        within(screen.getByTestId('settings-automatic-backups')).getByText('Weekly')
      ).toBeTruthy()
    );

    fireEvent.press(screen.getByTestId('settings-backup-frequency'));
    expect(await screen.findByText('How often?', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('dialog-button-daily', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('dialog-button-weekly', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('dialog-button-monthly', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('dialog-button-cancel', { includeHiddenElements: true })).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-daily', { includeHiddenElements: true }));
    await waitFor(() =>
      expect(state.update).toHaveBeenCalledWith({ autoBackupFrequency: 'daily' })
    );
    await waitFor(() =>
      expect(
        within(screen.getByTestId('settings-backup-frequency')).getByText('Daily', {
          includeHiddenElements: true,
        })
      ).toBeTruthy()
    );
    expect(state.getSettingsValue().lastBackupTime).toBe(null);

    fireEvent.press(screen.getByTestId('auto-backup-done'));
    await waitFor(() => expect(screen.queryByTestId('auto-backup-sheet')).toBeNull());
  });

  it('ignores a second preference change while the first is still in flight', async () => {
    const state = setupBackups({ copies: [copy()] });
    let resolveUpdate!: () => void;
    state.update.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveUpdate = resolve;
        })
    );
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    await screen.findByTestId('auto-backup-sheet');

    fireEvent(screen.getByTestId('settings-auto-backup-switch'), 'valueChange', true);
    fireEvent(screen.getByTestId('settings-auto-backup-switch'), 'valueChange', true);
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('settings-auto-backup-switch').props.value).toBe(false);

    await act(async () => {
      resolveUpdate();
    });
    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
  });

  it('deletes only the specific latest in-app copy after explicit confirmation and cancel keeps it', async () => {
    const original = copy();
    const newer = copy({
      name: 'cycle_backup_2026-12-21T09-30-00-000Z.json',
      path: 'file:///document/backups/cycle_backup_2026-12-21T09-30-00-000Z.json',
      date: new Date(),
    });
    const state = setupBackups({ copies: [original] });
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    await screen.findByTestId('auto-backup-sheet');

    const copiesBeforeDelete = state.getCopies.mock.calls.length;
    const deleteRow = screen.getByTestId('settings-delete-backup');
    fireEvent.press(deleteRow);
    fireEvent.press(deleteRow);
    expect(await screen.findByText('Delete latest in-app copy?', { includeHiddenElements: true })).toBeTruthy();
    expect(state.getCopies.mock.calls.length).toBe(copiesBeforeDelete);
    expect(screen.getByTestId('dialog-message', { includeHiddenElements: true })).toHaveTextContent(
      /This deletes only the in-app copy from Today at 9:30 AM/
    );
    expect(screen.getByTestId('dialog-button-delete', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('dialog-button-cancel', { includeHiddenElements: true })).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-cancel', { includeHiddenElements: true }));
    expect(state.remove).not.toHaveBeenCalled();
    expect(screen.getByTestId('auto-backup-sheet')).toBeTruthy();

    fireEvent.press(screen.getByTestId('settings-delete-backup'));
    await screen.findByText('Delete latest in-app copy?', { includeHiddenElements: true });
    // A newer copy appears after the confirmation was prepared.
    state.setCopies([newer, original]);
    fireEvent.press(screen.getByTestId('dialog-button-delete', { includeHiddenElements: true }));
    await waitFor(() => expect(state.remove).toHaveBeenCalledTimes(1));
    expect(state.remove).toHaveBeenCalledWith(original.path);
    expect(await screen.findByText('In-app copy deleted', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Other files were kept.', { includeHiddenElements: true })).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-ok', { includeHiddenElements: true }));
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    expect(screen.getByTestId('settings-delete-backup')).toBeTruthy();
  });

  it('hides the delete row without a copy and reports delete failures inline', async () => {
    const state = setupBackups({ copies: [] });
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    await screen.findByTestId('auto-backup-sheet');
    expect(screen.queryByTestId('settings-delete-backup')).toBeNull();
    fireEvent.press(screen.getByTestId('auto-backup-close'));

    state.setCopies([copy()]);
    state.remove.mockRejectedValueOnce(new Error('disk busy'));
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    await screen.findByTestId('auto-backup-sheet');
    await screen.findByTestId('settings-delete-backup');
    fireEvent.press(screen.getByTestId('settings-delete-backup'));
    await screen.findByText('Delete latest in-app copy?', { includeHiddenElements: true });
    fireEvent.press(screen.getByTestId('dialog-button-delete', { includeHiddenElements: true }));
    expect(await screen.findByText('Couldn’t delete backup', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Please try again.', { includeHiddenElements: true })).toBeTruthy();
  });

  it('shows non-blocking saved feedback only after a verified native save', async () => {
    setupBackups({ copies: [copy()] });
    const save = jest.spyOn(BackupService, 'saveBackupToDestination').mockResolvedValue({
      status: 'saved',
      filename: 'cycle_backup.json',
      reused: false,
      destination: 'file',
    });
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-export'));

    expect(await screen.findByText('Backup file saved')).toBeTruthy();
    const detail = screen.getByText('You can use this file to restore your entries.');
    expect(detail).toBeTruthy();
    expect(StyleSheet.flatten(detail.props.style).color).toBe('#6C6359');
    expect(screen.getByTestId('settings-export').props.accessibilityLabel).toBe(
      'Save a backup file'
    );
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(NotificationService.syncSchedule).toHaveBeenCalled();
  });

  it('updates the confirmed date and shows the brief confirmation after a verified folder save including reuse', async () => {
    const confirmed = new Date(2026, 11, 3).getTime();
    const state = setupBackups({
      settings: { lastConfirmedBackupTime: confirmed },
      copies: [copy()],
    });
    const updated = new Date(2026, 11, 27).getTime();
    const save = jest.spyOn(BackupService, 'saveBackupToDestination').mockImplementation(async () => {
      state.setSettings({ lastConfirmedBackupTime: updated });
      return {
        status: 'saved',
        filename: copy().name,
        reused: true,
        destination: 'file',
      };
    });
    const screen = render(<Root />);
    expect(await screen.findByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();

    fireEvent.press(screen.getByTestId('settings-export'));

    expect(await screen.findByText('Backup file saved')).toBeTruthy();
    expect(screen.getByText('You can use this file to restore your entries.')).toBeTruthy();
    expect(await screen.findByText('Last backup file saved: Dec 27, 2026')).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(screen.getByTestId('settings-backup-feedback-title')).toBeTruthy();
  });

  it('treats save cancellation as a quiet no-op and shows the approved failure dialog without changing the date', async () => {
    const confirmed = new Date(2026, 11, 3).getTime();
    const state = setupBackups({ settings: { lastConfirmedBackupTime: confirmed } });
    const save = jest
      .spyOn(BackupService, 'saveBackupToDestination')
      .mockResolvedValueOnce({ status: 'cancelled' })
      .mockResolvedValueOnce({
        status: 'error',
        message: 'Couldn’t open the folder picker. Try again.',
      });
    const screen = render(<Root />);
    await screen.findByText('Last backup file saved: Dec 3, 2026');

    fireEvent.press(screen.getByTestId('settings-export'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('settings-backup-feedback')).toBeNull();
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(screen.getByTestId('settings-export').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();

    fireEvent.press(screen.getByTestId('settings-export'));
    expect(await screen.findByText('Couldn’t save your backup')).toBeTruthy();
    expect(
      screen.getByText('Your entries are still available in PrivateCycle. Please try again.')
    ).toBeTruthy();
    expect(screen.getByTestId('dialog-button-try-again')).toBeTruthy();
    expect(screen.getByTestId('dialog-button-cancel')).toBeTruthy();
    expect(screen.queryByTestId('settings-backup-feedback')).toBeNull();
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();
    expect(state.getSettingsValue().lastConfirmedBackupTime).toBe(confirmed);

    fireEvent.press(screen.getByTestId('dialog-button-cancel'));
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();
  });

  it('retries a failed backup save safely after iOS dialog dismissal without clearing data', async () => {
    setupBackups({ settings: { lastConfirmedBackupTime: new Date(2026, 11, 3).getTime() } });
    const clear = jest.spyOn(BackupService, 'clearAllData').mockResolvedValue(undefined);
    const resetPrivate = jest.spyOn(PrivateAccessService, 'reset').mockResolvedValue(undefined);
    const resetOnboarding = jest.spyOn(OnboardingService, 'reset').mockResolvedValue(undefined);
    const save = jest
      .spyOn(BackupService, 'saveBackupToDestination')
      .mockResolvedValueOnce({
        status: 'error',
        message: 'Couldn’t save the backup file. Try again.',
      })
      .mockResolvedValueOnce({
        status: 'saved',
        filename: 'cycle_backup.json',
        reused: false,
        destination: 'file',
      });
    const screen = render(<Root />);
    await screen.findByText('Last backup file saved: Dec 3, 2026');

    fireEvent.press(screen.getByTestId('settings-export'));
    await screen.findByText('Couldn’t save your backup');
    expect(save).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId('dialog-button-try-again'));
    // On iOS the native dialog needs to finish dismissing before the folder
    // picker is presented again.
    expect(save).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(await screen.findByText('Backup file saved')).toBeTruthy();
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();
    expect(screen.queryByText(/All data, private activity/)).toBeNull();
  });

  it('keeps Clear All safe when saving a backup first fails and the user cancels or retries', async () => {
    setupBackups({ settings: { lastConfirmedBackupTime: new Date(2026, 11, 3).getTime() } });
    const clear = jest.spyOn(BackupService, 'clearAllData').mockResolvedValue(undefined);
    const resetPrivate = jest.spyOn(PrivateAccessService, 'reset').mockResolvedValue(undefined);
    const resetOnboarding = jest.spyOn(OnboardingService, 'reset').mockResolvedValue(undefined);
    const save = jest
      .spyOn(BackupService, 'saveBackupToDestination')
      .mockResolvedValueOnce({
        status: 'error',
        message: 'Couldn’t save the backup file. Try again.',
      })
      .mockResolvedValueOnce({
        status: 'error',
        message: 'Couldn’t save the backup file. Try again.',
      })
      .mockResolvedValueOnce({ status: 'cancelled' });
    const screen = render(<Root />);
    await screen.findByText('Last backup file saved: Dec 3, 2026');

    fireEvent.press(screen.getByTestId('settings-clear-all'));
    await screen.findByText('Clear All Data');
    fireEvent.press(screen.getByTestId('dialog-button-save-a-backup-first'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(await screen.findByText('Couldn’t save your backup')).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-cancel'));
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();

    fireEvent.press(screen.getByTestId('settings-clear-all'));
    await screen.findByText('Clear All Data');
    fireEvent.press(screen.getByTestId('dialog-button-save-a-backup-first'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(await screen.findByText('Couldn’t save your backup')).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-try-again'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3), { timeout: 1500 });
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    expect(screen.queryByTestId('settings-backup-feedback')).toBeNull();
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();
  });

  it('guards against double taps on Save while the picker or write is in flight', async () => {
    setupBackups();
    let resolveSave!: (value: any) => void;
    const save = jest.spyOn(BackupService, 'saveBackupToDestination').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-export'));
    fireEvent.press(screen.getByTestId('settings-export'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('settings-export').props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      resolveSave({
        status: 'saved',
        filename: 'cycle_backup.json',
        reused: false,
        destination: 'file',
      });
    });
    expect(await screen.findByText('Backup file saved')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('settings-export').props.accessibilityState.disabled).toBe(false)
    );
  });

  it('uses browser download wording and a neutral icon on web with no confirmed date or local automatic backups', async () => {
    Platform.OS = 'web';
    const state = setupBackups();
    jest.spyOn(BackupService, 'saveBackupToDestination').mockResolvedValue({
      status: 'saved',
      filename: 'cycle_backup_web.json',
      reused: false,
      destination: 'download',
    });
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    expect(screen.queryByTestId('settings-automatic-backups')).toBeNull();
    expect(screen.queryByTestId('settings-automatic-backups-card')).toBeNull();
    expect(screen.queryByTestId('settings-last-backup-saved')).toBeNull();
    expect(screen.queryByText(/Last backup file saved/)).toBeNull();
    expect(screen.getByTestId('settings-export')).toBeTruthy();
    expect(screen.getByTestId('settings-import')).toBeTruthy();
    expect(state.getSettings).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('settings-export'));
    expect(await screen.findByText('Download started')).toBeTruthy();
    expect(
      screen.getByText('Check your browser’s downloads for the backup file.')
    ).toBeTruthy();
    expect(screen.queryByText(/Last backup file saved/)).toBeNull();
    expect(screen.queryByTestId('settings-last-backup-saved')).toBeNull();
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(
      StyleSheet.flatten(screen.getByTestId('settings-backup-feedback-icon').props.style)
        .backgroundColor
    ).toBe('#F1E9DC');
    expect(
      screen.getByText(
        'Your backup file has no password. Save it somewhere only you can access.'
      )
    ).toBeTruthy();
  });

  it('previews a restore with actual days, private copy and cancels without restoring', async () => {
    setupBackups();
    const preview = previewFor();
    const previewSpy = jest
      .spyOn(BackupService, 'previewBackupImport')
      .mockResolvedValue({ status: 'ready', preview });
    const restore = jest.spyOn(BackupService, 'restoreFromBackup').mockResolvedValue(undefined);
    const markComplete = jest.spyOn(OnboardingService, 'markComplete').mockResolvedValue(undefined);
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-import'));

    expect(await screen.findByText('Restore this backup?')).toBeTruthy();
    expect(screen.getByTestId('settings-restore-preview-meta')).toHaveTextContent(
      'Dec 12, 2026 · 126 tracked days'
    );
    expect(screen.getByTestId('settings-restore-preview-loss').props.children).toBe(
      'This replaces your cycle history. You’ll lose any changes you made after this backup.'
    );
    expect(screen.getByTestId('settings-restore-preview-private').props.children).toBe(
      'Your private calendar won’t change.'
    );
    expect(screen.getByTestId('dialog-button-replace-cycle-history')).toBeTruthy();
    expect(screen.getByTestId('dialog-button-cancel')).toBeTruthy();
    expect(restore).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('dialog-button-cancel'));
    await waitFor(() => expect(screen.queryByText('Restore this backup?')).toBeNull());
    expect(restore).not.toHaveBeenCalled();
    expect(markComplete).not.toHaveBeenCalled();
    expect(previewSpy).toHaveBeenCalledTimes(1);
  });

  it('shows when the private calendar will be replaced and uses singular tracked day copy', async () => {
    setupBackups();
    jest.spyOn(BackupService, 'previewBackupImport').mockResolvedValue({
      status: 'ready',
      preview: previewFor({
        trackedDays: 1,
        hasPrivateSection: true,
        privateDays: 2,
        timestamp: new Date(2026, 0, 5, 9, 30).getTime(),
      }),
    });
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');
    fireEvent.press(screen.getByTestId('settings-import'));
    await screen.findByText('Restore this backup?');
    expect(screen.getByTestId('settings-restore-preview-meta')).toHaveTextContent(
      'Jan 5, 2026 · 1 tracked day'
    );
    expect(screen.getByTestId('settings-restore-preview-private').props.children).toBe(
      'Your private calendar will be replaced by this backup.'
    );
  });

  it('restores the exact reviewed payload only after Replace cycle history and reports failures', async () => {
    setupBackups();
    const preview = previewFor();
    jest
      .spyOn(BackupService, 'previewBackupImport')
      .mockResolvedValue({ status: 'ready', preview });
    const restore = jest
      .spyOn(BackupService, 'restoreFromBackup')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('disk full'));
    const markComplete = jest.spyOn(OnboardingService, 'markComplete').mockResolvedValue(undefined);
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-import'));
    await screen.findByText('Restore this backup?');
    fireEvent.press(screen.getByTestId('dialog-button-replace-cycle-history'));

    await waitFor(() => expect(restore).toHaveBeenCalledTimes(1));
    expect(restore.mock.calls[0][0]).toBe(preview.backupData);
    expect(markComplete).toHaveBeenCalledWith('import');
    expect(await screen.findByText('Backup restored')).toBeTruthy();
    expect(screen.getByText('Restored 126 tracked days.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('dialog-button-ok'));

    fireEvent.press(screen.getByTestId('settings-import'));
    await screen.findByText('Restore this backup?');
    fireEvent.press(screen.getByTestId('dialog-button-replace-cycle-history'));
    expect(await screen.findByText('Restore failed')).toBeTruthy();
    expect(screen.getByText('Your data was not changed. Please try again.')).toBeTruthy();
  });

  it('keeps the database untouched on restore picker cancel and malformed-file errors', async () => {
    setupBackups();
    const preview = jest
      .spyOn(BackupService, 'previewBackupImport')
      .mockResolvedValueOnce({ status: 'cancelled' })
      .mockResolvedValueOnce({
        status: 'error',
        message: 'Choose a valid PrivateCycle backup file.',
      });
    const restore = jest.spyOn(BackupService, 'restoreFromBackup').mockResolvedValue(undefined);
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-import'));
    await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(restore).not.toHaveBeenCalled();
    expect(screen.getByTestId('settings-import').props.accessibilityState.disabled).toBe(false);

    fireEvent.press(screen.getByTestId('settings-import'));
    expect(await screen.findByText('Couldn’t restore backup')).toBeTruthy();
    expect(screen.getByText('Choose a valid PrivateCycle backup file.')).toBeTruthy();
    expect(screen.queryByText('Restore this backup?')).toBeNull();
    expect(restore).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('dialog-button-ok'));
  });

  it('marks restore busy and ignores duplicate confirmation while a restore is in flight', async () => {
    setupBackups();
    jest.spyOn(BackupService, 'previewBackupImport').mockResolvedValue({
      status: 'ready',
      preview: previewFor(),
    });
    let resolveRestore!: () => void;
    const restore = jest.spyOn(BackupService, 'restoreFromBackup').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveRestore = resolve;
        })
    );
    jest.spyOn(OnboardingService, 'markComplete').mockResolvedValue(undefined);
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');
    fireEvent.press(screen.getByTestId('settings-import'));
    await screen.findByText('Restore this backup?');

    const replace = screen.getByTestId('dialog-button-replace-cycle-history');
    fireEvent.press(replace);
    fireEvent.press(replace);
    expect(restore).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByTestId('settings-import').props.accessibilityState.disabled).toBe(true)
    );
    expect(screen.getByTestId('settings-clear-all').props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    expect(screen.queryByText('Clear All Data')).toBeNull();
    await act(async () => {
      resolveRestore();
    });
    expect(await screen.findByText('Backup restored')).toBeTruthy();
  });

  it('restores the Clear All safety choice with in-app-only copy and clears only on Delete Everything', async () => {
    setupBackups();
    const clear = jest.spyOn(BackupService, 'clearAllData').mockResolvedValue(undefined);
    const resetPrivate = jest.spyOn(PrivateAccessService, 'reset').mockResolvedValue(undefined);
    const resetOnboarding = jest.spyOn(OnboardingService, 'reset').mockResolvedValue(undefined);
    const save = jest.spyOn(BackupService, 'saveBackupToDestination');
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    expect(
      screen.getByText('Delete cycle data, private activity and in-app copies', {
        includeHiddenElements: true,
      })
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    expect(await screen.findByText('Clear All Data')).toBeTruthy();
    expect(screen.queryByText('Export Backup First')).toBeNull();
    expect(screen.getByTestId('dialog-button-save-a-backup-first')).toBeTruthy();
    expect(screen.getByTestId('dialog-button-cancel')).toBeTruthy();
    expect(screen.getByTestId('dialog-button-delete-everything')).toBeTruthy();
    const message = screen.getByTestId('dialog-message').props.children as string;
    expect(message).toContain('in-app backup copies');
    expect(message).not.toMatch(/all backups/);
    expect(message).not.toMatch(/external files/);
    expect(save).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('dialog-button-delete-everything'));
    await waitFor(() => expect(clear).toHaveBeenCalledTimes(1));
    expect(resetPrivate).toHaveBeenCalledTimes(1);
    expect(resetOnboarding).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('All data, private activity, and in-app backup copies have been cleared.')).toBeTruthy();
  });

  it('never clears on Clear All cancel or Save a backup first, including cancelled destinations and iOS picker delay', async () => {
    const state = setupBackups();
    const clear = jest.spyOn(BackupService, 'clearAllData').mockResolvedValue(undefined);
    const resetPrivate = jest.spyOn(PrivateAccessService, 'reset').mockResolvedValue(undefined);
    const resetOnboarding = jest.spyOn(OnboardingService, 'reset').mockResolvedValue(undefined);
    const save = jest
      .spyOn(BackupService, 'saveBackupToDestination')
      .mockResolvedValueOnce({ status: 'cancelled' })
      .mockResolvedValueOnce({
        status: 'saved',
        filename: 'cycle_backup.json',
        reused: false,
        destination: 'file',
      });
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    // Cancel never saves or clears.
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    await screen.findByText('Clear All Data');
    fireEvent.press(screen.getByTestId('dialog-button-cancel'));
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    expect(save).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();

    // Save a backup first: waits for the dialog to dismiss on iOS before
    // presenting the native picker, never clears, and a cancelled destination
    // still leaves data untouched.
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    await screen.findByText('Clear All Data');
    fireEvent.press(screen.getByTestId('dialog-button-save-a-backup-first'));
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();
    expect(screen.queryByTestId('settings-backup-feedback')).toBeNull();
    expect(screen.queryByTestId('dialog')).toBeNull();
    expect(screen.getByTestId('settings-export').props.accessibilityLabel).toBe(
      'Save a backup file'
    );

    // A successful Save a backup first still never clears; it shows feedback.
    state.setCopies([copy()]);
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    await screen.findByText('Clear All Data');
    fireEvent.press(screen.getByTestId('dialog-button-save-a-backup-first'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(await screen.findByText('Backup file saved')).toBeTruthy();
    expect(clear).not.toHaveBeenCalled();
    expect(resetPrivate).not.toHaveBeenCalled();
    expect(resetOnboarding).not.toHaveBeenCalled();
  });

  it('disables Clear All and the automatic row while Save or Restore is in flight', async () => {
    setupBackups();
    const clear = jest.spyOn(BackupService, 'clearAllData').mockResolvedValue(undefined);
    const save = jest.spyOn(BackupService, 'saveBackupToDestination').mockImplementation(
      () => new Promise(() => undefined)
    );
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    fireEvent.press(screen.getByTestId('settings-export'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-clear-all').props.accessibilityState.disabled).toBe(true)
    );
    expect(
      screen.getByTestId('settings-automatic-backups').props.accessibilityState.disabled
    ).toBe(true);
    fireEvent.press(screen.getByTestId('settings-clear-all'));
    expect(screen.queryByText('Clear All Data')).toBeNull();
    expect(clear).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('refreshes the in-app copy status inside the sheet after a destination failure while keeping the confirmed date', async () => {
    const state = setupBackups({
      copies: [],
      settings: { lastConfirmedBackupTime: new Date(2026, 11, 3).getTime() },
    });
    const initialCopies = state.getCopies.mock.calls.length;
    jest.spyOn(BackupService, 'saveBackupToDestination').mockImplementation(async () => {
      state.setCopies([copy()]);
      return {
        status: 'error',
        message: 'Couldn’t save the backup file. Try again.',
      };
    });
    const screen = render(<Root />);
    await screen.findByText('Last backup file saved: Dec 3, 2026');
    await waitFor(() => expect(state.getCopies).toHaveBeenCalledTimes(initialCopies + 1));

    fireEvent.press(screen.getByTestId('settings-export'));
    expect(await screen.findByText('Couldn’t save your backup')).toBeTruthy();
    expect(
      screen.getByText('Your entries are still available in PrivateCycle. Please try again.')
    ).toBeTruthy();
    expect(screen.getByText('Last backup file saved: Dec 3, 2026')).toBeTruthy();
    expect(screen.queryByText(/Last copy in this app/)).toBeNull();
    expect(NotificationService.syncSchedule).toHaveBeenCalled();
    expect(screen.queryByTestId('settings-backup-feedback')).toBeNull();

    fireEvent.press(screen.getByTestId('dialog-button-cancel'));
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull());
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    const sheet = await screen.findByTestId('auto-backup-sheet');
    await waitFor(() =>
      expect(within(sheet).getByText('Last copy in this app: Today at 9:30 AM')).toBeTruthy()
    );
  });

  it('keeps accessible action names for Save and Restore through busy, cancel and completion', async () => {
    setupBackups();
    let resolveSave!: (value: any) => void;
    let resolvePreview!: (value: any) => void;
    jest.spyOn(BackupService, 'saveBackupToDestination').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    jest.spyOn(BackupService, 'previewBackupImport').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve;
        })
    );
    const screen = render(<Root />);
    await screen.findByTestId('settings-backup-card');

    expect(screen.getByTestId('settings-export').props.accessibilityLabel).toBe(
      'Save a backup file'
    );
    expect(screen.getByTestId('settings-import').props.accessibilityLabel).toBe(
      'Restore from a file'
    );

    fireEvent.press(screen.getByTestId('settings-export'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-export').props.accessibilityState.busy).toBe(true)
    );
    expect(screen.getByTestId('settings-export').props.accessibilityLabel).toBe(
      'Save a backup file'
    );
    await act(async () => {
      resolveSave({ status: 'cancelled' });
    });
    await waitFor(() =>
      expect(screen.getByTestId('settings-export').props.accessibilityState.busy).toBe(false)
    );
    expect(screen.getByTestId('settings-export').props.accessibilityLabel).toBe(
      'Save a backup file'
    );

    fireEvent.press(screen.getByTestId('settings-import'));
    await waitFor(() =>
      expect(screen.getByTestId('settings-import').props.accessibilityState.busy).toBe(true)
    );
    expect(screen.getByTestId('settings-import').props.accessibilityLabel).toBe(
      'Restore from a file'
    );
    await act(async () => {
      resolvePreview({ status: 'cancelled' });
    });
    await waitFor(() =>
      expect(screen.getByTestId('settings-import').props.accessibilityState.busy).toBe(false)
    );
    expect(screen.getByTestId('settings-import').props.accessibilityLabel).toBe(
      'Restore from a file'
    );
  });

  it('keeps a foreground save timestamp when the frequency dialog starts with older settings', async () => {
    const confirmed = new Date(2026, 10, 20, 9).getTime();
    const preferences: BackupSettings = {
      autoBackupEnabled: true,
      autoBackupFrequency: 'weekly',
      keepLocalBackups: 5,
      lastBackupTime: new Date(2026, 11, 6).getTime(),
      lastConfirmedBackupTime: confirmed,
    };
    const saved = new Date(2026, 11, 8, 12);
    await BackupService.saveBackupSettings(preferences);
    jest.spyOn(BackupService, 'getLocalBackups').mockResolvedValue([]);
    const screen = render(<Root />);
    await screen.findByTestId('settings-automatic-backups');
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    await screen.findByTestId('auto-backup-sheet');
    fireEvent.press(screen.getByTestId('settings-backup-frequency'));
    await screen.findByText('How often?', { includeHiddenElements: true });

    await BackupService.saveBackupSettings({ ...preferences, lastBackupTime: saved.getTime() });
    fireEvent.press(screen.getByTestId('dialog-button-daily', { includeHiddenElements: true }));

    await waitFor(() =>
      expect(
        within(screen.getByTestId('settings-backup-frequency')).getByText('Daily', {
          includeHiddenElements: true,
        })
      ).toBeTruthy()
    );
    const stored = await BackupService.getBackupSettings();
    expect(stored.autoBackupFrequency).toBe('daily');
    expect(stored.lastBackupTime).toBe(saved.getTime());
    expect(stored.lastConfirmedBackupTime).toBe(confirmed);
    expect(stored.autoBackupEnabled).toBe(true);
  });

  it('keeps one foreground auto-backup check and refreshes the open Settings summary', async () => {
    let change!: (state: AppStateStatus) => void;
    const subscribe = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
      change = fn as typeof change;
      return { remove: jest.fn() };
    });
    const state = setupBackups({ copies: [] });
    const auto = jest.spyOn(BackupService, 'performAutoBackup').mockResolvedValue(true);
    const screen = render(<Root autoBackup />);
    await screen.findByTestId('settings-automatic-backups');
    await waitFor(() => expect(state.getCopies).toHaveBeenCalled());
    expect(screen.getByText('Keep a copy inside PrivateCycle.')).toBeTruthy();
    expect(subscribe).toHaveBeenCalledTimes(1);

    state.setCopies([copy()]);
    await act(async () => {
      change('background');
      change('active');
      change('active');
    });

    expect(auto).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Keep a copy inside PrivateCycle.')).toBeTruthy();
    expect(screen.queryByText(/Last copy in this app/)).toBeNull();
    fireEvent.press(screen.getByTestId('settings-automatic-backups'));
    const sheet = await screen.findByTestId('auto-backup-sheet');
    await waitFor(() =>
      expect(within(sheet).getByText('Last copy in this app: Today at 9:30 AM')).toBeTruthy()
    );
  });
});
