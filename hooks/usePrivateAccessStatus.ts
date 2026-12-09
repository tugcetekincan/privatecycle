import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import {
  PrivateAccessGateStatus,
  PrivateAccessService,
} from '@/services/PrivateAccessService';

export type PrivateAccessPhase = 'loading' | 'ready' | 'locked' | 'unavailable';

export type PrivateAccessStatusState =
  | { phase: 'loading' }
  | { phase: 'ready' }
  | { phase: 'locked'; retryAfterMs: number }
  | { phase: 'unavailable' };

const toState = (status: PrivateAccessGateStatus): PrivateAccessStatusState => {
  if (status.state === 'locked') {
    return { phase: 'locked', retryAfterMs: status.retryAfterMs };
  }
  return { phase: status.state };
};

const monotonicNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

/**
 * Subscribes to the persisted gate status and runs a display-only countdown.
 *
 * The service stays authoritative. A refresh immediately presents `loading`
 * and clears the synchronous ready flag, so entry is never enabled against a
 * stale status while a reopen/foreground/retry read is in flight. Every tick
 * computes remaining time from the monotonic deadline captured with the last
 * service response, so delayed or coalesced timers cannot leave the form
 * disabled past the real wait. Storage is never written per tick; the service
 * is asked again at expiry and on foreground.
 */
export function usePrivateAccessStatus(enabled: boolean) {
  const [state, setState] = useState<PrivateAccessStatusState>({ phase: 'loading' });
  const [announcement, setAnnouncement] = useState('');
  const generation = useRef(0);
  const mounted = useRef(true);
  const enabledRef = useRef(enabled);
  const readyRef = useRef(false);
  const deadlineMonotonic = useRef<number | null>(null);
  const phaseRef = useRef<PrivateAccessPhase | 'unknown'>('unknown');

  enabledRef.current = enabled;

  const invalidate = useCallback(() => {
    generation.current += 1;
    readyRef.current = false;
    deadlineMonotonic.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidate();
    };
  }, [invalidate]);

  const refresh = useCallback(async (): Promise<PrivateAccessStatusState> => {
    if (!enabledRef.current) return { phase: 'loading' };

    const request = ++generation.current;
    readyRef.current = false;
    deadlineMonotonic.current = null;
    if (mounted.current) setState({ phase: 'loading' });

    let next: PrivateAccessStatusState;
    try {
      next = toState(await PrivateAccessService.getStatus());
    } catch {
      next = { phase: 'unavailable' };
    }

    if (!mounted.current || !enabledRef.current || request !== generation.current) {
      return next;
    }

    if (next.phase === 'locked') {
      deadlineMonotonic.current = monotonicNow() + next.retryAfterMs;
    }
    readyRef.current = next.phase === 'ready';
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    if (enabled) {
      void refresh();
    } else {
      invalidate();
      if (mounted.current) setState({ phase: 'loading' });
    }
    return () => {
      if (enabled) generation.current += 1;
    };
  }, [enabled, invalidate, refresh]);

  // Background/foreground: drop stale state while hidden, then re-read.
  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', next => {
      if (!enabledRef.current) return;
      if (next === 'active') {
        void refresh();
      } else {
        invalidate();
        setState({ phase: 'loading' });
      }
    });
    return () => subscription.remove();
  }, [enabled, invalidate, refresh]);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof document === 'undefined') {
      return;
    }
    const handleVisibility = () => {
      if (!enabledRef.current) return;
      if (document.hidden) {
        invalidate();
        setState({ phase: 'loading' });
      } else {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [enabled, invalidate, refresh]);

  useEffect(() => {
    if (!enabled || state.phase !== 'locked') return;
    const deadline = deadlineMonotonic.current;
    if (deadline === null) return;

    const update = () => {
      if (!enabledRef.current) return;
      const retryAfterMs = Math.max(0, deadline - monotonicNow());
      setState(previous =>
        previous.phase === 'locked'
          ? { phase: 'locked', retryAfterMs }
          : previous
      );
    };

    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [enabled, state.phase]);

  useEffect(() => {
    if (enabled && state.phase === 'locked' && state.retryAfterMs <= 0) {
      void refresh();
    }
  }, [enabled, state.phase, state.phase === 'locked' ? state.retryAfterMs : 0, refresh]);

  useEffect(() => {
    const announce = (message: string) => {
      if (Platform.OS === 'ios') {
        try {
          AccessibilityInfo.announceForAccessibility?.(message);
        } catch {
          // Announcement support must never break the gate.
        }
      } else {
        setAnnouncement(message);
      }
    };

    if (state.phase === 'locked' && phaseRef.current !== 'locked') {
      const seconds = Math.max(1, Math.ceil(state.retryAfterMs / 1000));
      announce(`Private access paused. Try again in ${seconds} seconds.`);
    } else if (state.phase === 'ready' && phaseRef.current === 'locked') {
      announce('You can try your PIN again now.');
    }

    if (
      state.phase === 'ready' ||
      state.phase === 'locked' ||
      state.phase === 'unavailable'
    ) {
      phaseRef.current = state.phase;
    }
  }, [state.phase, state.phase === 'locked' ? state.retryAfterMs : 0]);

  return { state, refresh, announcement, readyRef };
}
