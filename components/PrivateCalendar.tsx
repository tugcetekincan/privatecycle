import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Shield,
  Trash2,
  X,
} from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';
import { cardShadow, radii, spacing, typography } from '@/design/tokens';
import ScreenFade from '@/components/ui/ScreenFade';
import Sheet from '@/components/ui/Sheet';
import PrimaryButton from '@/components/ui/PrimaryButton';
import SectionHeader from '@/components/ui/SectionHeader';
import PrivateLockoutPanel from '@/components/PrivateLockoutPanel';
import { usePrivateAccessStatus } from '@/hooks/usePrivateAccessStatus';
import { useDialog } from '@/hooks/useDialog';
import { usePrivateGate } from '@/components/PrivateGate';
import { usePrivateScreenProtection } from '@/hooks/usePrivateScreenProtection';
import { DataService } from '@/services/DataService';
import type { IntimateData, ProtectionMethod } from '@/services/DataService';
import { formatDateKey, isAfterToday, parseDateKey } from '@/services/dateKey';
import { PROTECTION_OPTIONS, summarizeIntimacy } from '@/services/IntimacyService';
import {
  PrivateAccessService,
  PRIVATE_ACCESS_UNAVAILABLE_MESSAGE,
} from '@/services/PrivateAccessService';
import {
  privateEntryDirtyGroups,
  privateEntryValuesFromDraft,
  privateEntryValuesFromStored,
  unsavedChangesMessage,
  unsavedChangesSummary,
} from '@/services/UnsavedChanges';
import type { PrivateEntryValues } from '@/services/UnsavedChanges';
import {
  isValidPin,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
} from '@/services/privateAccess/pin';

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const sanitizePin = (value: string): string =>
  value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);

const formatShortDate = (dateKey: string): string => {
  const date = parseDateKey(dateKey);
  const includeYear = date.getFullYear() !== new Date().getFullYear();
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
};

export default function PrivateCalendar() {
  const { theme } = useTheme();
  const { showError, showInfo, showSuccess, showConfirm, showDialog, hideDialog, dialogVisible, DialogComponent } = useDialog();
  const { lock } = usePrivateGate();
  const router = useRouter();

  usePrivateScreenProtection();

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [data, setData] = useState<IntimateData>({});
  const [loading, setLoading] = useState(true);

  const [modalVisible, setModalVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [activity, setActivity] = useState(false);
  const [protection, setProtection] = useState<ProtectionMethod>('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const privateBaselineRef = useRef<PrivateEntryValues>({
    activity: false,
    protection: '',
    note: '',
  });
  const savingRef = useRef(false);

  const [backupEnabled, setBackupEnabled] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  const [changePinVisible, setChangePinVisible] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinUnavailable, setPinUnavailable] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const pinBusyRef = useRef(false);
  const mountedRef = useRef(true);

  const {
    state: pinAccessStatus,
    refresh: refreshPinAccessStatus,
    announcement: pinAnnouncement,
    readyRef: pinReadyRef,
  } = usePrivateAccessStatus(changePinVisible);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (
      changePinVisible &&
      (pinAccessStatus.phase === 'locked' || pinAccessStatus.phase === 'unavailable')
    ) {
      Keyboard.dismiss();
    }
  }, [changePinVisible, pinAccessStatus.phase]);

  const loadData = useCallback(async () => {
    const next = await DataService.getIntimateData();
    setData(next);
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const next = await DataService.getIntimateData();
        let backup = false;
        try {
          backup = await PrivateAccessService.isBackupEnabled();
        } catch {
          // A preference read failure should not hide the calendar.
        }
        if (!active) return;
        setData(next);
        setBackupEnabled(backup);
      } catch (error) {
        console.error('Error loading private calendar:', error);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const summary = useMemo(() => summarizeIntimacy(data, currentMonth), [data, currentMonth]);
  const styles = createStyles(theme);

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const leadingBlanks = firstDay === 0 ? 6 : firstDay - 1;

  const cells: React.ReactNode[] = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push(<View key={`blank-${i}`} style={styles.dayCell} />);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const dayKey = formatDateKey(date);
    const logged = Boolean(data[dayKey]);
    const isToday = dayKey === formatDateKey(new Date());

    cells.push(
      <TouchableOpacity
        key={dayKey}
        testID={`private-day-${dayKey}`}
        style={styles.dayCell}
        onPress={() => openDay(date)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${date.toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
        })}${logged ? ', activity logged' : ''}`}>
        <View style={[styles.dayInner, logged && styles.loggedDay, isToday && styles.todayCell]}>
          <Text style={[styles.dayText, logged && styles.loggedText, isToday && styles.todayText]}>{day}</Text>
          {logged && (
            <View testID={`private-day-logged-${dayKey}`} style={styles.loggedDot} />
          )}
        </View>
      </TouchableOpacity>
    );
  }

  function navigateMonth(offset: number) {
    setCurrentMonth(new Date(year, month + offset, 1));
  }

  function openDay(date: Date) {
    if (isAfterToday(date)) {
      showInfo('Future date', 'You can only log private activity for today or earlier.');
      return;
    }

    const dayKey = formatDateKey(date);
    const existing = data[dayKey];
    privateBaselineRef.current = privateEntryValuesFromStored(existing);
    setSelectedDate(date);
    setActivity(Boolean(existing));
    setProtection(existing?.protection ?? '');
    setNote(existing?.note ?? '');
    setSaveError('');
    setModalVisible(true);
  }

  const privateDraft = privateEntryValuesFromDraft({ activity, protection, note });
  const privateDirtyGroups = privateEntryDirtyGroups(
    privateDraft,
    privateBaselineRef.current
  );

  function dismissDay() {
    setModalVisible(false);
    setSelectedDate(null);
    setSaveError('');
  }

  function requestCloseDay() {
    if (savingRef.current) return;
    // Android back with the inline guard open behaves like Keep editing.
    if (dialogVisible) {
      hideDialog();
      return;
    }
    if (privateDirtyGroups.length === 0) {
      dismissDay();
      return;
    }

    showDialog({
      inline: true,
      type: 'confirm',
      title: 'Save changes before closing?',
      message: unsavedChangesMessage(privateDirtyGroups),
      buttons: [
        { text: 'Save & close', style: 'primary', onPress: () => { void saveDay(); } },
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard changes', style: 'destructive', onPress: dismissDay },
      ],
    });
  }

  async function saveDay() {
    if (!selectedDate || savingRef.current) return;

    const dateKey = formatDateKey(selectedDate);
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      if (activity) {
        await DataService.saveIntimateDay({
          date: dateKey,
          protection,
          note: note.trim(),
        });
      } else {
        await DataService.deleteIntimateDay(dateKey);
      }
      await loadData();
      dismissDay();
    } catch (error) {
      setSaveError('Could not save this entry. Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function deleteDay() {
    if (!selectedDate || savingRef.current) return;

    const dateKey = formatDateKey(selectedDate);
    showDialog({
      inline: true,
      type: 'confirm',
      title: 'Delete entry',
      message: 'Remove this day from the private calendar?',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (savingRef.current) return;
            savingRef.current = true;
            setSaving(true);
            setSaveError('');
            try {
              await DataService.deleteIntimateDay(dateKey);
              await loadData();
              dismissDay();
            } catch (error) {
              console.error('Error deleting private calendar entry:', error);
              setSaveError('Could not delete this entry. Please try again.');
            } finally {
              savingRef.current = false;
              setSaving(false);
            }
          },
        },
      ],
    });
  }

  async function handleBackupToggle(value: boolean) {
    setBackupBusy(true);
    try {
      await PrivateAccessService.setBackupEnabled(value);
      setBackupEnabled(value);
      if (value) {
        showInfo(
          'Backups include private activity',
          'Exported and automatic backup files will contain this calendar. Store them somewhere you trust.'
        );
      }
    } catch (error) {
      console.error('Error updating private backup preference:', error);
      showError('Error', 'Could not update the backup setting.');
    } finally {
      setBackupBusy(false);
    }
  }

  function openChangePin() {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError('');
    setPinUnavailable(false);
    setChangePinVisible(true);
  }

  function closeChangePin() {
    if (pinBusyRef.current) return;
    setChangePinVisible(false);
  }

  async function saveNewPin() {
    if (pinBusyRef.current) return;
    if (!pinReadyRef.current || pinUnavailable) return;
    if (!isValidPin(currentPin)) {
      setPinError(`Enter your current ${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digit PIN.`);
      return;
    }
    if (!isValidPin(newPin)) {
      setPinError(`Choose a ${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digit PIN.`);
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('The new PINs do not match.');
      return;
    }

    pinBusyRef.current = true;
    setPinBusy(true);
    setPinError('');
    setPinUnavailable(false);
    try {
      const result = await PrivateAccessService.changePin(currentPin, newPin);
      if (!mountedRef.current) return;
      if (!result.ok) {
        if (result.reason === 'locked') {
          setCurrentPin('');
          await refreshPinAccessStatus();
        } else if (result.reason === 'missing') {
          setPinError('No PIN is set. Reopen the private calendar.');
        } else if (result.reason === 'unavailable') {
          setPinUnavailable(true);
          setPinError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
          await refreshPinAccessStatus();
        } else {
          setPinError('Current PIN is incorrect.');
          await refreshPinAccessStatus();
        }
        return;
      }

      setChangePinVisible(false);
      showSuccess('PIN updated', 'Use the new PIN the next time you open the private calendar.');
    } catch {
      if (!mountedRef.current) return;
      setPinUnavailable(true);
      setPinError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
    } finally {
      pinBusyRef.current = false;
      if (mountedRef.current) setPinBusy(false);
    }
  }

  function clearPrivateData() {
    showConfirm(
      'Delete private activity',
      'This permanently deletes every private calendar entry in the app. Your PIN stays, and existing backup files are not changed. This cannot be undone.',
      async () => {
        try {
          await DataService.clearIntimateData();
          await loadData();
          showSuccess('Deleted', 'All private calendar entries were removed.');
        } catch (error) {
          console.error('Error clearing private calendar data:', error);
          showError('Error', 'Could not delete the private calendar data.');
        }
      },
      undefined,
      'Delete',
      'Cancel',
      true
    );
  }

  function closeRoute() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/settings');
    }
  }

  const selectedDateLabel = selectedDate?.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const existingEntry = selectedDate ? data[formatDateKey(selectedDate)] : undefined;
  const pinLocked = changePinVisible && pinAccessStatus.phase === 'locked';
  const pinChecking = changePinVisible && pinAccessStatus.phase === 'loading';
  const pinAccessUnavailable =
    changePinVisible &&
    (pinUnavailable || pinAccessStatus.phase === 'unavailable');
  const pinEntryDisabled =
    pinBusy || pinLocked || pinChecking || pinAccessUnavailable;
  const pinLockoutSeconds =
    pinAccessStatus.phase === 'locked'
      ? Math.max(1, Math.ceil(pinAccessStatus.retryAfterMs / 1000))
      : 0;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenFade>
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Intimacy</Text>
            <Text style={styles.subtitle}>Private calendar</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              testID="private-lock"
              onPress={lock}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Lock private calendar">
              <Lock size={22} color={theme.colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              testID="private-close"
              onPress={closeRoute}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Close private calendar">
              <X size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        <View testID="private-calendar" style={styles.calendarCard}>
          <View style={styles.monthHeader}>
            <TouchableOpacity
              testID="private-prev-month"
              onPress={() => navigateMonth(-1)}
              style={styles.monthButton}
              accessibilityRole="button"
              accessibilityLabel="Previous month">
              <ChevronLeft size={22} color={theme.colors.text} />
            </TouchableOpacity>
            <Text testID="private-month-label" style={styles.monthLabel}>
              {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </Text>
            <TouchableOpacity
              testID="private-next-month"
              onPress={() => navigateMonth(1)}
              style={styles.monthButton}
              accessibilityRole="button"
              accessibilityLabel="Next month">
              <ChevronRight size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekdays}>
            {WEEKDAYS.map(day => (
              <Text key={day} style={styles.weekday}>
                {day}
              </Text>
            ))}
          </View>

          {loading ? (
            <View style={styles.calendarLoading}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : (
            <View style={styles.daysGrid}>{cells}</View>
          )}
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text testID="private-month-count" style={styles.summaryValue}>
              {summary.monthCount}
            </Text>
            <Text style={styles.summaryLabel}>
              {summary.monthCount === 1 ? 'day logged' : 'days logged'}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text testID="private-last-logged" style={styles.summaryDate}>
              {summary.lastDate ? formatShortDate(summary.lastDate) : 'Never'}
            </Text>
            <Text style={styles.summaryLabel}>Last logged</Text>
          </View>
        </View>

        <SectionHeader title="PRIVATE SETTINGS" dotColor={theme.colors.teal} />
        <View style={styles.settingsCard}>

          <View style={styles.settingRow}>
            <View style={styles.settingTextWrap}>
              <Text style={styles.settingTitle}>Include in backups</Text>
              <Text style={styles.settingSubtitle}>
                Off by default. When on, new backup files contain this calendar; existing
                files are unchanged.
              </Text>
            </View>
            <Switch
              {...({ activeThumbColor: theme.colors.white } as any)}
              testID="private-backup-switch"
              accessibilityLabel="Include private calendar in backups"
              value={backupEnabled}
              onValueChange={handleBackupToggle}
              disabled={backupBusy}
              trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              thumbColor={theme.colors.white}
            />
          </View>

          <TouchableOpacity
            testID="private-change-pin"
            style={styles.actionRow}
            onPress={openChangePin}
            accessibilityRole="button">
            <Shield size={20} color={theme.colors.primary} />
            <Text style={styles.actionText}>Change PIN</Text>
          </TouchableOpacity>

          <TouchableOpacity
            testID="private-clear-data"
            style={styles.actionRow}
            onPress={clearPrivateData}
            accessibilityRole="button">
            <Trash2 size={20} color={theme.colors.error} />
            <Text style={[styles.actionText, styles.dangerText]}>
              Delete all private activity
            </Text>
          </TouchableOpacity>
        </View>

          <Text style={styles.footnote}>
            Stored locally on this device. Notes are not encrypted.
          </Text>
        </ScrollView>
      </ScreenFade>

      <Sheet
        visible={modalVisible}
        onClose={requestCloseDay}
        testID="private-day-modal"
        closeTestID="private-day-close"
        busy={saving}
        dialogOpen={dialogVisible}
        dialog={<DialogComponent inline />}
        title={selectedDateLabel ?? 'Private entry'}
        subtitle="Only visible in your private calendar"
        footer={<>
          {privateDirtyGroups.length > 0 ? (
            <View testID="private-day-unsaved-status" style={styles.unsavedRow}>
              <View style={[styles.unsavedDot, { backgroundColor: theme.colors.warning }]} />
              <Text
                accessibilityLiveRegion="polite"
                style={[typography.caption, styles.unsavedText, { color: theme.colors.warningText }]}>
                {`Unsaved changes · ${unsavedChangesSummary(privateDirtyGroups)}`}
              </Text>
            </View>
          ) : null}
          {saveError ? <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text> : null}
          {existingEntry && <TouchableOpacity testID="private-day-delete" style={styles.deleteButton} onPress={deleteDay} disabled={saving || dialogVisible} accessibilityRole="button" accessibilityState={{ disabled: saving || dialogVisible }}><Trash2 size={18} color={theme.colors.error} /><Text style={styles.deleteButtonText}>Delete entry</Text></TouchableOpacity>}
          <PrimaryButton testID="private-day-save" title={saving ? 'Saving…' : 'Save entry'} loading={saving} onPress={saveDay} icon={<Check size={18} color={theme.colors.white} />} />
        </>}>
              <View style={styles.modalCard}>
                <View style={styles.modalRow}>
                  <View style={styles.settingTextWrap}>
                    <Text style={styles.modalCardTitle}>Activity</Text>
                    <Text style={styles.modalHint}>
                      {activity ? 'Logged for this day' : 'Not logged'}
                    </Text>
                  </View>
                  <Switch
              {...({ activeThumbColor: theme.colors.white } as any)}
                    testID="private-day-activity"
                    accessibilityLabel="Activity logged"
                    value={activity}
                    disabled={saving}
                    onValueChange={(value) => {
                      if (savingRef.current || dialogVisible) return;
                      setActivity(value);
                    }}
                    trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
                    thumbColor={theme.colors.white}
                  />
                </View>
              </View>

              {activity ? (
                <>
                  <View style={styles.modalCard}>
                    <Text style={styles.modalCardTitle}>Protection</Text>
                    <View style={styles.chipRow}>
                      {PROTECTION_OPTIONS.map(option => {
                        const selected = protection === option.id;
                        return (
                          <TouchableOpacity
                            key={option.id}
                            testID={`private-protection-${option.id}`}
                            style={[styles.chip, selected && styles.chipSelected]}
                            onPress={() => {
                              if (savingRef.current || dialogVisible) return;
                              setProtection(selected ? '' : option.id);
                            }}
                            disabled={saving || dialogVisible}
                            accessibilityState={{ selected, disabled: saving || dialogVisible }}
                            accessibilityRole="button">
                            <Text
                              style={[styles.chipText, selected && styles.chipTextSelected]}>
                              {option.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.modalCard}>
                    <Text style={styles.modalCardTitle}>Note</Text>
                    <TextInput
                      testID="private-note-input"
                      accessibilityLabel="Private note"
                      style={styles.noteInput}
                      value={note}
                      onChangeText={setNote}
                      editable={!saving && !dialogVisible}
                      placeholder="Optional note"
                      placeholderTextColor={theme.colors.textSecondary}
                      multiline
                      maxLength={500}
                      textAlignVertical="top"
                    />
                    <Text style={styles.noteHint}>Stored in plain text on this device.</Text>
                  </View>
                </>
              ) : (
                <Text style={styles.modalHint}>
                  Turn on activity to add protection or a note.
                </Text>
              )}
      </Sheet>

      <Sheet
        visible={changePinVisible}
        compact
        onClose={closeChangePin}
        testID="private-change-pin-modal"
        closeTestID="private-change-pin-close"
        busy={pinBusy}
        title="Change PIN"
        subtitle="Choose a 4–6 digit PIN you can remember"
        footer={
          <PrimaryButton
            testID="private-change-pin-save"
            title={
              pinLocked
                ? `Update in ${pinLockoutSeconds}s`
                : pinBusy
                  ? 'Updating…'
                  : 'Update PIN'
            }
            loading={pinBusy}
            disabled={pinEntryDisabled}
            onPress={saveNewPin}
          />
        }>
              {Platform.OS !== 'ios' ? (
                <Text
                  testID="private-change-pin-announcement"
                  accessibilityLiveRegion="polite"
                  style={styles.srOnly}>
                  {pinAnnouncement}
                </Text>
              ) : null}

              {pinLocked ? (
                <View style={styles.changePinStatusWrap}>
                  <PrivateLockoutPanel
                    retryAfterMs={pinAccessStatus.retryAfterMs}
                    testIDPrefix="private-change-pin-lockout"
                  />
                </View>
              ) : null}

              <Text style={styles.label}>CURRENT PIN</Text>
              <TextInput
                testID="private-change-pin-current"
                accessibilityLabel="Current PIN"
                style={[styles.input, pinEntryDisabled && styles.inputDisabled]}
                value={currentPin}
                onChangeText={value => setCurrentPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!pinEntryDisabled}
                placeholder="Current PIN"
                placeholderTextColor={theme.colors.textSecondary}
              />

              <Text style={styles.label}>NEW PIN</Text>
              <TextInput
                testID="private-change-pin-new"
                accessibilityLabel="New PIN"
                style={[styles.input, pinEntryDisabled && styles.inputDisabled]}
                value={newPin}
                onChangeText={value => setNewPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!pinEntryDisabled}
                placeholder={`${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digits`}
                placeholderTextColor={theme.colors.textSecondary}
              />

              <Text style={styles.label}>CONFIRM NEW PIN</Text>
              <TextInput
                testID="private-change-pin-confirm"
                accessibilityLabel="Confirm new PIN"
                style={[styles.input, pinEntryDisabled && styles.inputDisabled]}
                value={confirmPin}
                onChangeText={value => setConfirmPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!pinEntryDisabled}
                placeholder="Repeat the new PIN"
                placeholderTextColor={theme.colors.textSecondary}
                onSubmitEditing={saveNewPin}
                returnKeyType="done"
              />

              {pinAccessUnavailable ? (
                <>
                  <Text testID="private-change-pin-error" style={styles.errorText}>
                    {PRIVATE_ACCESS_UNAVAILABLE_MESSAGE}
                  </Text>
                  <TouchableOpacity
                    testID="private-change-pin-retry"
                    style={styles.retryButton}
                    onPress={() => {
                      setPinUnavailable(false);
                      void refreshPinAccessStatus();
                    }}
                    accessibilityRole="button">
                    <Text style={styles.retryText}>Try again</Text>
                  </TouchableOpacity>
                </>
              ) : pinError ? (
                <Text testID="private-change-pin-error" style={styles.errorText}>
                  {pinError}
                </Text>
              ) : null}
      </Sheet>

      <DialogComponent />
    </SafeAreaView>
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
    scrollContent: {
      paddingBottom: 20,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 22,
      paddingTop: 22,
      paddingBottom: 4,
    },
    headerText: {
      flex: 1,
    },
    title: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 31,
      lineHeight: 35,
      letterSpacing: -0.8,
      fontWeight: '500',
      color: theme.colors.text,
    },
    subtitle: {
      ...typography.pageSubtitle,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 8,
    },
    calendarCard: {
      backgroundColor: theme.colors.surface,
      marginHorizontal: 20,
      marginTop: 12,
      padding: 14,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: theme.colors.border,
      ...cardShadow(theme),
    },
    monthHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    monthButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    monthLabel: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 19,
      lineHeight: 24,
      fontWeight: '500',
      flexShrink: 1,
      textAlign: 'center',
      color: theme.colors.text,
    },
    weekdays: {
      flexDirection: 'row',
      marginBottom: 4,
    },
    weekday: {
      width: '14.2857%',
      textAlign: 'center',
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 9,
      fontWeight: '600',
      letterSpacing: 1.1,
      color: theme.colors.textTertiary,
    },
    daysGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    dayCell: {
      width: '14.2857%',
      height: 39,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayInner: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      backgroundColor: theme.colors.surface,
      overflow: 'hidden',
    },
    loggedDay: {
      backgroundColor: theme.colors.primarySoft,
    },
    todayCell: {
      borderWidth: 1.6,
      borderColor: theme.colors.today,
    },
    dayText: {
      fontFamily: 'DMSans_500Medium',
      fontSize: 13,
      fontWeight: '500',
      color: theme.colors.text,
    },
    loggedText: {
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: theme.colors.primaryText,
    },
    todayText: {
      color: theme.colors.today,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
    },
    loggedDot: {
      position: 'absolute',
      bottom: 2,
      width: 3.5,
      height: 3.5,
      borderRadius: 2,
      backgroundColor: theme.colors.primary,
    },
    calendarLoading: {
      height: 180,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'transparent',
      marginHorizontal: 24,
      marginTop: 12,
      paddingVertical: 4,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: theme.colors.border,
    },
    summaryItem: {
      flex: 1,
      alignItems: 'flex-start',
      paddingVertical: 9,
    },
    summaryValue: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 22,
      lineHeight: 26,
      fontWeight: '500',
      color: theme.colors.text,
    },
    summaryDate: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 20,
      lineHeight: 24,
      fontWeight: '500',
      color: theme.colors.text,
    },
    summaryLabel: {
      ...typography.caption,
      fontSize: 10,
      color: theme.colors.textTertiary,
      marginTop: 2,
    },
    summaryDivider: {
      width: 1,
      height: 34,
      backgroundColor: theme.colors.border,
    },
    settingsCard: {
      backgroundColor: theme.colors.surface,
      marginHorizontal: 20,
      paddingHorizontal: 16,
      paddingTop: 4,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.colors.border,
      ...cardShadow(theme),
    },
    cardTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: theme.colors.text,
      marginBottom: 8,
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
    },
    settingTextWrap: {
      flex: 1,
      marginRight: 12,
    },
    settingTitle: {
      ...typography.rowTitle,
      color: theme.colors.text,
    },
    settingSubtitle: {
      fontSize: 12,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      marginTop: 3,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    actionText: {
      ...typography.rowTitle,
      color: theme.colors.text,
      marginLeft: 12,
    },
    dangerText: {
      color: theme.colors.error,
    },
    footnote: {
      ...typography.caption,
      fontSize: 10,
      lineHeight: 15,
      color: theme.colors.textTertiary,
      textAlign: 'center',
      marginHorizontal: 24,
      marginTop: 16,
    },
    modalCard: {
      backgroundColor: 'transparent',
      marginHorizontal: 20,
      paddingHorizontal: 2,
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    modalCardTitle: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 18,
      lineHeight: 23,
      fontWeight: '500',
      letterSpacing: -0.2,
      color: theme.colors.text,
      marginBottom: 8,
    },
    modalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalHint: {
      ...typography.caption,
      lineHeight: 16,
      color: theme.colors.textSecondary,
      marginHorizontal: 20,
      marginTop: 8,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: radii.pill,
      backgroundColor: theme.colors.secondary,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipSelected: {
      backgroundColor: theme.colors.primarySoft,
      borderColor: theme.colors.primary,
    },
    chipText: {
      ...typography.caption,
      color: theme.colors.textSecondary,
    },
    chipTextSelected: {
      color: theme.colors.primaryText,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
    },
    noteInput: {
      outlineWidth: 0,
      minHeight: 100,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: radii.button,
      padding: 12,
      fontSize: 14,
      lineHeight: 20,
      color: theme.colors.text,
    },
    noteHint: {
      ...typography.caption,
      color: theme.colors.textSecondary,
      marginTop: 6,
    },
    deleteButton: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 9,
      marginBottom: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.colors.dangerSoft,
    },
    deleteButtonText: {
      fontSize: 14,
      color: theme.colors.error,
      marginLeft: 6,
    },
    label: {
      ...typography.micro,
      color: theme.colors.textSecondary,
      marginHorizontal: 20,
      marginTop: 14,
      marginBottom: 6,
    },
    input: {
      outlineWidth: 0,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: radii.button,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      fontWeight: '600',
      color: theme.colors.text,
      marginHorizontal: 20,
    },
    inputDisabled: {
      opacity: 0.58,
    },
    changePinStatusWrap: {
      marginHorizontal: 20,
      marginTop: 10,
    },
    errorText: {
      ...typography.caption,
      lineHeight: 16,
      color: theme.colors.error,
      marginHorizontal: 20,
      marginTop: 10,
    },
    retryButton: {
      minHeight: 44,
      marginHorizontal: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryText: {
      color: theme.colors.primaryText,
      fontSize: 13,
      fontWeight: '700',
    },
    srOnly: {
      position: 'absolute',
      width: 1,
      height: 1,
      left: -10000,
      opacity: 0,
      overflow: 'hidden',
    },
    unsavedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginBottom: spacing.sm,
    },
    unsavedDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    unsavedText: {
      flexShrink: 1,
      fontWeight: '700',
    },
  });
