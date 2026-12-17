import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  PanResponder,
  Animated,
  AccessibilityInfo,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Check, Egg } from 'lucide-react-native';
import { DataService, DailyData } from '@/services/DataService';
import { NotificationService } from '@/services/NotificationService';
import { BackupService } from '@/services/BackupService';
import { OnboardingService } from '@/services/OnboardingService';
import { FertilityForecast } from '@/services/FertilityService';
import { expectedPeriodLabel } from '@/services/CycleModel';
import { addDays, daysBetween, isAfterToday, parseDateKey } from '@/services/dateKey';
import { MoodValue, primaryMoodId } from '@/services/MoodTags';
import { SYMPTOMS } from '@/services/Symptoms';
import {
  dailyEntryDirtyGroups,
  dailyEntryValuesFromData,
  moodEntryValuesFromData,
  moodHasContent,
  moodValuesEqual,
  unsavedChangesMessage,
  unsavedChangesSummary,
} from '@/services/UnsavedChanges';
import type { DailyEntryValues, MoodEntryValues } from '@/services/UnsavedChanges';
import {
  calendarIntentKey,
  CalendarIntent,
  parseCalendarIntent,
  parseCalendarIntentNonce,
} from '@/services/CalendarIntent';
import MoodPicker from '@/components/MoodPicker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/hooks/useTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import ScreenHeader from '@/components/ui/ScreenHeader';
import SectionHeader from '@/components/ui/SectionHeader';
import { Card } from '@/components/ui/Card';
import PrimaryButton from '@/components/ui/PrimaryButton';
import ScreenFade from '@/components/ui/ScreenFade';
import Sheet from '@/components/ui/Sheet';
import EmptyState from '@/components/ui/EmptyState';
import IconTile from '@/components/ui/IconTile';
import { cardShadow, radii, spacing, typography } from '@/design/tokens';
import { useDialog } from '@/hooks/useDialog';

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const FLOW_LEVELS = [
  { id: 'light', label: 'Light', color: '#ffcccb' },
  { id: 'medium', label: 'Medium', color: '#ff6b6b' },
  { id: 'heavy', label: 'Heavy', color: '#dc143c' },
];

// Non-blocking saved feedback: long enough for Maestro/ TalkBack to notice,
// short enough to clear itself. Detailed copy stays a little longer.
const SAVED_FEEDBACK_DURATION_MS = 8000;
const SAVED_FEEDBACK_DETAIL_DURATION_MS = 10000;

// Intentional accent for ovulation marks; keeps them distinct from period pink.
const OVULATION_COLOR = '#009688';

// Fertile window convention: five days before ovulation + ovulation day.
const FERTILE_WINDOW_DAYS_BEFORE = 5;

export default function CalendarTab() {
  const { theme } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { showSuccess, showInfo, showConfirm, showError, showDialog, hideDialog, dialogVisible, DialogComponent } = useDialog();
  const routeParams = useLocalSearchParams<{
    calendarIntent?: string | string[];
    calendarIntentAt?: string | string[];
  }>();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [periodDates, setPeriodDates] = useState<string[]>([]);
  const [noPeriodDates, setNoPeriodDates] = useState<string[]>([]);
  const [ovulationDates, setOvulationDates] = useState<string[]>([]);
  const [futurePeriods, setFuturePeriods] = useState<string[]>([]);
  const [predictedPeriodKeys, setPredictedPeriodKeys] = useState<Set<string>>(new Set());
  const [fertileWindowKeys, setFertileWindowKeys] = useState<Set<string>>(new Set());
  const [predictedOvulationKeys, setPredictedOvulationKeys] = useState<Set<string>>(new Set());
  const [forecast, setForecast] = useState<FertilityForecast | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [allDailyData, setAllDailyData] = useState<{ [date: string]: DailyData }>({});
  const allDailyDataRef = useRef<{ [date: string]: DailyData }>({});
  const [calendarHeight, setCalendarHeight] = useState(252);
  const [lastPeriodMode, setLastPeriodMode] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<{
    intent: CalendarIntent;
    key: string;
  } | null>(null);
  const handledIntentKey = useRef('');
  // Keep the guided banner on through a stale, concurrently resolving read.
  const lastPeriodModeRequested = useRef(false);
  const focusedRef = useRef(false);
  const intentRunGeneration = useRef(0);
  const loadRevision = useRef(0);
  
  // Modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedDateData, setSelectedDateData] = useState<{
    date: Date;
    data: DailyData | null;
  } | null>(null);
  const [editingData, setEditingData] = useState<DailyData | null>(null);
  const [entryMode, setEntryMode] = useState<'normal' | 'last-period'>('normal');
  const [moodSaved, setMoodSaved] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<{ title: string; detail?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [persistedMood, setPersistedMood] = useState<MoodEntryValues>({
    mood: '',
    valence: 0,
    tags: [],
  });
  const [moodStatus, setMoodStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const baselineRef = useRef<DailyEntryValues>({
    isPeriod: false,
    flowLevel: '',
    isOvulation: false,
    symptoms: [],
  });
  const persistedMoodRef = useRef<MoodEntryValues>({
    mood: '',
    valence: 0,
    tags: [],
  });
  const savingRef = useRef(false);
  const entryGenerationRef = useRef(0);
  const [closeRequested, setCloseRequested] = useState(false);
  const moodSaveQueue = useRef(Promise.resolve());
  const moodSaveRevision = useRef(0);
  const moodSavedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Feedback belongs to the focused Calendar scene. Blur, unmount and opening
  // another day bump this so a save that settles later cannot repopulate it.
  const feedbackSceneGeneration = useRef(0);
  const feedbackDurationRequest = useRef(0);
  const pendingFeedbackAnnouncement = useRef<{ message: string; generation: number } | null>(null);
  
  const slideAnim = useRef(new Animated.Value(0)).current;
  const nextMonthAnim = useRef(new Animated.Value(screenWidth)).current;
  const heightAnim = useRef(new Animated.Value(252)).current;

  useEffect(
    () => () => {
      moodSaveRevision.current += 1;
      feedbackSceneGeneration.current += 1;
      feedbackDurationRequest.current += 1;
      pendingFeedbackAnnouncement.current = null;
      if (moodSavedTimer.current) clearTimeout(moodSavedTimer.current);
      if (savedFeedbackTimer.current) clearTimeout(savedFeedbackTimer.current);
    },
    []
  );

  /** Replace any older notice so a rapid second save cannot stack feedback. */
  const showSavedFeedback = (title: string, detail?: string) => {
    if (!focusedRef.current) return;
    const generation = feedbackSceneGeneration.current;
    const baseDuration = detail
      ? SAVED_FEEDBACK_DETAIL_DURATION_MS
      : SAVED_FEEDBACK_DURATION_MS;
    const request = ++feedbackDurationRequest.current;
    if (savedFeedbackTimer.current) clearTimeout(savedFeedbackTimer.current);
    setSavedFeedback({ title, detail });
    // Only iOS needs an explicit announcement; Android/web use the rendered
    // live region, and announcing again duplicates the message.
    pendingFeedbackAnnouncement.current =
      Platform.OS === 'ios'
        ? { message: detail ? `${title}. ${detail}` : title, generation }
        : null;

    const schedule = (duration: number) => {
      if (request !== feedbackDurationRequest.current) return;
      if (savedFeedbackTimer.current) clearTimeout(savedFeedbackTimer.current);
      savedFeedbackTimer.current = setTimeout(() => {
        if (request !== feedbackDurationRequest.current) return;
        // Invalidate a late Android recommendation so it cannot schedule a
        // replacement timer after this notice has already expired.
        feedbackDurationRequest.current += 1;
        savedFeedbackTimer.current = null;
        pendingFeedbackAnnouncement.current = null;
        setSavedFeedback(null);
      }, duration);
    };

    // Start the safe default immediately, then extend only if Android's
    // accessibility timeout recommendation asks for more time.
    schedule(baseDuration);
    if (
      Platform.OS === 'android' &&
      typeof AccessibilityInfo.getRecommendedTimeoutMillis === 'function'
    ) {
      try {
        AccessibilityInfo.getRecommendedTimeoutMillis(baseDuration)
          .then((recommended) => {
            if (request !== feedbackDurationRequest.current) return;
            if (!Number.isFinite(recommended) || recommended <= baseDuration) return;
            schedule(Math.max(baseDuration, recommended));
          })
          .catch(() => {});
      } catch {
        // The default timer above is already running.
      }
    }
  };

  /** iOS speaks once the sheet has actually dismissed; never inside a save. */
  const handleSheetDismiss = () => {
    const pending = pendingFeedbackAnnouncement.current;
    pendingFeedbackAnnouncement.current = null;
    if (Platform.OS !== 'ios' || !pending) return;
    if (!focusedRef.current || pending.generation !== feedbackSceneGeneration.current) return;
    try {
      AccessibilityInfo.announceForAccessibility?.(pending.message);
    } catch {
      // An announcement must never be mistaken for a failed save.
    }
  };

  const clearSavedFeedback = () => {
    feedbackDurationRequest.current += 1;
    pendingFeedbackAnnouncement.current = null;
    if (savedFeedbackTimer.current) {
      clearTimeout(savedFeedbackTimer.current);
      savedFeedbackTimer.current = null;
    }
    setSavedFeedback(null);
  };

  useEffect(() => {
    const newHeight = getCalendarHeight(currentDate);
    setCalendarHeight(newHeight);
    heightAnim.setValue(newHeight);
  }, [currentDate]);

  useFocusEffect(
    React.useCallback(() => {
      focusedRef.current = true;
      void loadData();
      return () => {
        focusedRef.current = false;
        intentRunGeneration.current += 1;
        setPendingIntent(null);
        // Feedback belongs to the Calendar scene; leaving it must not leave a
        // stale notice behind, and a save settling after this must not revive
        // it or announce over another tab.
        feedbackSceneGeneration.current += 1;
        clearSavedFeedback();
      };
    }, [])
  );

  const loadData = async (): Promise<boolean> => {
    const revision = ++loadRevision.current;
    const run = (async (): Promise<boolean> => {
      const [data, dailyData, fertility, pendingLastPeriod] = await Promise.all([
        DataService.getPeriodData(),
        DataService.getAllDailyData(),
        DataService.getFertilityForecast(),
        OnboardingService.getPendingLastPeriod(),
      ]);

      // A later focus/intent read wins; never let an older response overwrite
      // fresher data or the guided banner state.
      if (revision !== loadRevision.current) return false;

      setAllDailyData(dailyData);
      allDailyDataRef.current = dailyData;
      setPeriodDates(data.periods);
      setOvulationDates(data.ovulationDays);
      setForecast(fertility);
      setFuturePeriods(fertility.futurePeriodStarts);
      setLastPeriodMode(pendingLastPeriod || lastPeriodModeRequested.current);

      // Get dates where user explicitly marked "no period"
      const noPeriodDates = Object.entries(dailyData)
        .filter(([_, dayData]) => !dayData.isPeriod)
        .map(([date, _]) => date);
      setNoPeriodDates(noPeriodDates);

      // Predicted period days use the learned (or clearly standard) duration
      // shared with the Overview and notifications.
      const predictedPeriodKeys = new Set<string>();
      const predictedPeriodDays = fertility.stats.periodLength.predictionDays;
      for (const start of fertility.futurePeriodStarts) {
        const startDate = parseDateKey(start);
        for (let offset = 0; offset < predictedPeriodDays; offset++) {
          const key = formatDateKey(addDays(startDate, offset));
          if (key >= formatDateKey(new Date())) predictedPeriodKeys.add(key);
        }
      }
      setPredictedPeriodKeys(predictedPeriodKeys);

      // Predicted fertile window / ovulation days; the service already omits
      // cycles whose window has passed and cycles with a recorded ovulation.
      const todayKey = formatDateKey(new Date());
      const ovulationKeys = new Set<string>();
      const windowKeys = new Set<string>();
      for (const cycle of fertility.cycles) {
        ovulationKeys.add(cycle.ovulationDate);
        const windowStart = parseDateKey(cycle.windowStart);
        for (let offset = 0; offset <= FERTILE_WINDOW_DAYS_BEFORE; offset++) {
          const key = formatDateKey(addDays(windowStart, offset));
          if (key >= todayKey) windowKeys.add(key);
        }
      }
      setPredictedOvulationKeys(ovulationKeys);
      setFertileWindowKeys(windowKeys);
      return true;
    })();

    return run;
  };

  const hasDataForDate = (date: Date): boolean => {
    const dateKey = formatDateKey(date);
    const data = allDailyData[dateKey];
    // Only consider it as having data if it has meaningful content
    return data && (
      data.isPeriod || 
      data.isOvulation ||
      data.symptoms.length > 0 || 
      data.mood !== '' || 
      data.flowLevel !== ''
    );
  };

  const handleDayPress = async (date: Date, options?: { lastPeriodStart?: boolean }) => {
    if (isAfterToday(date)) {
      showInfo('Future date', 'You can only log data for today or earlier.');
      return;
    }

    const dateKey = formatDateKey(date);
    const existingData = allDailyDataRef.current[dateKey] || null;
    const lastPeriodStart = options?.lastPeriodStart === true;
    entryGenerationRef.current += 1;
    moodSaveRevision.current += 1;
    setCloseRequested(false);
    if (moodSavedTimer.current) clearTimeout(moodSavedTimer.current);
    feedbackSceneGeneration.current += 1;
    clearSavedFeedback();
    setSaveError('');
    setMoodSaved(false);
    setMoodStatus('idle');
    setEntryMode(lastPeriodStart ? 'last-period' : 'normal');
    baselineRef.current = dailyEntryValuesFromData(existingData);
    const storedMood = moodEntryValuesFromData(existingData);
    persistedMoodRef.current = storedMood;
    setPersistedMood(storedMood);

    setSelectedDateData({ date, data: existingData });
    const baseData: DailyData = existingData ?? {
      date: dateKey,
      isPeriod: false,
      flowLevel: '',
      symptoms: [],
      mood: '',
      isOvulation: false,
      moodValence: 0,
      moodTags: [],
    };
    setEditingData(lastPeriodStart ? { ...baseData, isPeriod: true } : baseData);
    setModalVisible(true);
  };

  const dailyDraft = editingData ? dailyEntryValuesFromData(editingData) : null;
  const dailyDirtyGroups = dailyDraft
    ? dailyEntryDirtyGroups(dailyDraft, baselineRef.current)
    : [];
  const dailyDirtyKey = dailyDirtyGroups.join(',');
  const moodDraft = editingData ? moodEntryValuesFromData(editingData) : null;
  const moodDirty = moodDraft ? !moodValuesEqual(moodDraft, persistedMood) : false;
  // Equality with the persisted mood is persistent; the picker's transient
  // Saved badge is a separate, short-lived acknowledgement.
  const moodConfirmed = Boolean(
    moodDraft && moodHasContent(persistedMood) && moodValuesEqual(moodDraft, persistedMood)
  );
  const moodUnsaved = moodDirty || moodStatus === 'saving';
  const hasUnsavedChanges = dailyDirtyGroups.length > 0 || moodUnsaved;
  const moodStatusLabel =
    moodStatus === 'saving'
      ? 'Mood saving…'
      : moodDirty
        ? 'Mood not saved'
        : moodConfirmed
          ? 'Mood saved'
          : null;

  const dismissModal = () => {
    entryGenerationRef.current += 1;
    moodSaveRevision.current += 1;
    setCloseRequested(false);
    if (moodSavedTimer.current) clearTimeout(moodSavedTimer.current);
    setModalVisible(false);
    setSelectedDateData(null);
    setEditingData(null);
    setEntryMode('normal');
    setMoodStatus('idle');
    setSaveError('');
  };

  const discardAndClose = () => {
    // A successfully auto-saved mood is already in storage and is never
    // reverted here. Only the non-mood draft is abandoned.
    dismissModal();
  };

  const openCloseGuard = () => {
    const message =
      dailyDirtyGroups.length > 0
        ? unsavedChangesMessage(dailyDirtyGroups)
        : moodStatus === 'saving'
          ? 'Your mood is still saving.'
          : moodDirty
            ? "Your mood change hasn't been saved. Discarding keeps your last saved mood."
            : "Your mood change hasn't been saved.";
    const moodNote =
      dailyDirtyGroups.length === 0
        ? null
        : moodStatus === 'saving'
          ? 'Mood is still saving.'
          : moodDirty
            ? "Your mood hasn't been saved."
            : moodConfirmed
              ? 'Your mood is already saved.'
              : null;
    const moodNoteColor =
      moodNote === 'Your mood is already saved.'
        ? theme.colors.successText
        : moodDirty
          ? theme.colors.error
          : theme.colors.warningText;

    showDialog({
      inline: true,
      type: 'confirm',
      title: 'Save changes before closing?',
      message,
      children: moodNote ? (
        <Text
          testID="day-modal-unsaved-mood-note"
          style={[typography.caption, styles.unsavedDialogNote, { color: moodNoteColor }]}>
          {moodNote}
        </Text>
      ) : null,
      buttons: [
        {
          text: 'Save & close',
          style: 'primary',
          onPress: () => {
            void saveModalData();
          },
        },
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard changes', style: 'destructive', onPress: discardAndClose },
      ],
    });
  };

  // A close request waits for an in-flight mood write to settle, then opens
  // the guard from the settled values. This keeps the dialog copy truthful and
  // never abandons a pending auto-save.
  useEffect(() => {
    if (!closeRequested) return;
    if (moodStatus === 'saving') return;
    setCloseRequested(false);
    if (!hasUnsavedChanges) {
      dismissModal();
      return;
    }
    openCloseGuard();
  }, [
    closeRequested,
    moodStatus,
    hasUnsavedChanges,
    dailyDirtyKey,
    moodDirty,
    moodConfirmed,
  ]);

  const requestCloseModal = () => {
    if (savingRef.current) return;
    // Android back with the inline guard open behaves like Keep editing.
    if (dialogVisible) {
      hideDialog();
      return;
    }
    if (closeRequested) return;
    if (moodStatus === 'saving') {
      // The footer already shows "Mood saving…"; settle before deciding
      // whether the sheet can close or needs the guard.
      setCloseRequested(true);
      return;
    }
    if (!hasUnsavedChanges) {
      dismissModal();
      return;
    }
    openCloseGuard();
  };

  const saveModalData = async () => {
    if (!editingData || !selectedDateData || savingRef.current) return;
    const feedbackGeneration = feedbackSceneGeneration.current;
    setCloseRequested(false);
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      await moodSaveQueue.current;
      await DataService.saveTodayData(editingData.date, editingData);

      // First-run handoff: only a saved Period day starts the forecast. Saving
      // a mood instead keeps the guided banner so setup can be finished later.
      const wasLastPeriodEntry = entryMode === 'last-period';
      const completedLastPeriod = wasLastPeriodEntry && editingData.isPeriod;
      if (completedLastPeriod) {
        try {
          await OnboardingService.markComplete('last-period');
        } catch (error) {
          console.error('Error completing last-period setup:', error);
        }
      }

      await loadData(); // Reload all data to update the calendar
      if (completedLastPeriod) {
        lastPeriodModeRequested.current = false;
        setLastPeriodMode(false);
      }
      void NotificationService.syncSchedule();
      dismissModal();

      // A tab blur, a new entry or unmount bumps the scene generation. The
      // saved row is still persisted, but stale feedback must not appear (or
      // be announced) over whatever the user is looking at now.
      if (!focusedRef.current || feedbackGeneration !== feedbackSceneGeneration.current) {
        return;
      }

      // Non-blocking feedback over the refreshed Calendar replaces the old
      // "Day saved" modal. The date comes from the entry that was just saved.
      const savedLabel = `${parseDateKey(editingData.date).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      })} saved`;
      if (wasLastPeriodEntry && !editingData.isPeriod) {
        // The sheet saved the mood/symptom edits; keep the setup banner visible
        // and explain what is still missing.
        showSavedFeedback(
          savedLabel,
          'To set up your first forecast, tap the first day of your last period and turn on Period.'
        );
      } else if (completedLastPeriod) {
        showSavedFeedback(
          savedLabel,
          'Your first forecast uses standard estimates until you log more cycles.'
        );
      } else {
        showSavedFeedback(savedLabel);
      }
    } catch (error) {
      setSaveError('Could not save this day. Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const startLastPeriodFromCard = async () => {
    lastPeriodModeRequested.current = true;
    try {
      await OnboardingService.beginLastPeriod();
      setLastPeriodMode(true);
    } catch (error) {
      lastPeriodModeRequested.current = false;
      console.error('Error starting last-period setup:', error);
      showInfo('Could not start setup', 'Please try again.');
    }
  };

  const skipLastPeriod = async () => {
    lastPeriodModeRequested.current = false;
    try {
      await OnboardingService.markComplete('skip');
    } catch (error) {
      console.error('Error skipping last-period setup:', error);
    }
    setLastPeriodMode(false);
  };

  const importBackupFromCard = () => {
    showConfirm(
      'Import Backup',
      'This will replace your cycle data with the backup data. Private calendar entries are only replaced if the backup includes them. Are you sure you want to continue?',
      async () => {
        try {
          const result = await BackupService.importBackup();
          if (result.cancelled) return;
          if (!result.success) {
            showError('Import Failed', result.message);
            return;
          }
          try {
            await OnboardingService.markComplete('import');
          } catch (error) {
            console.error('Error completing onboarding after import:', error);
          }
          lastPeriodModeRequested.current = false;
          await loadData();
          setLastPeriodMode(false);
          void NotificationService.syncSchedule();
          showSuccess('Import Successful', result.message);
        } catch (error) {
          console.error('Error importing backup:', error);
          showError('Error', 'Failed to import backup');
        }
      },
      undefined,
      'Import',
      'Cancel',
      true
    );
  };

  // Read-only tabs hand off through a typed route intent. Commit the pending
  // intent once, clear the params immediately, and only act after the calendar
  // has loaded so the existing day sheet sees fresh data.
  useEffect(() => {
    const intent = parseCalendarIntent(routeParams.calendarIntent);
    const nonce = parseCalendarIntentNonce(routeParams.calendarIntentAt);
    if (!intent || !nonce) return;
    const key = calendarIntentKey(intent, nonce);
    if (handledIntentKey.current === key) return;
    handledIntentKey.current = key;
    setPendingIntent({ intent, key });
    router.setParams({ calendarIntent: undefined, calendarIntentAt: undefined });
  }, [routeParams.calendarIntent, routeParams.calendarIntentAt]);

  useEffect(() => {
    if (!pendingIntent) return;
    let cancelled = false;
    const { intent, key } = pendingIntent;
    const generation = intentRunGeneration.current;

    // A tab can stay mounted while unfocused. Tie the action to the real focus
    // lifecycle so leaving during a read cannot open a sheet on another tab or
    // reopen it on return.
    const isActive = () =>
      !cancelled &&
      focusedRef.current &&
      generation === intentRunGeneration.current;

    // Read fresh calendar data before acting: the tab may already hold stale
    // state from an earlier focus, and the existing day sheet must show the
    // user's latest saved entry.
    const run = async () => {
      try {
        let applied = await loadData();
        if (!applied && isActive()) applied = await loadData();
        if (!isActive()) {
          setPendingIntent((current) => (current?.key === key ? null : current));
          return;
        }
        if (!applied) return;
      } catch (error) {
        console.error('Error loading calendar before intent:', error);
        if (isActive()) {
          setPendingIntent((current) => (current?.key === key ? null : current));
        }
        return;
      }

      if (!isActive()) return;
      if (intent === 'today') {
        void handleDayPress(new Date());
      } else if (intent === 'last-period') {
        void startLastPeriodFromCard();
      } else {
        importBackupFromCard();
      }
      setPendingIntent((current) => (current?.key === key ? null : current));
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [pendingIntent]);

  const toggleModalSymptom = (symptomId: string) => {
    if (!editingData || savingRef.current || dialogVisible) return;

    setEditingData({
      ...editingData,
      symptoms: editingData.symptoms.includes(symptomId)
        ? editingData.symptoms.filter(id => id !== symptomId)
        : [...editingData.symptoms, symptomId]
    });
  };

  const toggleModalPeriod = () => {
    if (!editingData || savingRef.current || dialogVisible) return;
    setEditingData({
      ...editingData,
      isPeriod: !editingData.isPeriod,
      flowLevel: !editingData.isPeriod ? editingData.flowLevel : '',
    });
  };

  const toggleModalFlow = (levelId: string) => {
    if (!editingData || savingRef.current || dialogVisible) return;
    setEditingData({
      ...editingData,
      flowLevel: editingData.flowLevel === levelId ? '' : levelId,
    });
  };

  const toggleModalOvulation = () => {
    if (!editingData || savingRef.current || dialogVisible) return;
    setEditingData({
      ...editingData,
      isOvulation: !editingData.isOvulation,
    });
  };

  // Mood auto-saves on every tap, while the rest of the modal still goes
  // through the explicit Save button.
  const handleModalMoodChange = async (next: MoodValue) => {
    if (!editingData || savingRef.current || dialogVisible) return;
    const dateKey = editingData.date;
    const generation = entryGenerationRef.current;
    const revision = ++moodSaveRevision.current;
    const nextValues: MoodEntryValues = {
      mood: primaryMoodId(next.tags),
      valence: next.valence,
      tags: next.tags,
    };

    setEditingData({
      ...editingData,
      mood: nextValues.mood,
      moodValence: nextValues.valence,
      moodTags: nextValues.tags,
    });
    setMoodSaved(false);
    setMoodStatus('saving');
    if (moodSavedTimer.current) clearTimeout(moodSavedTimer.current);
    const save = moodSaveQueue.current.then(async () => {
      await DataService.saveMoodData(dateKey, {
        mood: nextValues.mood,
        moodValence: nextValues.valence,
        moodTags: nextValues.tags,
      });
      // Clearing a mood can remove the day's row entirely; reload so the
      // calendar's day marks are up to date when the modal closes.
      await loadData();
      void NotificationService.syncSchedule();
      // A quick reopen may already be showing another day by the time this
      // write settles; never let it replace that entry's persisted mood.
      if (generation !== entryGenerationRef.current) return;
      // This selection is now the persisted meaning, even when a newer tap is
      // already queued; a later failure keeps that newer draft dirty.
      persistedMoodRef.current = nextValues;
      // Only acknowledge the latest selection in the still-open entry.
      if (revision !== moodSaveRevision.current) return;
      setPersistedMood(nextValues);
      setMoodStatus('saved');
      setMoodSaved(true);
      setSaveError('');
      if (moodSavedTimer.current) clearTimeout(moodSavedTimer.current);
      moodSavedTimer.current = setTimeout(() => {
        setMoodSaved(false);
        setMoodStatus(current => current === 'saved' ? 'idle' : current);
      }, 2000);
    });
    moodSaveQueue.current = save.catch(() => {
      if (generation !== entryGenerationRef.current) return;
      if (revision !== moodSaveRevision.current) return;
      // An earlier queued write may have succeeded; compare against the last
      // value that actually reached storage, not the optimistic draft.
      const persistedAfterFailure = persistedMoodRef.current;
      setPersistedMood(persistedAfterFailure);
      setMoodSaved(false);
      if (moodValuesEqual(nextValues, persistedAfterFailure)) {
        // A prior write already stored this exact mood; nothing was lost.
        setMoodStatus('idle');
        setSaveError('');
        return;
      }
      setMoodStatus('error');
      setSaveError('Mood could not be saved. Tap Save day to try again.');
    });
    await moodSaveQueue.current;
  };

  const getDaysInMonth = (date: Date) => {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (date: Date) => {
    const firstDay = new Date(date.getFullYear(), date.getMonth(), 1).getDay();
    return firstDay === 0 ? 6 : firstDay - 1;
  };

  const getCalendarRows = (date: Date) => {
    const daysInMonth = getDaysInMonth(date);
    const firstDay = getFirstDayOfMonth(date);
    const totalCells = firstDay + daysInMonth;
    return Math.ceil(totalCells / 7);
  };

  const getCalendarHeight = (date: Date) => {
    const rows = getCalendarRows(date);
    const dayRowHeight = 44;
    const headerHeight = 26;
    const padding = 6;
    return headerHeight + rows * dayRowHeight + padding;
  };

  const formatDateKey = (date: Date) => {
    return DataService.formatDateKey(date);
  };

  const isPeriodDay = (date: Date) => {
    return periodDates.includes(formatDateKey(date));
  };

  const isNoPeriodDay = (date: Date) => {
    return noPeriodDates.includes(formatDateKey(date));
  };

  const isOvulationDay = (date: Date) => {
    return ovulationDates.includes(formatDateKey(date));
  };

  const isPredictedPeriod = (date: Date) => {
    return predictedPeriodKeys.has(formatDateKey(date));
  };

  const isPredictedOvulationDay = (date: Date) => {
    return predictedOvulationKeys.has(formatDateKey(date));
  };

  const isFertileWindowDay = (date: Date) => {
    return fertileWindowKeys.has(formatDateKey(date));
  };

  const formatPredictionDate = (dateKey: string) => {
    return parseDateKey(dateKey).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatShortDate = (dateKey: string) => {
    return parseDateKey(dateKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const daysUntilLabel = (dateKey: string) => {
    const days = daysBetween(parseDateKey(formatDateKey(new Date())), parseDateKey(dateKey));
    if (days < 0) return expectedPeriodLabel(days);
    if (days === 0) return 'Expected today';
    return days === 1 ? 'in 1 day' : `in ${days} days`;
  };

  const getOvulationHint = (date: Date): string | null => {
    const key = formatDateKey(date);
    if (predictedOvulationKeys.has(key)) return 'Predicted ovulation day';
    if (fertileWindowKeys.has(key)) return 'Within the predicted fertile window';
    return null;
  };

  const [nextMonthDate, setNextMonthDate] = useState<Date | null>(null);

  const navigateMonth = (direction: 'prev' | 'next') => {
    if (isAnimating) return;
    
    // Calculate the target date before starting animation
    const targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + (direction === 'prev' ? -1 : 1), 1);
    if (reducedMotion) {
      setCurrentDate(targetDate);
      return;
    }
    
    const targetHeight = getCalendarHeight(targetDate);
    
    setIsAnimating(true);
    setNextMonthDate(targetDate);
    
    const slideOutDistance = direction === 'next' ? -screenWidth : screenWidth;
    const slideInStartDistance = direction === 'next' ? screenWidth : -screenWidth;
    
    // Reset next month position
    nextMonthAnim.setValue(slideInStartDistance);
    
    // Animate current month out, next month in, and height change
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: slideOutDistance,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(nextMonthAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(heightAnim, {
        toValue: targetHeight,
        duration: 300,
        useNativeDriver: false,
      }),
    ]).start(() => {
      // Update the current date to the target date
      setCurrentDate(targetDate);
      setCalendarHeight(targetHeight);
      
      // Reset animation values smoothly
      requestAnimationFrame(() => {
        slideAnim.setValue(0);
        nextMonthAnim.setValue(screenWidth);
        setIsAnimating(false);
        setNextMonthDate(null);
      });
    });
  };

  const panResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (evt, gestureState) => {
      return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && Math.abs(gestureState.dx) > 20;
    },
    onPanResponderGrant: () => {
      // Gesture started
    },
    onPanResponderMove: () => {
      // Handle move if needed for visual feedback
    },
    onPanResponderRelease: (evt, gestureState) => {
      const swipeThreshold = 50;
      
      if (Math.abs(gestureState.dx) > swipeThreshold) {
        if (gestureState.dx > 0) {
          // Swipe right - go to previous month
          navigateMonth('prev');
        } else {
          // Swipe left - go to next month
          navigateMonth('next');
        }
      }
    },
    onPanResponderTerminationRequest: () => true,
  });

  const renderCalendarDays = (date: Date) => {
    const daysInMonth = getDaysInMonth(date);
    const firstDay = getFirstDayOfMonth(date);
    const days = [];

    // Empty cells for days before month starts
    for (let i = 0; i < firstDay; i++) {
      days.push(<View key={`empty-${i}`} style={styles.emptyDay} />);
    }

    // Days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      const dayDate = new Date(date.getFullYear(), date.getMonth(), day);
      const dayKey = formatDateKey(dayDate);
      const isToday = dayKey === formatDateKey(new Date());
      const isPeriod = isPeriodDay(dayDate);
      const isNoPeriod = isNoPeriodDay(dayDate);
      const isPredicted = isPredictedPeriod(dayDate);
      const isOvulation = isOvulationDay(dayDate);
      const isPredictedOvulation = !isOvulation && isPredictedOvulationDay(dayDate);
      const isFertile = isFertileWindowDay(dayDate);
      const hasData = hasDataForDate(dayDate);

      const DayComponent = TouchableOpacity;

      days.push(
        <DayComponent
          key={day}
          testID={`calendar-day-${dayKey}`}
          accessibilityRole="button"
          accessibilityLabel={`${dayDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${isToday ? ', today' : ''}${isPeriod ? ', period' : isPredicted ? ', predicted period' : ''}${isOvulation ? ', ovulation recorded' : isFertile ? ', estimated fertile window' : ''}${isNoPeriod ? ', entry logged' : ''}${lastPeriodMode ? ', set as last period start' : ''}`}
          style={[styles.dayCell, hasData && styles.clickableDay]}
          onPress={() => handleDayPress(dayDate, { lastPeriodStart: lastPeriodMode })}
          activeOpacity={0.7}>
          <View style={styles.dayDiscWrap}>
            {isToday && (
              <View testID={`calendar-today-${dayKey}`} style={styles.todayMarker} />
            )}
            <View
              style={[
                styles.dayInner,
                isPredicted && styles.predictedDay,
                isFertile && styles.fertileWindowDay,
                isPeriod && styles.periodDay,
              ]}>
              <Text
                style={[
                  styles.dayText,
                  isPeriod && styles.periodText,
                  isNoPeriod && styles.noPeriodText,
                  isPredicted && styles.predictedText,
                  isFertile && !isPeriod && styles.fertileText,
                  isToday && !isPeriod && styles.todayText,
                ]}>
                {day}
              </Text>
              {isOvulation && (
                <View
                  testID={`calendar-ovulation-recorded-${dayKey}`}
                  style={styles.ovulationDot}
                />
              )}
              {isPredictedOvulation && (
                <View
                  testID={`calendar-ovulation-predicted-${dayKey}`}
                  style={[styles.ovulationDot, styles.ovulationDotPredicted]}
                />
              )}
              {isNoPeriod && !isFertile && !isOvulation && (
                <View
                  testID={`calendar-day-mark-${dayKey}`}
                  style={styles.noPeriodDot}
                />
              )}
            </View>
          </View>
        </DayComponent>
      );
    }

    return days;
  };

  const renderCalendarContent = (date: Date) => (
    <>
      {/* Day headers */}
      <View style={styles.dayHeaders}>
        {DAYS.map(day => (
          <Text key={day} style={styles.dayHeader}>
            {day}
          </Text>
        ))}
      </View>

      {/* Calendar grid */}
      <View style={styles.calendarGrid}>
        {renderCalendarDays(date)}
      </View>
    </>
  );

  const styles = createStyles(theme);

  const currentCycleOvulation = forecast?.currentCycleOvulation ?? null;
  const recordedOvulationDays =
    forecast?.ovulationDays.filter((day) => day <= formatDateKey(new Date())) ?? [];
  const lastRecordedOvulation = recordedOvulationDays.length
    ? recordedOvulationDays[recordedOvulationDays.length - 1]
    : null;
  // The grid marks every recorded ovulation; show the same latest mark in the
  // card when the open cycle has no record of its own.
  const recordedOvulation = currentCycleOvulation ?? lastRecordedOvulation;
  const recordedOvulationLabel = currentCycleOvulation
    ? 'Recorded ovulation'
    : 'Last recorded ovulation';
  const nextCycleForecast = forecast?.cycles[0] ?? null;
  const now = new Date();
  const isViewingCurrentMonth =
    currentDate.getFullYear() === now.getFullYear() &&
    currentDate.getMonth() === now.getMonth();

  return (
    <View style={styles.container}>
      <ScreenFade>
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
          <ScreenHeader
            title="Your cycle"
            subtitle={lastPeriodMode ? 'Tap the first day of your last period' : 'Tap a day to make a note'}
            icon={<CalendarIcon size={21} color={theme.colors.primary} />}
          />
          {lastPeriodMode && (
            <Card testID="calendar-first-run-banner" tone="tint" style={styles.firstRunBanner}>
              <View style={styles.firstRunBannerRow}>
                <IconTile tone="primary" size={34}>
                  <CalendarIcon size={16} color={theme.colors.primary} />
                </IconTile>
                <View style={styles.firstRunBannerCopy}>
                  <Text style={[typography.rowTitle, { color: theme.colors.text }]}>
                    Set up your last period
                  </Text>
                  <Text style={[typography.caption, styles.firstRunBannerBody, { color: theme.colors.textSecondary }]}>
                    Tap the day your last period started. Just the first day is enough for now.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                testID="calendar-first-run-cancel"
                accessibilityRole="button"
                onPress={skipLastPeriod}
                style={styles.firstRunSkip}>
                <Text style={[typography.caption, styles.firstRunSkipText, { color: theme.colors.primaryText }]}>
                  Skip for now
                </Text>
              </TouchableOpacity>
            </Card>
          )}
          {!lastPeriodMode && forecast && periodDates.length === 0 && (
            <Card testID="calendar-welcome" style={{ marginHorizontal: spacing.xxl, marginBottom: spacing.base }}>
              <EmptyState
                plain
                title="Your journal starts here"
                body="Start with the first day of your last period so your forecasts have a real anchor. Or log how you feel today."
              />
              <View style={styles.welcomeActions}>
                <PrimaryButton
                  testID="calendar-start-last-period"
                  title="Start with my last period"
                  onPress={startLastPeriodFromCard}
                />
                <PrimaryButton
                  testID="calendar-log-today"
                  title="Log today"
                  variant="secondary"
                  onPress={() => handleDayPress(new Date())}
                />
                <TouchableOpacity
                  testID="calendar-import-backup"
                  accessibilityRole="button"
                  onPress={importBackupFromCard}
                  style={styles.welcomeLink}>
                  <Text style={[typography.caption, { color: theme.colors.primaryText }]}>
                    Import a backup
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[typography.caption, styles.welcomePrivacy, { color: theme.colors.textSecondary }]}>
                Stays on this device. Backups are the only way to restore it.
              </Text>
            </Card>
          )}

          <View style={styles.calendarCard}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                testID="calendar-prev-month"
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                style={styles.monthButton}
                onPress={() => navigateMonth('prev')}>
                <ChevronLeft size={19} color={theme.colors.primary} />
              </TouchableOpacity>
              <Text testID="calendar-month-label" style={[typography.cardTitle, styles.monthYear]}>
                {MONTHS[currentDate.getMonth()]} {currentDate.getFullYear()}
              </Text>
              <TouchableOpacity
                testID="calendar-next-month"
                accessibilityRole="button"
                accessibilityLabel="Next month"
                style={styles.monthButton}
                onPress={() => navigateMonth('next')}>
                <ChevronRight size={19} color={theme.colors.primary} />
              </TouchableOpacity>
            </View>

            {isViewingCurrentMonth && (
              <Text testID="calendar-today-caption" style={[typography.micro, styles.todayCaption]}>
                <Text style={styles.todayCaptionLabel}>TODAY</Text>
                {' · '}
                {now
                  .toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })
                  .toUpperCase()}
              </Text>
            )}
            {!isViewingCurrentMonth && (
              <TouchableOpacity testID="calendar-return-today" accessibilityRole="button" onPress={() => !isAnimating && setCurrentDate(new Date())} style={styles.returnToday}>
                <Text style={[typography.caption, { color: theme.colors.today }]}>Back to today</Text>
              </TouchableOpacity>
            )}

            <Animated.View
              style={[styles.calendarViewport, { height: heightAnim }]}
              {...panResponder.panHandlers}>
              <Animated.View
                style={[
                  styles.calendar,
                  { height: calendarHeight },
                  { transform: [{ translateX: slideAnim }] },
                ]}>
                {renderCalendarContent(currentDate)}
              </Animated.View>

              {isAnimating && nextMonthDate && (
                <Animated.View
                  style={[
                    styles.calendar,
                    styles.nextMonthCalendar,
                    { height: getCalendarHeight(nextMonthDate) },
                    { transform: [{ translateX: nextMonthAnim }] },
                  ]}>
                  {renderCalendarContent(nextMonthDate)}
                </Animated.View>
              )}
            </Animated.View>

            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.colors.primary }]} />
                <Text style={styles.legendText}>Period</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.colors.textTertiary }]} />
                <Text style={styles.legendText}>No Period</Text>
              </View>
              <View style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: 'transparent', borderWidth: 1.3, borderColor: theme.colors.primary },
                  ]}
                />
                <Text style={styles.legendText}>Predicted</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.colors.teal }]} />
                <Text style={styles.legendText}>Ovulation</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.colors.tealSoft, borderWidth: 1, borderColor: theme.colors.teal }]} />
                <Text style={styles.legendText}>Fertile window</Text>
              </View>
              <View style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: 'transparent', borderWidth: 1.3, borderColor: theme.colors.today },
                  ]}
                />
                <Text style={styles.legendText}>Today</Text>
              </View>
            </View>
          </View>

          {futurePeriods.length > 0 && (
            <>
              <SectionHeader
                title="PERIOD ESTIMATES"
                meta="Next 3"
                dotColor={theme.colors.primary}
              />
              <Card style={styles.sectionCard} padding={14}>
                <View style={styles.predictionInfo}>
                  {futurePeriods.slice(0, 3).map((periodStart, index, shown) => {
                    const isLast = index === shown.length - 1;
                    return (
                      <View
                        key={periodStart}
                        style={[
                          styles.predictionInfoItem,
                          isLast && styles.predictionInfoItemLast,
                        ]}>
                        <Text style={styles.predictionInfoLabel}>
                          {formatPredictionDate(periodStart)}
                        </Text>
                        <Text testID={`calendar-period-estimate-${periodStart}`} style={styles.predictionInfoValue}>
                          {daysUntilLabel(periodStart)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                {forecast?.stats.cycleLengthBasis === 'standard' && (
                  <Text testID="calendar-period-estimate-basis" style={styles.predictionNote}>
                    Estimated from a standard {forecast.stats.averageCycleLength}-day cycle until your next period.
                  </Text>
                )}
                {forecast && (
                  <Text testID="calendar-period-length-basis" style={styles.predictionNote}>
                    {forecast.stats.periodLength.basis === 'recorded'
                      ? `Predicted spans use the median of your last ${forecast.stats.periodLength.sampleSize} ${
                          forecast.stats.periodLength.sampleSize === 1 ? 'period' : 'periods'
                        } (${forecast.stats.periodLength.predictionDays} days).`
                      : `Predicted spans use a standard ${forecast.stats.periodLength.predictionDays}-day estimate until you log ${
                          forecast.stats.periodLength.sampleSize > 0
                            ? 'one more complete period'
                            : 'two complete periods'
                        }.`}
                    {forecast.stats.periodLength.clamped
                      ? ' Recent periods were outside the usual range, so the span is capped.'
                      : ''}
                  </Text>
                )}
              </Card>
            </>
          )}

          <SectionHeader
            title="FERTILITY FORECAST"
            meta="Wellness estimate"
            dotColor={OVULATION_COLOR}
          />
          <Card style={styles.sectionCard} padding={14} testID="calendar-fertility-card">
            {recordedOvulation || nextCycleForecast ? (
              <View style={styles.predictionInfo}>
                {recordedOvulation && (
                  <View
                    style={[
                      styles.predictionInfoItem,
                      !nextCycleForecast && styles.predictionInfoItemLast,
                    ]}>
                    <Text style={styles.predictionInfoLabel}>{recordedOvulationLabel}</Text>
                    <Text testID="calendar-recorded-ovulation" style={styles.fertilityValue}>
                      {formatShortDate(recordedOvulation)}
                    </Text>
                  </View>
                )}
                {nextCycleForecast && (
                  <>
                    <View style={styles.predictionInfoItem}>
                      <Text style={styles.predictionInfoLabel}>
                        {nextCycleForecast.isCurrentCycle
                          ? 'Ovulation expected'
                          : 'Next ovulation'}
                      </Text>
                      <Text testID="calendar-next-ovulation" style={styles.fertilityValue}>
                        {formatShortDate(nextCycleForecast.ovulationDate)} ·{' '}
                        {daysUntilLabel(nextCycleForecast.ovulationDate)}
                      </Text>
                    </View>
                    <View style={[styles.predictionInfoItem, styles.predictionInfoItemLast]}>
                      <Text style={styles.predictionInfoLabel}>Fertile window</Text>
                      <Text testID="calendar-fertile-window" style={styles.fertilityValue}>
                        {formatShortDate(nextCycleForecast.windowStart)} –{' '}
                        {formatShortDate(nextCycleForecast.windowEnd)}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            ) : (
              <Text testID="calendar-fertility-empty" style={styles.fertilityEmpty}>
                {forecast && forecast.futurePeriodStarts.length === 0
                  ? 'Track a period to see fertility forecasts!'
                  : 'No upcoming fertile window right now.'}
              </Text>
            )}
            {nextCycleForecast && (
              <Text style={styles.fertilityNote}>
                {forecast?.stats.basis === 'recorded'
                  ? 'Personalized from your recorded cycles'
                  : 'Estimated from a standard cycle'}
                {' · wellness estimate, not a contraceptive method'}
              </Text>
            )}
          </Card>
        </ScrollView>
      </ScreenFade>

      {/* Non-blocking saved feedback sits over the Calendar scene, above the
          tab bar, and never intercepts taps. */}
      {savedFeedback && (
        <View pointerEvents="none" style={styles.savedFeedbackWrap}>
          <View
            testID="calendar-saved-feedback"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.savedFeedback}>
            <View style={styles.savedFeedbackIcon}>
              <Check size={16} color={theme.colors.successText} />
            </View>
            <View style={styles.savedFeedbackCopy}>
              <Text style={[typography.rowTitle, { color: theme.colors.text }]}>
                {savedFeedback.title}
              </Text>
              {savedFeedback.detail ? (
                <Text style={[typography.caption, styles.savedFeedbackDetail]}>
                  {savedFeedback.detail}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      )}

      {/* Day Details Modal */}
      <Sheet
        visible={modalVisible}
        onClose={requestCloseModal}
        onDismiss={handleSheetDismiss}
        testID="day-modal"
        closeTestID="day-modal-close"
        busy={saving}
        dialogOpen={dialogVisible}
        dialog={<DialogComponent inline />}
        title={selectedDateData?.date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) ?? 'Daily entry'}
        subtitle={entryMode === 'last-period'
          ? 'Mark your last period start · Save below'
          : 'Mood saves as you go · Save your other changes below'}
        footer={<>
          {hasUnsavedChanges ? (
            <View testID="day-modal-unsaved-status" style={styles.unsavedRow}>
              <View style={styles.unsavedCopy}>
                <View style={[styles.unsavedDot, { backgroundColor: theme.colors.warning }]} />
                <Text
                  accessibilityLiveRegion="polite"
                  style={[typography.caption, styles.unsavedText, { color: theme.colors.warningText }]}>
                  {dailyDirtyGroups.length > 0
                    ? `Unsaved changes · ${unsavedChangesSummary(dailyDirtyGroups)}`
                    : moodStatus === 'saving'
                      ? 'Mood saving…'
                      : 'Mood not saved'}
                </Text>
              </View>
              {dailyDirtyGroups.length > 0 && moodStatusLabel ? (
                <Text
                  testID="day-modal-mood-status"
                  accessibilityLiveRegion="polite"
                  style={[
                    typography.caption,
                    styles.unsavedMoodStatus,
                    {
                      color:
                        moodStatusLabel === 'Mood saved'
                          ? theme.colors.successText
                          : moodStatusLabel === 'Mood not saved'
                            ? theme.colors.error
                            : theme.colors.warningText,
                    },
                  ]}>
                  {moodStatusLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
          {saveError ? <Text accessibilityRole="alert" style={{ color: theme.colors.error, marginBottom: spacing.sm }}>{saveError}</Text> : null}
          <PrimaryButton
            testID="day-modal-save"
            title={saving ? 'Saving…' : entryMode === 'last-period' ? 'Save last period' : 'Save day'}
            loading={saving}
            onPress={saveModalData}
            icon={<Check size={18} color={theme.colors.white} />}
          />
        </>}>
              {entryMode === 'last-period' && (
                <View
                  testID="day-modal-first-run-hint"
                  style={[styles.firstRunSheetHint, { backgroundColor: theme.colors.primarySoft }]}>
                  <Text style={[typography.caption, { color: theme.colors.primaryText }]}>
                    This will be saved as the first day of your last period. You can add the other days later.
                  </Text>
                </View>
              )}

              {/* Period first: the one-tap state plus optional flow. */}
              <Card style={styles.modalCard} padding={16}>
                <View style={styles.periodHeader}>
                  <Text style={styles.periodTitle}>Period</Text>
                  <TouchableOpacity
                    testID="day-modal-period-toggle"
                    accessibilityRole="switch"
                    accessibilityState={{ checked: Boolean(editingData?.isPeriod) }}
                    aria-checked={Boolean(editingData?.isPeriod)}
                    accessibilityLabel="Period day"
                    style={styles.periodSwitch}
                    onPress={toggleModalPeriod}>
                    <Text style={[styles.periodSwitchText, editingData?.isPeriod && styles.periodSwitchTextOn]}>
                      {editingData?.isPeriod ? 'On' : 'Off'}
                    </Text>
                    <View style={[styles.switchTrack, editingData?.isPeriod && styles.switchTrackOn]}>
                      <View style={[styles.switchThumb, editingData?.isPeriod && styles.switchThumbOn]} />
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Flow Level: only while Period is on. Re-tapping clears it. */}
                {editingData?.isPeriod && (
                  <View style={styles.flowSection}>
                    <Text style={styles.flowSectionTitle}>FLOW · OPTIONAL</Text>
                    <View style={styles.flowButtons}>
                      {FLOW_LEVELS.map(level => (
                        <TouchableOpacity
                          key={level.id}
                          testID={`day-modal-flow-${level.id}`}
                          accessibilityRole="radio"
                          accessibilityLabel={`Flow: ${level.label}`}
                          accessibilityState={{ checked: editingData.flowLevel === level.id }}
                          style={[
                            styles.flowButton,
                            editingData.flowLevel === level.id && styles.flowButtonActive
                          ]}
                          onPress={() => toggleModalFlow(level.id)}>
                          <Text style={[
                            styles.flowButtonText,
                            editingData.flowLevel === level.id && styles.flowButtonTextActive
                          ]}>
                            {level.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </Card>

              {/* Mood (auto-saves on every tap); feelings collapse by default. */}
              <MoodPicker
                key={editingData?.date ?? 'none'}
                valence={editingData?.moodValence || 0}
                tags={editingData?.moodTags || []}
                saved={moodSaved}
                onChange={handleModalMoodChange}
                testIDPrefix="day-modal-mood"
                compact
                collapsibleFeelings
                feelingsResetKey={editingData?.date}
              />

              {/* Symptoms */}
              <Card style={styles.modalCard} padding={16}>
                <Text style={styles.modalCardTitle}>Symptoms</Text>
                <View style={styles.symptomsGrid}>
                  {SYMPTOMS.map(symptom => (
                    <TouchableOpacity
                      key={symptom.id}
                      testID={`day-modal-symptom-${symptom.id}`}
                      accessibilityRole="checkbox"
                      accessibilityLabel={symptom.label}
                      accessibilityState={{ checked: Boolean(editingData?.symptoms.includes(symptom.id)) }}
                      style={[
                        styles.symptomChip,
                        editingData?.symptoms.includes(symptom.id) && styles.symptomChipSelected,
                      ]}
                      onPress={() => toggleModalSymptom(symptom.id)}>
                      <Text style={[
                        styles.symptomText,
                        editingData?.symptoms.includes(symptom.id) && styles.symptomTextSelected,
                      ]}>
                        {symptom.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </Card>

              {/* Ovulation */}
              <Card style={styles.modalCard} padding={16}>
                <Text style={styles.modalCardTitle}>Ovulation</Text>
                <TouchableOpacity
                  testID="day-modal-ovulation-toggle"
                  accessibilityRole="switch"
                  accessibilityLabel="Ovulation recorded"
                  accessibilityState={{ checked: Boolean(editingData?.isOvulation) }}
                  style={[styles.ovulationButton, editingData?.isOvulation && styles.ovulationButtonActive]}
                  onPress={toggleModalOvulation}>
                  <Egg size={19} color={editingData?.isOvulation ? theme.colors.onPrimary : theme.colors.teal} />
                  <Text style={[styles.ovulationButtonText, editingData?.isOvulation && styles.ovulationButtonTextActive]}>
                    {editingData?.isOvulation ? 'Ovulation Day' : 'No Ovulation'}
                  </Text>
                </TouchableOpacity>
                {!editingData?.isOvulation && selectedDateData && getOvulationHint(selectedDateData.date) && (
                  <Text testID="day-modal-ovulation-hint" style={styles.ovulationHint}>
                    {getOvulationHint(selectedDateData.date)}
                  </Text>
                )}
              </Card>
      </Sheet>
      <DialogComponent />
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  savedFeedbackWrap: {
    position: 'absolute',
    left: spacing.xxl,
    right: spacing.xxl,
    bottom: spacing.base,
    zIndex: 30,
    elevation: 30,
  },
  savedFeedback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 11,
    ...cardShadow(theme),
  },
  savedFeedbackIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedFeedbackCopy: {
    flex: 1,
    minWidth: 0,
  },
  savedFeedbackDetail: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 10.5,
    lineHeight: 15,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  welcomeActions: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  welcomeLink: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.button,
  },
  welcomePrivacy: {
    marginTop: spacing.sm,
    textAlign: 'center',
    lineHeight: 16,
  },
  firstRunBanner: {
    marginHorizontal: spacing.xxl,
    marginBottom: spacing.base,
    gap: spacing.xs,
  },
  firstRunBannerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.base,
  },
  firstRunBannerCopy: {
    flex: 1,
    gap: 2,
  },
  firstRunBannerBody: {
    lineHeight: 17,
  },
  firstRunSkip: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.base,
  },
  firstRunSkipText: {
    fontWeight: '700',
  },
  firstRunSheetHint: {
    borderRadius: radii.card,
    padding: spacing.base,
    marginBottom: spacing.base,
  },
  unsavedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  unsavedCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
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
  unsavedMoodStatus: {
    fontWeight: '700',
    flexShrink: 0,
  },
  unsavedDialogNote: {
    marginTop: spacing.base,
    textAlign: 'center',
    fontWeight: '700',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  calendarCard: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 11,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...cardShadow(theme),
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  monthButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthYear: {
    fontFamily: 'Fraunces_500Medium',
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '500',
    letterSpacing: -0.2,
    color: theme.colors.text,
    flexShrink: 1,
    textAlign: 'center',
  },
  returnToday: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  todayCaption: {
    alignSelf: 'center',
    overflow: 'hidden',
    textAlign: 'center',
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.2,
    color: theme.colors.textTertiary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: 4,
  },
  todayCaptionLabel: {
    color: theme.colors.primary,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  calendarViewport: {
    overflow: 'hidden',
  },
  calendar: {
    backgroundColor: 'transparent',
  },
  nextMonthCalendar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  dayHeaders: {
    flexDirection: 'row',
    paddingBottom: 5,
  },
  dayHeader: {
    flex: 1,
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
    color: theme.colors.textTertiary,
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 3,
  },
  emptyDay: {
    width: '14.2857%',
    height: 39,
  },
  dayCell: {
    width: '14.2857%',
    height: 39,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayDiscWrap: {
    width: 41,
    height: 41,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  dayInner: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    // Keep an opaque base background and clipping: on Android (Fabric) a view
    // that starts transparent and later gets an opaque background can lose its
    // borderRadius, drawing squares. The today ring is a sibling outside this.
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
  },
  dayText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
    color: theme.colors.text,
  },
  todayMarker: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 41,
    height: 41,
    borderRadius: 20.5,
    borderWidth: 1.6,
    borderColor: theme.colors.today,
    backgroundColor: 'transparent',
  },
  todayText: {
    color: theme.colors.today,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
  },
  periodDay: {
    backgroundColor: theme.colors.primary,
  },
  periodText: {
    color: theme.colors.onPrimary,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  noPeriodText: {
    color: theme.colors.textSecondary,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
  },
  noPeriodDot: {
    position: 'absolute',
    bottom: 0,
    left: '50%',
    marginLeft: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.textTertiary,
    opacity: 0.8,
  },
  predictedDay: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1.3,
    borderColor: theme.colors.primary,
  },
  predictedText: {
    color: theme.colors.primaryText,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  fertileWindowDay: {
    backgroundColor: theme.colors.tealSoft,
  },
  fertileText: {
    color: theme.colors.tealText,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  ovulationDot: {
    position: 'absolute',
    bottom: 1,
    left: '50%',
    marginLeft: -2.25,
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    backgroundColor: theme.colors.teal,
  },
  ovulationDotPredicted: {
    backgroundColor: 'transparent',
    borderWidth: 1.3,
    borderColor: theme.colors.teal,
  },
  legendTodayDot: {
    backgroundColor: 'transparent',
    borderWidth: 1.3,
    borderColor: theme.colors.today,
  },
  fertilityValue: {
    fontFamily: 'Fraunces_500Medium',
    fontSize: 14.5,
    fontWeight: '500',
    color: theme.colors.tealText,
    flexShrink: 1,
    textAlign: 'right',
  },
  fertilityNote: {
    fontFamily: 'Fraunces_500Medium_Italic',
    fontSize: 10.5,
    lineHeight: 15,
    color: theme.colors.textTertiary,
    marginTop: 6,
  },
  fertilityEmpty: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 11.5,
    lineHeight: 17,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 8,
  },
  ovulationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  ovulationButtonActive: {
    backgroundColor: theme.colors.tealSoft,
    borderColor: theme.colors.teal,
  },
  ovulationButtonText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
    color: theme.colors.textSecondary,
    marginLeft: 9,
  },
  ovulationButtonTextActive: {
    color: theme.colors.tealText,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  ovulationHint: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 10.5,
    lineHeight: 15,
    color: theme.colors.textTertiary,
    marginTop: 7,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 6,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    marginTop: 6,
    paddingTop: 9,
    paddingHorizontal: 4,
  },
  legendItem: {
    width: '31.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendText: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 9.5,
    color: theme.colors.textSecondary,
  },
  sectionCard: {
    marginHorizontal: 22,
    marginTop: 0,
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    paddingVertical: 4,
  },
  predictionInfo: {
    gap: 0,
  },
  predictionInfoItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  predictionInfoItemLast: {
    borderBottomWidth: 0,
  },
  predictionInfoLabel: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 11.5,
    flexShrink: 1,
    color: theme.colors.textSecondary,
  },
  predictionInfoValue: {
    fontFamily: 'Fraunces_500Medium',
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.primaryText,
  },
  predictionNote: {
    fontFamily: 'Fraunces_500Medium_Italic',
    fontSize: 10.5,
    lineHeight: 15,
    color: theme.colors.textTertiary,
    marginTop: 6,
  },
  clickableDay: {
    opacity: 0.9,
  },
  modalCard: {
    backgroundColor: 'transparent',
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    borderRadius: 0,
    marginHorizontal: 20,
    marginVertical: 0,
    paddingHorizontal: 2,
    paddingVertical: 13,
  },
  modalCardTitle: {
    fontFamily: 'Fraunces_500Medium',
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '500',
    letterSpacing: -0.2,
    color: theme.colors.text,
    marginBottom: 10,
  },
  periodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.base,
  },
  periodTitle: {
    fontFamily: 'Fraunces_500Medium',
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '500',
    letterSpacing: -0.2,
    color: theme.colors.text,
    flexShrink: 1,
  },
  periodSwitch: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.base,
  },
  periodSwitchText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 11,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  periodSwitchTextOn: {
    color: theme.colors.primaryText,
  },
  switchTrack: {
    width: 42,
    height: 25,
    borderRadius: radii.pill,
    backgroundColor: theme.colors.cardDeep,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 3,
    justifyContent: 'center',
  },
  switchTrackOn: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  switchThumb: {
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: theme.colors.textTertiary,
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.white,
  },
  flowSection: {
    marginTop: 12,
  },
  flowSectionTitle: {
    ...typography.micro,
    color: theme.colors.textTertiary,
    marginBottom: 8,
  },
  flowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flowButton: {
    flexGrow: 1,
    flexBasis: 72,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  flowButtonActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  flowButtonText: {
    fontFamily: 'DMSans_500Medium',
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  flowButtonTextActive: {
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: theme.colors.primaryText,
  },
  symptomsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  symptomChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  symptomChipSelected: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  symptomEmoji: {
    fontSize: 16,
    marginRight: 6,
  },
  symptomText: {
    fontFamily: 'DMSans_400Regular',
    fontSize: 11.5,
    color: theme.colors.textSecondary,
  },
  symptomTextSelected: {
    color: theme.colors.primaryText,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },

});
