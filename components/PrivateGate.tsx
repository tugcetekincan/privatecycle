import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Lock, ShieldAlert, X } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';
import { radii, spacing, typography } from '@/design/tokens';
import ScreenFade from '@/components/ui/ScreenFade';
import { Card } from '@/components/ui/Card';
import PrivateLockoutPanel from '@/components/PrivateLockoutPanel';
import { usePrivateAccessStatus } from '@/hooks/usePrivateAccessStatus';
import { useDialog } from '@/hooks/useDialog';
import { DataService } from '@/services/DataService';
import {
  PrivateAccessService,
  PRIVATE_ACCESS_UNAVAILABLE_MESSAGE,
} from '@/services/PrivateAccessService';
import { isValidPin, PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '@/services/privateAccess/pin';

interface PrivateGateContextValue {
  lock: () => void;
}

const PrivateGateContext = createContext<PrivateGateContextValue | null>(null);

/** Access the lock action from inside the unlocked private calendar. */
export const usePrivateGate = (): PrivateGateContextValue => {
  const value = useContext(PrivateGateContext);
  if (!value) {
    throw new Error('usePrivateGate must be used inside PrivateGate');
  }
  return value;
};

type GateMode = 'loading' | 'setup' | 'unlock' | 'error';

interface PrivateGateProps {
  children: React.ReactNode;
}

const sanitizePin = (value: string): string =>
  value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);

export default function PrivateGate({ children }: PrivateGateProps) {
  const { theme } = useTheme();
  const { showConfirm, DialogComponent } = useDialog();
  const router = useRouter();

  const [mode, setMode] = useState<GateMode>('loading');
  const [configured, setConfigured] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [setupPin, setSetupPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [enteredPin, setEnteredPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gateUnavailable, setGateUnavailable] = useState(false);

  const unlockedRef = useRef(false);
  const configuredRef = useRef(false);
  const confirmInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pinInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);
  const busyRef = useRef(false);
  const busyTokenRef = useRef(0);
  const initRequestRef = useRef(0);

  const {
    state: accessStatus,
    refresh: refreshAccessStatus,
    announcement,
    readyRef: accessReadyRef,
  } = usePrivateAccessStatus(mode === 'unlock' && !unlocked);

  useEffect(() => {
    unlockedRef.current = unlocked;
  }, [unlocked]);

  useEffect(() => {
    configuredRef.current = configured;
  }, [configured]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
      busyTokenRef.current += 1;
    };
  }, []);

  const initializeGate = useCallback(async () => {
    const request = ++initRequestRef.current;
    setMode('loading');
    setGateUnavailable(false);
    setError('');

    try {
      const isConfigured = await PrivateAccessService.isConfigured();
      if (!mountedRef.current || request !== initRequestRef.current) return;
      setConfigured(isConfigured);
      configuredRef.current = isConfigured;
      setMode(isConfigured ? 'unlock' : 'setup');
    } catch {
      if (!mountedRef.current || request !== initRequestRef.current) return;
      setMode('error');
      setError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
    }
  }, []);

  useEffect(() => {
    void initializeGate();
  }, [initializeGate]);

  // Leaving the app hides the calendar; coming back always requires the PIN.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') return;

      attemptRef.current += 1;
      busyRef.current = false;
      busyTokenRef.current += 1;
      setBusy(false);
      setGateUnavailable(false);
      setEnteredPin('');
      setSetupPin('');
      setConfirmPin('');
      setError('');

      if (unlockedRef.current) {
        unlockedRef.current = false;
        setUnlocked(false);
        setMode(configuredRef.current ? 'unlock' : 'setup');
      }
    });

    return () => subscription.remove();
  }, []);

  // React Native Web's AppState does not consistently report tab visibility.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const handleVisibility = () => {
      if (!document.hidden) return;

      attemptRef.current += 1;
      busyRef.current = false;
      busyTokenRef.current += 1;
      setBusy(false);
      setGateUnavailable(false);
      setEnteredPin('');
      setSetupPin('');
      setConfirmPin('');
      setError('');

      if (unlockedRef.current) {
        unlockedRef.current = false;
        setUnlocked(false);
        setMode(configuredRef.current ? 'unlock' : 'setup');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // The live countdown is visual; locking dismisses the number pad.
  useEffect(() => {
    if (mode === 'unlock' && accessStatus.phase === 'locked') {
      Keyboard.dismiss();
    }
  }, [mode, accessStatus.phase]);

  // Restore the familiar autofocus once the persisted status is known ready.
  useEffect(() => {
    if (mode === 'unlock' && accessStatus.phase === 'ready' && !unlocked) {
      pinInput.current?.focus();
    }
  }, [mode, accessStatus.phase, unlocked]);

  const closeRoute = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/settings');
    }
  }, [router]);

  const handleLock = useCallback(() => {
    attemptRef.current += 1;
    busyTokenRef.current += 1;
    busyRef.current = false;
    setBusy(false);
    setUnlocked(false);
    unlockedRef.current = false;
    setMode(configuredRef.current ? 'unlock' : 'setup');
    setEnteredPin('');
    setError('');
    setGateUnavailable(false);
  }, []);

  const resetPrivateAccess = useCallback(async () => {
    if (busyRef.current) return;
    const token = ++busyTokenRef.current;
    busyRef.current = true;
    setBusy(true);
    try {
      await DataService.clearIntimateData();
      await PrivateAccessService.reset();
      if (!mountedRef.current) return;
      setConfigured(false);
      configuredRef.current = false;
      setUnlocked(false);
      unlockedRef.current = false;
      setMode('setup');
      setSetupPin('');
      setConfirmPin('');
      setEnteredPin('');
      setError('');
      setGateUnavailable(false);
    } catch {
      if (!mountedRef.current) return;
      setMode('error');
      setError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
    } finally {
      if (token === busyTokenRef.current) {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  }, []);

  const handleForgot = useCallback(() => {
    showConfirm(
      'Reset private access',
      'The only way to reset the PIN is to delete every private calendar entry in the app. Existing backup files are not changed. This cannot be undone.',
      resetPrivateAccess,
      undefined,
      'Delete and reset',
      'Cancel',
      true
    );
  }, [resetPrivateAccess, showConfirm]);

  const handleSetup = useCallback(async () => {
    if (busyRef.current) return;
    if (!isValidPin(setupPin)) {
      setError(`Choose a ${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digit PIN.`);
      return;
    }
    if (setupPin !== confirmPin) {
      setError('The PINs do not match.');
      return;
    }

    const token = ++busyTokenRef.current;
    const attempt = ++attemptRef.current;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setGateUnavailable(false);
    try {
      await PrivateAccessService.setupPin(setupPin);
      if (!mountedRef.current) return;
      if (attempt !== attemptRef.current) {
        // The app was backgrounded or locked while the write was in flight.
        // Do not open the calendar; re-read whether a PIN now exists.
        void initializeGate();
        return;
      }
      setConfigured(true);
      configuredRef.current = true;
      setUnlocked(true);
      unlockedRef.current = true;
      setMode('unlock');
      setSetupPin('');
      setConfirmPin('');
    } catch {
      if (!mountedRef.current) return;
      setMode('error');
      setError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
    } finally {
      if (token === busyTokenRef.current) {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  }, [confirmPin, initializeGate, setupPin]);

  const handleUnlock = useCallback(async () => {
    if (busyRef.current) return;
    if (!accessReadyRef.current) return;
    if (!isValidPin(enteredPin)) {
      setError(`Enter your ${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digit PIN.`);
      return;
    }

    const token = ++busyTokenRef.current;
    const attempt = ++attemptRef.current;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setGateUnavailable(false);
    try {
      const result = await PrivateAccessService.verifyPin(enteredPin);
      if (!mountedRef.current || attempt !== attemptRef.current) return;

      if (result.ok) {
        setUnlocked(true);
        unlockedRef.current = true;
        setMode('unlock');
        setEnteredPin('');
        return;
      }

      setEnteredPin('');
      if (result.reason === 'locked') {
        await refreshAccessStatus();
      } else if (result.reason === 'missing') {
        setConfigured(false);
        configuredRef.current = false;
        setMode('setup');
        setError('No PIN is set. Create one to use the private calendar.');
      } else if (result.reason === 'unavailable') {
        setGateUnavailable(true);
        setError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
        await refreshAccessStatus();
      } else {
        setError('Incorrect PIN.');
      }
    } catch {
      if (mountedRef.current && attempt === attemptRef.current) {
        setGateUnavailable(true);
        setError(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);
      }
    } finally {
      if (token === busyTokenRef.current) {
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  }, [enteredPin, refreshAccessStatus, accessReadyRef]);

  const contextValue = useMemo(() => ({ lock: handleLock }), [handleLock]);

  if (unlocked) {
    return (
      <PrivateGateContext.Provider value={contextValue}>
        {children}
      </PrivateGateContext.Provider>
    );
  }

  const styles = createStyles(theme);
  const isSetup = mode === 'setup';
  const accessUnavailable =
    gateUnavailable ||
    mode === 'error' ||
    (mode === 'unlock' && accessStatus.phase === 'unavailable');
  const locked = mode === 'unlock' && accessStatus.phase === 'locked';
  const checkingAccess = mode === 'unlock' && accessStatus.phase === 'loading';
  const lockoutSeconds =
    accessStatus.phase === 'locked'
      ? Math.max(1, Math.ceil(accessStatus.retryAfterMs / 1000))
      : 0;
  const entryDisabled = busy || locked || checkingAccess;
  const retryGate = () => {
    setGateUnavailable(false);
    void initializeGate();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {Platform.OS !== 'ios' ? (
        <Text
          testID="private-lockout-announcement"
          accessibilityLiveRegion="polite"
          style={styles.srOnly}>
          {announcement}
        </Text>
      ) : null}

      <View style={styles.topBar}>
        <TouchableOpacity
          testID="private-gate-close"
          onPress={closeRoute}
          style={styles.closeButton}
          accessibilityRole="button"
          accessibilityLabel="Close private calendar">
          <X size={24} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenFade>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled">
          <Card style={{ width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: 'transparent', borderWidth: 0 }} padding={0}>
          <View style={styles.lockCircle}>
            <View style={[styles.lockRingOuter, { borderColor: theme.colors.border }]} />
            <View style={[styles.lockRingInner, { borderColor: theme.colors.primarySoft, backgroundColor: theme.colors.surface }]}>
              {accessUnavailable ? (
                <ShieldAlert size={26} color={theme.colors.error} />
              ) : (
                <Lock size={26} color={theme.colors.primary} />
              )}
            </View>
          </View>

          <Text style={styles.title}>Private calendar</Text>
          <Text style={styles.subtitle}>
            {mode === 'loading'
              ? 'Checking private access…'
              : accessUnavailable
                ? 'Private access is unavailable.'
                : isSetup
                  ? 'Create a PIN to keep this calendar out of casual view.'
                  : 'Enter your PIN to open the private calendar.'}
          </Text>

          {mode === 'loading' ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.loadingText}>Loading private access…</Text>
            </View>
          ) : accessUnavailable ? (
            <>
              <Text testID="private-pin-error" style={styles.errorText}>
                {PRIVATE_ACCESS_UNAVAILABLE_MESSAGE}
              </Text>
              <TouchableOpacity
                testID="private-pin-retry"
                style={styles.primaryButton}
                onPress={retryGate}
                disabled={busy}
                accessibilityRole="button">
                <Text style={styles.primaryButtonText}>Try again</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="private-error-close"
                style={styles.secondaryButton}
                onPress={closeRoute}
                accessibilityRole="button">
                <Text style={styles.secondaryButtonText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="private-pin-reset"
                style={styles.forgotButton}
                onPress={handleForgot}
                disabled={busy}
                accessibilityRole="button">
                <Text style={styles.forgotText}>Forgot PIN?</Text>
              </TouchableOpacity>
            </>
          ) : isSetup ? (
            <>
              <Text style={styles.label}>CHOOSE A PIN</Text>
              <TextInput
                testID="private-pin-setup-input"
                accessibilityLabel="Choose a PIN"
                style={styles.input}
                value={setupPin}
                onChangeText={value => setSetupPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!busy}
                autoFocus
                placeholder={`${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} digits`}
                placeholderTextColor={theme.colors.textSecondary}
                returnKeyType="next"
                onSubmitEditing={() => confirmInput.current?.focus()}
              />

              <Text style={styles.label}>CONFIRM PIN</Text>
              <TextInput
                ref={confirmInput}
                testID="private-pin-setup-confirm"
                accessibilityLabel="Confirm PIN"
                style={styles.input}
                value={confirmPin}
                onChangeText={value => setConfirmPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!busy}
                placeholder="Repeat the PIN"
                placeholderTextColor={theme.colors.textSecondary}
                returnKeyType="done"
                onSubmitEditing={handleSetup}
              />

              {error ? (
                <Text testID="private-pin-error" style={styles.errorText}>
                  {error}
                </Text>
              ) : null}

              <Text style={styles.warningNote}>
                This PIN locks the screen; it does not encrypt the database. If you forget it,
                the only reset deletes every private calendar entry in the app. Existing backup
                files are not changed.
              </Text>

              <TouchableOpacity
                testID="private-pin-setup-submit"
                style={[styles.primaryButton, busy && styles.buttonDisabled]}
                onPress={handleSetup}
                disabled={busy}
                accessibilityRole="button">
                {busy ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Create PIN</Text>
                )}
              </TouchableOpacity>

              {Platform.OS === 'web' && (
                <Text style={styles.webNote}>
                  Web preview: this PIN is a deterrent, not encryption. Browser storage is
                  readable by anyone with access to this browser profile.
                </Text>
              )}
            </>
          ) : (
            <>
              {locked ? (
                <PrivateLockoutPanel retryAfterMs={accessStatus.retryAfterMs} />
              ) : null}

              <TextInput
                testID="private-pin-input"
                accessibilityLabel="PIN"
                ref={pinInput}
                style={[styles.input, (locked || checkingAccess) && styles.inputDisabled]}
                value={enteredPin}
                onChangeText={value => setEnteredPin(sanitizePin(value))}
                secureTextEntry
                autoComplete="off"
                keyboardType="number-pad"
                maxLength={PIN_MAX_LENGTH}
                editable={!entryDisabled}
                autoFocus={!locked && !checkingAccess}
                placeholder="PIN"
                placeholderTextColor={theme.colors.textSecondary}
                returnKeyType="done"
                onSubmitEditing={handleUnlock}
              />

              {error && !locked ? (
                <Text testID="private-pin-error" style={styles.errorText}>
                  {error}
                </Text>
              ) : null}

              <TouchableOpacity
                testID="private-pin-unlock"
                style={[
                  styles.primaryButton,
                  (locked || checkingAccess) && styles.primaryButtonMuted,
                  busy && styles.buttonDisabled,
                ]}
                onPress={handleUnlock}
                disabled={entryDisabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: entryDisabled, busy }}>
                {busy ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
                ) : (
                  <Text
                    style={[
                      styles.primaryButtonText,
                      (locked || checkingAccess) && styles.primaryButtonTextMuted,
                    ]}>
                    {locked ? `Unlock in ${lockoutSeconds}s` : 'Unlock'}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                testID="private-pin-forgot"
                style={styles.forgotButton}
                onPress={handleForgot}
                disabled={busy}
                accessibilityRole="button">
                <Text style={styles.forgotText}>Forgot PIN?</Text>
              </TouchableOpacity>
            </>
          )}
          </Card>
          </ScrollView>
        </ScreenFade>
      </KeyboardAvoidingView>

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
    flex: { flex: 1 },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: 22,
      paddingVertical: 12,
    },
    closeButton: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: 30,
      paddingVertical: 24,
    },
    lockCircle: {
      width: 148,
      height: 148,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      marginBottom: 22,
    },
    lockRingOuter: {
      position: 'absolute',
      width: 148,
      height: 148,
      borderRadius: 74,
      borderWidth: 1,
    },
    lockRingInner: {
      width: 70,
      height: 70,
      borderRadius: 35,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontFamily: 'Fraunces_500Medium',
      fontSize: 29,
      lineHeight: 34,
      letterSpacing: -0.8,
      fontWeight: '500',
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: 8,
    },
    subtitle: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 12.5,
      lineHeight: 19,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      marginBottom: 24,
    },
    label: {
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 9,
      lineHeight: 13,
      letterSpacing: 1.3,
      color: theme.colors.textTertiary,
      marginBottom: 7,
    },
    input: {
      outlineWidth: 0,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 13,
      fontFamily: 'DMSans_500Medium',
      fontSize: 14,
      color: theme.colors.text,
      marginBottom: 12,
      minHeight: 46,
    },
    inputDisabled: { opacity: 0.5 },
    errorText: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 11,
      lineHeight: 16,
      color: theme.colors.error,
      marginTop: -4,
      marginBottom: 10,
      textAlign: 'left',
    },
    warningNote: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      lineHeight: 16,
      color: theme.colors.textTertiary,
      textAlign: 'left',
      marginBottom: 16,
      marginTop: 2,
    },
    webNote: {
      fontFamily: 'DMSans_400Regular',
      fontSize: 10.5,
      lineHeight: 15,
      color: theme.colors.textTertiary,
      textAlign: 'center',
      marginTop: 16,
    },
    primaryButton: {
      backgroundColor: theme.colors.primary,
      borderRadius: 999,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 50,
    },
    primaryButtonMuted: {
      backgroundColor: theme.colors.cardDeep,
      borderWidth: 1,
      borderColor: theme.colors.border,
      opacity: 0.65,
    },
    primaryButtonTextMuted: { color: theme.colors.textSecondary },
    destructiveButton: { backgroundColor: theme.colors.danger },
    buttonDisabled: { opacity: 0.5, backgroundColor: theme.colors.primary },
    primaryButtonText: {
      color: theme.colors.onPrimary,
      fontFamily: 'DMSans_600SemiBold',
      fontSize: 13,
      fontWeight: '600',
      letterSpacing: 0.1,
    },
    secondaryButton: {
      paddingVertical: 13,
      alignItems: 'center',
      marginTop: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      minHeight: 46,
      justifyContent: 'center',
    },
    secondaryButtonText: {
      color: theme.colors.text,
      fontFamily: 'DMSans_500Medium',
      fontSize: 12.5,
      fontWeight: '500',
    },
    forgotButton: {
      paddingVertical: 13,
      alignItems: 'center',
      marginTop: 4,
    },
    forgotText: {
      color: theme.colors.textSecondary,
      fontFamily: 'DMSans_400Regular',
      fontSize: 11.5,
      textDecorationLine: 'underline',
      textDecorationColor: theme.colors.borderStrong,
    },
    loading: { alignItems: 'center', gap: spacing.base, marginTop: 10 },
    loadingText: { color: theme.colors.textSecondary, fontFamily: 'DMSans_400Regular', fontSize: 12 },
    srOnly: { position: 'absolute', width: 1, height: 1, left: -10000, opacity: 0, overflow: 'hidden' },
  });
