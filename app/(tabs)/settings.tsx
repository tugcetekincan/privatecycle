import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Platform,
  useWindowDimensions,
} from 'react-native';

import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Settings as SettingsIcon,
  Bell,
  Moon,
  Shield,
  CircleHelp as HelpCircle,
  Trash2,
  Download,
  History,
  Clock,
  RefreshCw,
  Database,
  ChevronRight,
  Check,
  FileText,
  Folder,
} from 'lucide-react-native';
import { BackupService, BackupSettings, BackupFilePreview } from '@/services/BackupService';
import { LocalBackup } from '@/services/LocalBackupFiles';
import {
  AUTOMATIC_BACKUP_SUBTITLE,
  backupCopyStatus,
  backupFrequencyLabel,
  formatBackupCopyTime,
  formatBackupFileDate,
  formatTrackedDays,
} from '@/services/BackupPresentation';
import { NotificationService } from '@/services/NotificationService';
import { OnboardingService } from '@/services/OnboardingService';
import { PrivateAccessService } from '@/services/PrivateAccessService';
import { seedDemoData, resetDemoData } from '@/services/DevSeedService';
import { useTheme } from '@/hooks/useTheme';
import { onAutoBackupSaved } from '@/hooks/useAutoBackup';
import { useDialog } from '@/hooks/useDialog';
import { useNotificationSettings } from '@/hooks/useNotificationSettings';
import ScreenHeader from '@/components/ui/ScreenHeader';
import SectionHeader from '@/components/ui/SectionHeader';
import { Card } from '@/components/ui/Card';
import SettingsRow from '@/components/ui/SettingsRow';
import ScreenFade from '@/components/ui/ScreenFade';
import PrimaryButton from '@/components/ui/PrimaryButton';
import Sheet from '@/components/ui/Sheet';
import BackupIllustration from '@/components/settings/BackupIllustration';
import { floatingShadow, radii, spacing, typography } from '@/design/tokens';

export default function SettingsTab() {
  const { theme, toggleTheme, isDark } = useTheme();
  const router = useRouter();
  const {
    settings: notificationSettings,
    loading: notificationSettingsLoading,
    refresh: refreshNotifications,
  } = useNotificationSettings();
  const {
    showSuccess,
    showError,
    showInfo,
    showConfirm,
    showChoice,
    showDialog,
    hideDialog,
    dialogVisible,
    DialogComponent,
  } = useDialog();
  const isWeb = Platform.OS === 'web';
  const { height: windowHeight } = useWindowDimensions();
  const compactAutoSheet = windowHeight >= 640;
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({
    autoBackupEnabled: false,
    autoBackupFrequency: 'weekly',
    keepLocalBackups: 5,
    lastBackupTime: null,
    lastConfirmedBackupTime: null,
  });
  const [latestBackup, setLatestBackup] = useState<LocalBackup | null>(null);
  const [backupAction, setBackupAction] = useState<'save' | 'restore' | null>(null);
  const [autoSheetVisible, setAutoSheetVisible] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);
  const [deletingBackup, setDeletingBackup] = useState(false);
  const [pendingDialogSave, setPendingDialogSave] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'download' | null>(null);

  const mountedRef = useRef(true);
  const focusedRef = useRef(true);
  const backupActionRef = useRef(false);
  const restoreInFlightRef = useRef(false);
  const prefBusyRef = useRef(false);
  const deleteBusyRef = useRef(false);
  const clearingDataRef = useRef(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackSeqRef = useRef(0);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, []);

  const clearSaveFeedback = useCallback(() => {
    feedbackSeqRef.current += 1;
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setSaveFeedback(null);
  }, []);

  const showSaveFeedback = useCallback((kind: 'saved' | 'download') => {
    if (!mountedRef.current || !focusedRef.current) return;
    const seq = ++feedbackSeqRef.current;
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setSaveFeedback(kind);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      if (mountedRef.current && feedbackSeqRef.current === seq) setSaveFeedback(null);
    }, 8000);
  }, []);

  const loadBackupData = useCallback(async () => {
    if (isWeb) return;
    const seq = ++loadSeqRef.current;
    try {
      const [settings, backups] = await Promise.all([
        BackupService.getBackupSettings(),
        BackupService.getLocalBackups(),
      ]);
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setBackupSettings(settings);
      setLatestBackup(backups[0] ?? null);
    } catch {
      console.error('Error loading backup data');
    }
  }, [isWeb]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void refreshNotifications();
      void loadBackupData();
      const unsubscribe = !isWeb ? onAutoBackupSaved(loadBackupData) : undefined;
      return () => {
        focusedRef.current = false;
        clearSaveFeedback();
        unsubscribe?.();
      };
    }, [refreshNotifications, loadBackupData, clearSaveFeedback, isWeb])
  );

  const activeNotificationCount = [
    notificationSettings.periodReminder,
    notificationSettings.lateCheckIn,
    notificationSettings.fertileWindow,
    notificationSettings.phaseTips,
    notificationSettings.loggingReminder,
    notificationSettings.backupReminder,
    notificationSettings.weeklySummary,
  ].filter(Boolean).length;

  const notificationSummary = notificationSettingsLoading
    ? 'Loading…'
    : isWeb
      ? 'Available in the Android and iOS app'
      : !notificationSettings.configured
        ? 'Set up reminders, privacy and tone'
        : notificationSettings.enabled
          ? `${activeNotificationCount} reminder${
              activeNotificationCount === 1 ? '' : 's'
            } on`
          : 'Off';

  const copySubtitle = AUTOMATIC_BACKUP_SUBTITLE;
  const sheetCopySubtitle = backupCopyStatus(latestBackup?.date ?? null);
  const confirmedBackupTime =
    typeof backupSettings.lastConfirmedBackupTime === 'number' &&
    Number.isFinite(backupSettings.lastConfirmedBackupTime) &&
    backupSettings.lastConfirmedBackupTime > 0
      ? backupSettings.lastConfirmedBackupTime
      : null;
  const frequencyLabel = backupFrequencyLabel(
    backupSettings.autoBackupEnabled,
    backupSettings.autoBackupFrequency
  );
  const sheetFrequencyLabel = backupFrequencyLabel(
    true,
    backupSettings.autoBackupFrequency
  );

  const showInlineAlert = (
    type: 'info' | 'success' | 'error',
    title: string,
    message: string
  ) => {
    showDialog({
      inline: true,
      type,
      title,
      message,
      buttons: [{ text: 'OK', style: 'primary' }],
    });
  };

  const showSaveFailureDialog = useCallback(() => {
    showDialog({
      title: 'Couldn’t save your backup',
      message: 'Your entries are still available in PrivateCycle. Please try again.',
      type: 'error',
      buttons: [
        {
          text: 'Try again',
          style: 'primary',
          onPress: () => {
            if (
              backupActionRef.current ||
              restoreInFlightRef.current ||
              clearingDataRef.current
            ) {
              return;
            }
            setPendingDialogSave(true);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    });
  }, [showDialog]);

  const updateBackupSettings = async (
    changes: Partial<Pick<BackupSettings, 'autoBackupEnabled' | 'autoBackupFrequency'>>
  ): Promise<boolean> => {
    if (prefBusyRef.current) return false;
    prefBusyRef.current = true;
    setPrefSaving(true);
    try {
      await BackupService.updateBackupPreferences(changes);
      await loadBackupData();
      return true;
    } catch {
      if (mountedRef.current) {
        showInlineAlert('error', 'Couldn’t update backups', 'Please try again.');
      }
      return false;
    } finally {
      prefBusyRef.current = false;
      if (mountedRef.current) setPrefSaving(false);
    }
  };

  const backupOperationBusy = () =>
    backupActionRef.current || restoreInFlightRef.current || clearingDataRef.current;

  const hasBusyBackupWork = () =>
    backupOperationBusy() || prefBusyRef.current || deleteBusyRef.current;

  const saveBackupFile = useCallback(async () => {
    if (backupOperationBusy()) return;
    backupActionRef.current = true;
    setBackupAction('save');
    clearSaveFeedback();
    try {
      const result = await BackupService.saveBackupToDestination();
      if (result.status === 'cancelled') return;
      if (result.status === 'error') {
        if (!isWeb) {
          if (mountedRef.current) await loadBackupData();
          void NotificationService.syncSchedule();
        }
        if (mountedRef.current) showSaveFailureDialog();
        return;
      }
      if (!isWeb && mountedRef.current) await loadBackupData();
      void NotificationService.syncSchedule();
      showSaveFeedback(result.destination === 'download' ? 'download' : 'saved');
    } catch {
      if (!isWeb) {
        if (mountedRef.current) await loadBackupData();
        void NotificationService.syncSchedule();
      }
      if (mountedRef.current) showSaveFailureDialog();
    } finally {
      backupActionRef.current = false;
      if (mountedRef.current) setBackupAction(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    clearSaveFeedback,
    isWeb,
    loadBackupData,
    showSaveFailureDialog,
    showSaveFeedback,
  ]);

  useEffect(() => {
    if (!pendingDialogSave || dialogVisible) return;
    if (!mountedRef.current) {
      setPendingDialogSave(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (Platform.OS === 'ios') {
      // Let the native dialog modal finish dismissing before presenting the
      // system folder picker on top of the Settings screen.
      timer = setTimeout(() => {
        timer = null;
        if (!mountedRef.current) return;
        setPendingDialogSave(false);
        void saveBackupFile();
      }, 350);
    } else {
      setPendingDialogSave(false);
      void saveBackupFile();
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [pendingDialogSave, dialogVisible, saveBackupFile]);

  const confirmRestore = async (preview: BackupFilePreview) => {
    if (restoreInFlightRef.current || clearingDataRef.current) return;
    restoreInFlightRef.current = true;
    setBackupAction('restore');
    try {
      await BackupService.restoreFromBackup(preview.backupData);
      try {
        await OnboardingService.markComplete('import');
      } catch {
        console.error('Error completing onboarding after import');
      }
      if (!isWeb) await loadBackupData();
      void NotificationService.syncSchedule();
      if (mountedRef.current) {
        showSuccess(
          'Backup restored',
          `Restored ${formatTrackedDays(preview.trackedDays)}.`
        );
      }
    } catch {
      if (mountedRef.current) {
        showError('Restore failed', 'Your data was not changed. Please try again.');
      }
    } finally {
      restoreInFlightRef.current = false;
      if (mountedRef.current) setBackupAction(null);
    }
  };

  const showRestorePreview = (preview: BackupFilePreview) => {
    const privateCopy = preview.hasPrivateSection
      ? 'Your private calendar will be replaced by this backup.'
      : 'Your private calendar won’t change.';
    showDialog({
      title: 'Restore this backup?',
      type: 'warning',
      children: (
        <View testID="settings-restore-preview" style={styles.restorePreview}>
          <View style={styles.restorePreviewMetaRow}>
            <FileText size={16} color={theme.colors.primary} />
            <Text
              testID="settings-restore-preview-meta"
              style={[typography.rowTitle, styles.restorePreviewMeta, { color: theme.colors.text }]}>
              {formatBackupFileDate(preview.timestamp)} · {formatTrackedDays(preview.trackedDays)}
            </Text>
          </View>
          <Text
            testID="settings-restore-preview-loss"
            style={[typography.body, { color: theme.colors.text }]}>
            This replaces your cycle history. You’ll lose any changes you made after this backup.
          </Text>
          <Text
            testID="settings-restore-preview-private"
            style={[typography.body, { color: theme.colors.textSecondary }]}>
            {privateCopy}
          </Text>
        </View>
      ),
      buttons: [
        {
          text: 'Replace cycle history',
          style: 'destructive',
          onPress: () => {
            void confirmRestore(preview);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    });
  };

  const restoreFromFile = async () => {
    if (backupOperationBusy()) return;
    backupActionRef.current = true;
    setBackupAction('restore');
    clearSaveFeedback();
    try {
      const result = await BackupService.previewBackupImport();
      if (result.status === 'cancelled') return;
      if (result.status === 'error') {
        if (mountedRef.current) showError('Couldn’t restore backup', result.message);
        return;
      }
      if (!mountedRef.current) return;
      showRestorePreview(result.preview);
    } catch {
      if (mountedRef.current) showError('Couldn’t restore backup', 'Please try again.');
    } finally {
      backupActionRef.current = false;
      if (mountedRef.current) setBackupAction(null);
    }
  };

  const openAutomaticBackups = () => {
    if (isWeb || hasBusyBackupWork() || pendingDialogSave) return;
    setAutoSheetVisible(true);
    void loadBackupData();
  };

  const closeAutomaticBackups = () => {
    if (prefSaving || deletingBackup) return;
    if (dialogVisible) {
      hideDialog();
      return;
    }
    setAutoSheetVisible(false);
  };

  const chooseBackupFrequency = async (
    frequency: BackupSettings['autoBackupFrequency']
  ) => {
    await updateBackupSettings({ autoBackupFrequency: frequency });
  };

  const openFrequencyChoice = () => {
    if (prefSaving || deletingBackup) return;
    showDialog({
      inline: true,
      type: 'info',
      title: 'How often?',
      message: 'Choose how often PrivateCycle makes an in-app backup.',
      buttons: [
        {
          text: 'Daily',
          style: backupSettings.autoBackupFrequency === 'daily' ? 'primary' : 'default',
          onPress: () => {
            void chooseBackupFrequency('daily');
          },
        },
        {
          text: 'Weekly',
          style: backupSettings.autoBackupFrequency === 'weekly' ? 'primary' : 'default',
          onPress: () => {
            void chooseBackupFrequency('weekly');
          },
        },
        {
          text: 'Monthly',
          style: backupSettings.autoBackupFrequency === 'monthly' ? 'primary' : 'default',
          onPress: () => {
            void chooseBackupFrequency('monthly');
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    });
  };

  const confirmDeleteLatest = async (target: LocalBackup) => {
    if (deleteBusyRef.current) return;
    deleteBusyRef.current = true;
    setDeletingBackup(true);
    try {
      await BackupService.deleteBackup(target.path);
      await loadBackupData();
      if (mountedRef.current) {
        showInlineAlert('success', 'In-app copy deleted', 'Other files were kept.');
      }
    } catch {
      if (mountedRef.current) {
        showInlineAlert('error', 'Couldn’t delete backup', 'Please try again.');
      }
    } finally {
      deleteBusyRef.current = false;
      if (mountedRef.current) setDeletingBackup(false);
    }
  };

  const requestDeleteLatest = () => {
    if (prefSaving || deletingBackup || deleteBusyRef.current || dialogVisible) return;
    const target = latestBackup;
    if (!target) {
      showInlineAlert('info', 'No in-app copy', 'There isn’t an in-app backup copy to delete.');
      return;
    }
    showDialog({
      inline: true,
      type: 'confirm',
      title: 'Delete latest in-app copy?',
      message: `This deletes only the in-app copy from ${formatBackupCopyTime(target.date)}. Other files are kept.`,
      buttons: [
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void confirmDeleteLatest(target);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    });
  };

  const performClearAll = async () => {
    if (hasBusyBackupWork() || clearingDataRef.current) return;
    clearingDataRef.current = true;
    setClearingData(true);
    try {
      await BackupService.clearAllData();
      await PrivateAccessService.reset();
      await OnboardingService.reset();
      await loadBackupData();
      void NotificationService.syncSchedule();
      if (mountedRef.current) {
        showSuccess('Success', 'All data, private activity, and in-app backup copies have been cleared.');
      }
    } catch {
      if (mountedRef.current) showError('Error', 'Failed to clear all data');
    } finally {
      clearingDataRef.current = false;
      if (mountedRef.current) setClearingData(false);
    }
  };

  const queueSaveBeforeClear = () => {
    if (hasBusyBackupWork() || pendingDialogSave || clearingDataRef.current) return;
    // The choice never clears anything itself: it dismisses the dialog and
    // starts the same destination save flow; cancel/failure leaves data intact.
    setPendingDialogSave(true);
  };

  const clearAllData = () => {
    if (hasBusyBackupWork() || pendingDialogSave) return;
    showChoice(
      'Clear All Data',
      'Are you sure you want to delete all your tracking data, private calendar entries, and in-app backup copies? This action cannot be undone.\n\nPrivate entries are included in a saved backup file only if you enabled "Include in backups" inside the private calendar.\n\nConsider saving a backup first.',
      [
        {
          text: 'Save a backup first',
          onPress: queueSaveBeforeClear,
        },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: () => {
            void performClearAll();
          },
        },
      ],
      true
    );
  };

  const showAbout = () => {
    const version = Constants.expoConfig?.version ?? 'unknown';
    showInfo(
      'About PrivateCycle',
      `A simple and private period tracking app to help you monitor your menstrual cycle, symptoms, and overall health patterns.\n\nVersion ${version}`
    );
  };

  const showHelp = () => {
    showInfo(
      'Help',
      '• Use the Calendar tab to log period, symptoms, and mood\n• View cycle, symptom and mood trends in Overview\n• Read personalized patterns and phase tips in Insights\n• All data is stored locally on your device\n• Save a backup file somewhere outside PrivateCycle; automatic copies stay inside the app'
    );
  };

  // --- Developer helpers (__DEV__ only) ---

  const performLoadDemoData = async () => {
    try {
      const result = await seedDemoData({ force: true });
      await loadBackupData();
      void NotificationService.syncSchedule();
      showSuccess('Demo Data Loaded', `${result.days} days of sample data were generated.`);
    } catch (error) {
      console.error('Error loading demo data:', error);
      showError('Error', 'Failed to load demo data');
    }
  };

  const loadDemoData = () => {
    showConfirm(
      'Load Demo Data',
      'This replaces all current tracking data, including private calendar entries. Continue?',
      performLoadDemoData,
      undefined,
      'Load',
      'Cancel',
      true
    );
  };

  const confirmResetDemoData = () => {
    showConfirm(
      'Reset Demo Data',
      'This deletes all tracking data and private calendar entries (backups and the private PIN are kept). Continue?',
      async () => {
        try {
          await resetDemoData();
          await loadBackupData();
          void NotificationService.syncSchedule();
          showSuccess('Data Reset', 'All tracking data and private activity have been deleted.');
        } catch (error) {
          console.error('Error resetting demo data:', error);
          showError('Error', 'Failed to reset data');
        }
      },
      undefined,
      'Reset',
      'Cancel',
      true
    );
  };

  const styles = createStyles(theme);

  return (
    <View style={styles.container}>
      <ScreenFade>
        <ScrollView style={styles.scrollView}>
          <ScreenHeader
            title="Settings"
            subtitle="Your preferences and your data"
            icon={<SettingsIcon size={21} color={theme.colors.primary} />}
          />

          <SectionHeader title="APP SETTINGS" dotColor={theme.colors.primary} />
          <Card style={styles.sectionCard} padding={16}>
            <SettingsRow
              testID="settings-notifications"
              icon={<Bell size={19} color={theme.colors.textSecondary} />}
              tone="primary"
              title="Notifications"
              subtitle={notificationSummary}
              onPress={() => router.push('/notifications')}
              right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
            />
            <SettingsRow
              last
              icon={<Moon size={19} color={theme.colors.textSecondary} />}
              title="Dark mode"
              subtitle="Switch to the dark theme"
              right={
                <Switch
              {...({ activeThumbColor: theme.colors.white } as any)}
                  testID="settings-darkmode-switch"
                  accessibilityLabel="Dark mode"
                  value={isDark}
                  onValueChange={toggleTheme}
                  trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                  thumbColor={theme.colors.white}
                />
              }
            />
          </Card>

          <SectionHeader title="PRIVACY" dotColor={theme.colors.teal} />
          <Card style={styles.sectionCard} padding={16}>
            <SettingsRow
              last
              testID="settings-private-calendar"
              icon={<Shield size={19} color={theme.colors.textSecondary} />}
              tone="teal"
              title="Private calendar"
              subtitle="PIN-protected personal log"
              onPress={() => router.push('/private')}
              right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
            />
          </Card>

          <SectionHeader title="SUPPORT" dotColor={theme.colors.success} />
          <Card style={styles.sectionCard} padding={16}>
            <SettingsRow
              testID="settings-help"
              icon={<HelpCircle size={19} color={theme.colors.textSecondary} />}
              tone="success"
              title="Help & FAQ"
              onPress={showHelp}
              right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
            />
            <SettingsRow
              last
              testID="settings-about"
              icon={<SettingsIcon size={19} color={theme.colors.textSecondary} />}
              title="About"
              onPress={showAbout}
              right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
            />
          </Card>

          <SectionHeader title="BACKUP & RESTORE" />
          <Card style={styles.sectionCard} padding={18} testID="settings-backup-card">
            <View style={styles.backupHeader}>
              <View style={styles.backupHeaderCopy}>
                <Text
                  accessibilityRole="header"
                  style={[styles.backupTitle, { color: theme.colors.text }]}>
                  Your cycle history
                </Text>
                <Text style={[typography.body, styles.backupCaption, { color: theme.colors.textSecondary }]}>
                  Save your latest entries in a file you can use on another phone.
                </Text>
              </View>
              <BackupIllustration />
            </View>

            {!isWeb && confirmedBackupTime !== null && (
              <View testID="settings-last-backup-saved" style={styles.lastBackupRow}>
                <Folder size={16} color={theme.colors.textSecondary} />
                <Text style={[typography.rowTitle, styles.lastBackupText, { color: theme.colors.text }]}>
                  Last backup file saved: {formatBackupFileDate(confirmedBackupTime)}
                </Text>
              </View>
            )}

            <PrimaryButton
              testID="settings-export"
              title="Save a backup file"
              onPress={() => {
                void saveBackupFile();
              }}
              loading={backupAction === 'save' || pendingDialogSave}
              disabled={backupAction === 'restore' || clearingData}
              icon={<Download size={17} color={theme.colors.onPrimary} />}
              style={styles.backupPrimaryButton}
            />
            <PrimaryButton
              testID="settings-import"
              title="Restore from a file"
              variant="secondary"
              onPress={() => {
                void restoreFromFile();
              }}
              loading={backupAction === 'restore'}
              disabled={backupAction === 'save' || pendingDialogSave || clearingData}
              icon={<History size={17} color={theme.colors.primary} />}
              style={styles.backupSecondaryButton}
            />
          </Card>

          {!isWeb && (
            <Card style={styles.autoBackupCard} padding={16} testID="settings-automatic-backups-card">
              <SettingsRow
                testID="settings-automatic-backups"
                icon={<RefreshCw size={19} color={theme.colors.textSecondary} />}
                title="Automatic backups"
                subtitle={copySubtitle}
                subtitleColor={theme.colors.textSecondary}
                disabled={backupAction !== null || pendingDialogSave || clearingData}
                onPress={openAutomaticBackups}
                right={
                  <View style={styles.autoBackupTrailing}>
                    <Text style={[typography.body, { color: theme.colors.textSecondary }]}>
                      {frequencyLabel}
                    </Text>
                    <ChevronRight size={16} color={theme.colors.textSecondary} />
                  </View>
                }
                last
              />
            </Card>
          )}

          <View testID="settings-backup-privacy" style={styles.backupPrivacyNote}>
            <View style={styles.backupPrivacyIcon}>
              <Shield size={16} color={theme.colors.primary} />
            </View>
            <Text style={[styles.backupPrivacyText, { color: theme.colors.textSecondary }]}>
              Your backup file has no password. Save it somewhere only you can access.
            </Text>
          </View>

          {__DEV__ && (
            <>
              <SectionHeader title="DEVELOPER" dotColor={theme.colors.warning} />
              <Card style={styles.sectionCard} padding={16}>
                <SettingsRow
                  testID="settings-dev-seed"
                  icon={<Database size={19} color={theme.colors.textSecondary} />}
                  tone="primary"
                  title="Load demo data"
                  subtitle="Replace the database with deterministic sample data"
                  onPress={loadDemoData}
                  right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
                />
                <SettingsRow
                  last
                  testID="settings-dev-reset"
                  icon={<RefreshCw size={19} color={theme.colors.error} />}
                  title="Reset demo data"
                  titleColor={theme.colors.error}
                  onPress={confirmResetDemoData}
                  right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
                />
              </Card>
            </>
          )}

          <SectionHeader title="DATA MANAGEMENT" dotColor={theme.colors.error} />
          <Card style={styles.sectionCard} padding={16}>
            <SettingsRow
              last
              testID="settings-clear-all"
              icon={<Trash2 size={19} color={theme.colors.error} />}
              title="Clear all data"
              titleColor={theme.colors.error}
              subtitle="Delete cycle data, private activity and in-app copies"
              disabled={backupAction !== null || pendingDialogSave || clearingData}
              onPress={clearAllData}
              right={<ChevronRight size={16} color={theme.colors.textSecondary} />}
            />
          </Card>

          <View style={styles.privacyNote}>
            <View style={{ marginTop: 2 }}>
              <Shield size={16} color={theme.colors.primary} />
            </View>
            <View style={styles.privacyCopy}>
              <Text style={styles.privacyText}>
                Everything stays on this device. No account, no cloud — private entries are
                PIN-locked and only included in backups if you opt in.
              </Text>
            </View>
          </View>
        </ScrollView>
      </ScreenFade>

      {/* Non-blocking backup confirmation sits above the tab bar. */}
      {saveFeedback && (
        <View pointerEvents="none" style={styles.feedbackWrap}>
          <View
            testID="settings-backup-feedback"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.feedbackCard}>
            <View
              testID="settings-backup-feedback-icon"
              style={[
                styles.feedbackIcon,
                {
                  backgroundColor:
                    saveFeedback === 'download'
                      ? theme.colors.cardDeep
                      : theme.colors.successSoft,
                },
              ]}>
              {saveFeedback === 'download' ? (
                <Download size={17} color={theme.colors.textSecondary} />
              ) : (
                <Check size={17} color={theme.colors.successText} />
              )}
            </View>
            <View style={styles.feedbackCopy}>
              <Text
                testID="settings-backup-feedback-title"
                style={[typography.rowTitle, { color: theme.colors.text }]}>
                {saveFeedback === 'download' ? 'Download started' : 'Backup file saved'}
              </Text>
              <Text
                testID="settings-backup-feedback-detail"
                style={[
                  typography.caption,
                  styles.feedbackDetail,
                  { color: theme.colors.textSecondary },
                ]}>
                {saveFeedback === 'download'
                  ? 'Check your browser’s downloads for the backup file.'
                  : 'You can use this file to restore your entries.'}
              </Text>
            </View>
          </View>
        </View>
      )}

      {!isWeb && (
        <Sheet
          visible={autoSheetVisible}
          title="Automatic backups"
          subtitle="These copies stay inside PrivateCycle."
          testID="auto-backup-sheet"
          closeTestID="auto-backup-close"
          compact={compactAutoSheet}
          onClose={closeAutomaticBackups}
          busy={prefSaving || deletingBackup}
          dialogOpen={dialogVisible}
          dialog={<DialogComponent inline />}
          footer={
            <PrimaryButton
              testID="auto-backup-done"
              title="Done"
              variant="secondary"
              onPress={closeAutomaticBackups}
              disabled={prefSaving || deletingBackup}
            />
          }>
          <View style={styles.sheetRows}>
            <SettingsRow
              testID="settings-auto-backup-toggle"
              icon={<RefreshCw size={19} color={theme.colors.textSecondary} />}
              title="Back up automatically"
              last
              disabled={prefSaving || deletingBackup}
              right={
                <Switch
                  {...({ activeThumbColor: theme.colors.white } as any)}
                  testID="settings-auto-backup-switch"
                  accessibilityLabel="Back up automatically"
                  value={backupSettings.autoBackupEnabled}
                  disabled={prefSaving || deletingBackup}
                  onValueChange={(value) => {
                    void updateBackupSettings({ autoBackupEnabled: value });
                  }}
                  trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                  thumbColor={theme.colors.white}
                />
              }
            />
          </View>
          <View style={[styles.sheetDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.sheetRows}>
            <SettingsRow
              testID="settings-backup-frequency"
              icon={<Clock size={19} color={theme.colors.textSecondary} />}
              title="How often"
              last
              disabled={prefSaving || deletingBackup}
              onPress={openFrequencyChoice}
              right={
                <View style={styles.sheetFrequencyTrailing}>
                  <Text style={[typography.body, { color: theme.colors.textSecondary }]}>
                    {sheetFrequencyLabel}
                  </Text>
                  <ChevronRight size={16} color={theme.colors.textSecondary} />
                </View>
              }
            />
          </View>
          <View style={[styles.sheetDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.sheetCopy}>
            <Text
              testID="settings-last-in-app-copy"
              style={[typography.rowTitle, { color: theme.colors.text }]}>
              {sheetCopySubtitle}
            </Text>
            <Text style={[typography.body, { color: theme.colors.textSecondary }]}>
              PrivateCycle makes a due backup the next time you open or return to the app. It can’t run in the background.
            </Text>
            <Text style={[typography.body, { color: theme.colors.textSecondary }]}>
              These copies stay in app storage, aren’t encrypted, and you can’t browse them from Files.
            </Text>
            <Text style={[typography.body, { color: theme.colors.textSecondary }]}>
              If you lose your phone or uninstall the app, these copies go with it. Save a backup file somewhere outside the app to keep it safe.
            </Text>
          </View>
          {latestBackup && (
            <View style={[styles.sheetDelete, { borderTopColor: theme.colors.border }]}>
              <SettingsRow
                testID="settings-delete-backup"
                icon={<Trash2 size={19} color={theme.colors.error} />}
                title="Delete latest in-app copy"
                titleColor={theme.colors.error}
                last
                disabled={deletingBackup || prefSaving}
                onPress={requestDeleteLatest}
              />
            </View>
          )}
        </Sheet>
      )}
      <DialogComponent />
    </View>
  );
}

const createStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollView: {
      flex: 1,
    },
    sectionCard: {
      marginHorizontal: 20,
      marginTop: 0,
    },
    backupHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    backupHeaderCopy: {
      flex: 1,
      minWidth: 0,
    },
    backupTitle: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 23,
      lineHeight: 28,
      fontWeight: '500',
      letterSpacing: -0.4,
    },
    backupCaption: {
      marginTop: 6,
    },
    backupPrimaryButton: {
      width: '100%',
      marginTop: spacing.lg,
    },
    backupSecondaryButton: {
      width: '100%',
      marginTop: spacing.md,
    },
    lastBackupRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.lg,
    },
    lastBackupText: {
      flex: 1,
      minWidth: 0,
    },
    autoBackupCard: {
      marginHorizontal: 20,
      marginTop: spacing.md,
    },
    autoBackupTrailing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 0,
    },
    feedbackWrap: {
      position: 'absolute',
      left: spacing.xxl,
      right: spacing.xxl,
      bottom: spacing.base,
      zIndex: 30,
      elevation: 30,
    },
    feedbackCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      backgroundColor: theme.colors.surface,
      borderRadius: radii.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: spacing.lg,
      paddingVertical: 14,
      ...floatingShadow(theme),
    },
    feedbackIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    feedbackCopy: {
      flex: 1,
      minWidth: 0,
    },
    feedbackDetail: {
      marginTop: 2,
      fontSize: 11.5,
      lineHeight: 16,
    },
    backupPrivacyNote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
      marginHorizontal: 22,
      marginTop: spacing.lg,
      marginBottom: spacing.xs,
    },
    backupPrivacyIcon: {
      marginTop: 2,
    },
    backupPrivacyText: {
      flex: 1,
      fontFamily: 'Fraunces_500Medium_Italic',
      fontSize: 12.5,
      lineHeight: 19,
      color: theme.colors.textSecondary,
    },
    restorePreview: {
      gap: spacing.md,
      marginTop: spacing.xs,
    },
    restorePreviewMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    restorePreviewMeta: {
      flex: 1,
      minWidth: 0,
    },
    sheetRows: {
      paddingHorizontal: 22,
    },
    sheetDivider: {
      height: 1,
      marginHorizontal: 22,
    },
    sheetFrequencyTrailing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      flexShrink: 0,
    },
    sheetCopy: {
      paddingHorizontal: 22,
      paddingTop: spacing.lg,
      paddingBottom: spacing.lg,
      gap: spacing.md,
    },
    sheetDelete: {
      borderTopWidth: 1,
      marginHorizontal: 22,
    },
    privacyNote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 9,
      marginHorizontal: 24,
      marginTop: 20,
      marginBottom: 24,
    },
    privacyCopy: {
      flex: 1,
    },
    privacyText: {
      fontFamily: 'Fraunces_500Medium_Italic',
      fontSize: 12,
      lineHeight: 18,
      color: theme.colors.textSecondary,
    },
  });
