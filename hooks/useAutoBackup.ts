import { useEffect } from 'react';
import { AppState } from 'react-native';
import { BackupService } from '@/services/BackupService';
import { NotificationService } from '@/services/NotificationService';

const listeners = new Set<() => void>();

// The root owns foreground checks. A focused Settings screen only needs to
// know when a new file is ready, not when the app first becomes active.
export function onAutoBackupSaved(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function triggerAutoBackup(): Promise<boolean> {
  try {
    const saved = await BackupService.performAutoBackup();
    if (saved) listeners.forEach(listener => listener());
    void NotificationService.syncSchedule();
    return saved;
  } catch (error) {
    console.error('Auto backup failed:', error);
    return false;
  }
}

export const useAutoBackup = () => {
  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', next => {
      const resumed = (previous === 'inactive' || previous === 'background') && next === 'active';
      previous = next;
      if (resumed) void triggerAutoBackup();
    });
    return () => subscription.remove();
  }, []);

  return { triggerAutoBackup };
};
