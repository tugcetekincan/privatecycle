import React from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SettingsTab from '@/app/(tabs)/settings';
import { ThemeProvider } from '@/hooks/useTheme';
import { useAutoBackup } from '@/hooks/useAutoBackup';
import { BackupService } from '@/services/BackupService';

jest.setTimeout(15000);

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@/services/NotificationService', () => ({
  NotificationService: { syncSchedule: jest.fn() },
}));

function Root() {
  useAutoBackup();
  return <ThemeProvider><SettingsTab /></ThemeProvider>;
}

describe('Settings local backups (native)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  afterEach(() => { jest.restoreAllMocks(); });

  it('keeps a foreground save’s timestamp when the frequency dialog starts with older settings', async () => {
    const preferences = {
      autoBackupEnabled: true, autoBackupFrequency: 'weekly' as const, keepLocalBackups: 5,
    };
    const saved = new Date(2026, 11, 8, 12);
    await BackupService.saveBackupSettings({ ...preferences, lastBackupTime: new Date(2026, 11, 6).getTime() });
    const screen = render(<Root />);
    fireEvent.press(await screen.findByTestId('settings-backup-frequency'));
    await BackupService.saveBackupSettings({ ...preferences, lastBackupTime: saved.getTime() });
    fireEvent.press(screen.getByTestId('dialog-button-daily'));
    expect(await screen.findByText('Currently: daily')).toBeTruthy();
    expect(screen.getByText(new Date(2026, 11, 9).toLocaleDateString())).toBeTruthy();
    expect((await BackupService.getBackupSettings()).lastBackupTime).toBe(saved.getTime());
  });

  it('runs one foreground check and refreshes the open Settings tab after the save', async () => {
    let change!: (state: AppStateStatus) => void;
    const subscribe = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, fn) => {
      change = fn as typeof change;
      return { remove: jest.fn() };
    });
    const auto = jest.spyOn(BackupService, 'performAutoBackup').mockResolvedValue(true);
    const stats = jest.spyOn(BackupService, 'getBackupStats')
      .mockResolvedValueOnce({ totalBackups: 0, totalSize: 0, lastBackup: null, nextAutoBackup: null })
      .mockResolvedValue({ totalBackups: 1, totalSize: 512, lastBackup: new Date(), nextAutoBackup: null });
    const screen = render(<Root />);
    await waitFor(() => expect(stats).toHaveBeenCalledTimes(1));
    expect(screen.getByText('None')).toBeTruthy();
    expect(subscribe).toHaveBeenCalledTimes(1);
    await act(async () => {
      change('background');
      change('active');
      change('active');
    });
    expect(auto).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Available')).toBeTruthy();
    expect(screen.getByText('512 B')).toBeTruthy();
  });

  it('confirms the newest file at press time and deletes only that file even after a newer save', async () => {
    const original = { name: 'first.json', path: 'file:///first.json', date: new Date(2026, 11, 6), size: 512 };
    const newer = { name: 'new.json', path: 'file:///new.json', date: new Date(2026, 11, 7), size: 512 };
    jest.spyOn(BackupService, 'getBackupStats').mockResolvedValue({
      totalBackups: 1, totalSize: 512, lastBackup: original.date, nextAutoBackup: null,
    });
    const files = jest.spyOn(BackupService, 'getLocalBackups').mockResolvedValue([original]);
    const remove = jest.spyOn(BackupService, 'deleteBackup').mockResolvedValue();
    const screen = render(<Root />);
    await screen.findByText('Available');
    expect(files).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('settings-delete-backup'));
    expect(await screen.findByTestId('dialog-message')).toHaveTextContent(/first\.json/);
    expect(remove).not.toHaveBeenCalled();
    files.mockResolvedValue([newer, original]);
    fireEvent.press(screen.getByTestId('dialog-button-delete'));
    await screen.findByText('Backup deleted successfully.');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(original.path);
  });
});
