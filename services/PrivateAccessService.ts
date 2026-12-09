import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createSalt,
  hashPin,
  isValidPin,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  PinConfig,
  PinThrottle,
  verifyPinHash,
} from './privateAccess/pin';
import { getStoredValue, removeStoredValue, setStoredValue } from './privateAccess/storage';

/**
 * PIN gate for the private intimacy calendar.
 *
 * The PIN hash lives in SecureStore on native (AsyncStorage on web). This is a
 * UI lock, not encryption: someone with root/ADB or a copy of the SQLite file
 * can still read the rows. The threat model is a person holding an unlocked
 * phone, not offline forensics.
 *
 * There is deliberately no device-PIN/credential reset: a partner who knows
 * the phone PIN must not be able to bypass the app PIN. Forgetting this PIN
 * means deleting the private log (or restoring a backup that contains it).
 *
 * Lockout throttle: the failed-attempt count and active deadline are persisted
 * inside the same version-1 PIN record (optional `throttle`). Keeping both in
 * one record means a hash write and a throttle write cannot partially commit.
 * Legacy records without a throttle start with a clean allowance. Only a
 * missing record (null) is unconfigured; an empty/malformed record or a present
 * but invalid throttle is a storage/config error, never an implicit reset.
 *
 * Clock policy: inside a live process, an active wait is measured with a
 * monotonic anchor, so changing the device clock can neither shorten nor
 * extend it. A new wait starts when the fifth failure is determined (after
 * hashing); the time spent persisting it counts against the same wait. Across
 * a process restart the persisted wall-clock deadline is the only available
 * source. If the clock moved backward (now before the last observed write) or
 * the deadline is impossibly far away, the remaining wait is rebased once to
 * at most 30 seconds and persisted. This bounds a backward jump to one
 * countdown instead of a perpetual 30 seconds. A forward clock jump across a
 * restart cannot be distinguished from real elapsed time by a local-only UI
 * lock; that limitation is accepted and not claimed otherwise.
 *
 * All reads and writes are serialized. `changePin` performs its verification
 * and replacement inside one queued critical section rather than re-entering
 * the public queue.
 */

const PIN_KEY = 'private_access_v1';
const BACKUP_KEY = 'private_backup_enabled';
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

export const PRIVATE_ACCESS_UNAVAILABLE_MESSAGE =
  'Private access is temporarily unavailable. Try again.';

let runtimeLock: {
  deadline: number;
  remainingMs: number;
  monotonicAt: number;
} | null = null;

/** Serialize every operation so concurrent calls cannot observe stale state. */
let queueTail: Promise<unknown> = Promise.resolve();

const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
  const run = queueTail.then(operation, operation);
  queueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
};

const monotonicNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const unavailableError = (): Error =>
  new Error(PRIVATE_ACCESS_UNAVAILABLE_MESSAGE);

const isValidThrottle = (value: unknown): value is PinThrottle => {
  if (!value || typeof value !== 'object') return false;
  const throttle = value as Partial<PinThrottle>;
  return (
    Number.isInteger(throttle.failedAttempts) &&
    (throttle.failedAttempts as number) >= 0 &&
    (throttle.failedAttempts as number) < MAX_ATTEMPTS &&
    typeof throttle.lockedUntil === 'number' &&
    Number.isFinite(throttle.lockedUntil) &&
    throttle.lockedUntil >= 0 &&
    typeof throttle.observedAt === 'number' &&
    Number.isFinite(throttle.observedAt) &&
    throttle.observedAt > 0 &&
    (throttle.lockedUntil === 0 || throttle.lockedUntil > throttle.observedAt)
  );
};

const parseRecord = (raw: string): PinConfig => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw unavailableError();
  }

  if (!parsed || typeof parsed !== 'object') throw unavailableError();
  const record = parsed as Partial<PinConfig>;
  if (
    record.version !== 1 ||
    typeof record.salt !== 'string' ||
    record.salt.length === 0 ||
    typeof record.hash !== 'string' ||
    record.hash.length === 0
  ) {
    throw unavailableError();
  }
  if (record.throttle !== undefined && !isValidThrottle(record.throttle)) {
    throw unavailableError();
  }

  return {
    version: 1,
    salt: record.salt,
    hash: record.hash,
    ...(record.throttle ? { throttle: record.throttle } : {}),
  };
};

const readRecord = async (): Promise<PinConfig | null> => {
  let raw: string | null;
  try {
    raw = await getStoredValue(PIN_KEY);
  } catch {
    throw unavailableError();
  }
  if (raw === null) return null;
  return parseRecord(raw);
};

const writeRecord = async (record: PinConfig): Promise<void> => {
  try {
    await setStoredValue(PIN_KEY, JSON.stringify(record));
  } catch {
    throw unavailableError();
  }
};

const withoutThrottle = (record: PinConfig): PinConfig => ({
  version: 1,
  salt: record.salt,
  hash: record.hash,
});

const clearRuntimeLock = () => {
  runtimeLock = null;
};

const setRuntimeLock = (deadline: number, remainingMs: number) => {
  runtimeLock = { deadline, remainingMs, monotonicAt: monotonicNow() };
};

type ResolvedThrottle =
  | { state: 'ready'; record: PinConfig; changed: boolean }
  | { state: 'expired'; record: PinConfig }
  | {
      state: 'locked';
      record: PinConfig;
      retryAfterMs: number;
      changed: boolean;
      resolvedAtMonotonicMs: number;
    };

/**
 * Resolve the persisted throttle against the live clock. `changed` means the
 * returned record should be persisted before acting on it (a one-off rebase).
 */
const resolveThrottle = (
  record: PinConfig,
  wallNow: number,
  monoNow: number
): ResolvedThrottle => {
  const throttle = record.throttle;
  if (!throttle || throttle.lockedUntil <= 0) {
    clearRuntimeLock();
    return { state: 'ready', record, changed: false };
  }

  if (runtimeLock && runtimeLock.deadline === throttle.lockedUntil) {
    const remainingMs = Math.max(
      0,
      runtimeLock.remainingMs - (monoNow - runtimeLock.monotonicAt)
    );
    if (remainingMs <= 0) {
      return { state: 'expired', record: withoutThrottle(record) };
    }
    return {
      state: 'locked',
      record,
      retryAfterMs: remainingMs,
      changed: false,
      resolvedAtMonotonicMs: monoNow,
    };
  }

  const rawRemaining = throttle.lockedUntil - wallNow;
  if (rawRemaining <= 0) {
    return { state: 'expired', record: withoutThrottle(record) };
  }

  const movedBackward = wallNow < throttle.observedAt;
  if (movedBackward || rawRemaining > LOCKOUT_MS) {
    const base = movedBackward
      ? Math.max(0, throttle.lockedUntil - throttle.observedAt)
      : rawRemaining;
    const remainingMs = Math.min(LOCKOUT_MS, Math.max(0, base));
    if (remainingMs <= 0) {
      return { state: 'expired', record: withoutThrottle(record) };
    }
    const rebased: PinConfig = {
      ...record,
      throttle: {
        ...throttle,
        lockedUntil: wallNow + remainingMs,
        observedAt: wallNow,
      },
    };
    return {
      state: 'locked',
      record: rebased,
      retryAfterMs: remainingMs,
      changed: true,
      resolvedAtMonotonicMs: monoNow,
    };
  }

  setRuntimeLock(throttle.lockedUntil, rawRemaining);
  return {
    state: 'locked',
    record,
    retryAfterMs: rawRemaining,
    changed: false,
    resolvedAtMonotonicMs: monoNow,
  };
};

/**
 * Finish a rebase after its persistence write: the saved deadline started at
 * resolution time, so persistence time counts against the wait.
 */
const settleRebaseAfterWrite = (
  resolved: Extract<ResolvedThrottle, { state: 'locked' }>
): number => {
  const elapsed = Math.max(0, monotonicNow() - resolved.resolvedAtMonotonicMs);
  const remainingMs = Math.max(0, resolved.retryAfterMs - elapsed);
  setRuntimeLock(resolved.record.throttle!.lockedUntil, remainingMs);
  return remainingMs;
};

type InternalVerify =
  | { ok: true; config: PinConfig }
  | { ok: false; reason: 'invalid' | 'locked' | 'missing'; retryAfterMs?: number };

/**
 * Verify against the authoritative record. When `clearOnSuccess` is true the
 * throttle is removed and persisted before success is returned. PIN changes
 * pass false and write the replacement hash + clean throttle in one record.
 */
const verifyInOperation = async (
  pin: string,
  clearOnSuccess: boolean
): Promise<InternalVerify> => {
  let config = await readRecord();
  if (!config) return { ok: false, reason: 'missing' };

  const wallNow = Date.now();
  const monoNow = monotonicNow();
  const resolved = resolveThrottle(config, wallNow, monoNow);
  if (resolved.state === 'expired') {
    await writeRecord(resolved.record);
    config = resolved.record;
    clearRuntimeLock();
  } else if (resolved.state === 'locked') {
    if (resolved.changed) {
      await writeRecord(resolved.record);
      return {
        ok: false,
        reason: 'locked',
        retryAfterMs: settleRebaseAfterWrite(resolved),
      };
    }
    return {
      ok: false,
      reason: 'locked',
      retryAfterMs: resolved.retryAfterMs,
    };
  } else {
    config = resolved.record;
  }

  const hash = await hashPin(pin, config.salt);
  if (verifyPinHash(hash, config.hash)) {
    if (clearOnSuccess && config.throttle) {
      await writeRecord(withoutThrottle(config));
      clearRuntimeLock();
    }
    return { ok: true, config };
  }

  const failedAttempts = (config.throttle?.failedAttempts ?? 0) + 1;
  const determinedWall = Date.now();
  const determinedMonotonic = monotonicNow();
  if (failedAttempts >= MAX_ATTEMPTS) {
    const lockedUntil = determinedWall + LOCKOUT_MS;
    const locked: PinConfig = {
      ...config,
      throttle: { failedAttempts: 0, lockedUntil, observedAt: determinedWall },
    };
    await writeRecord(locked);
    const remainingMs = Math.max(
      0,
      LOCKOUT_MS - (monotonicNow() - determinedMonotonic)
    );
    setRuntimeLock(lockedUntil, remainingMs);
    return { ok: false, reason: 'locked', retryAfterMs: remainingMs };
  }

  const partial: PinConfig = {
    ...config,
    throttle: {
      failedAttempts,
      lockedUntil: 0,
      observedAt: determinedWall,
    },
  };
  await writeRecord(partial);
  clearRuntimeLock();
  return { ok: false, reason: 'invalid' };
};

export type VerifyPinResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'invalid' | 'locked' | 'missing' | 'unavailable';
      retryAfterMs?: number;
    };

export type PrivateAccessGateStatus =
  | { state: 'ready' }
  | { state: 'locked'; retryAfterMs: number }
  | { state: 'unavailable' };

export const loadPinConfig = async (): Promise<PinConfig | null> =>
  enqueue(async () => readRecord());

export const PrivateAccessService = {
  async isConfigured(): Promise<boolean> {
    return enqueue(async () => (await readRecord()) !== null);
  },

  async setupPin(pin: string): Promise<void> {
    if (!isValidPin(pin)) {
      throw new Error(`PIN must be ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digits`);
    }

    await enqueue(async () => {
      const existing = await readRecord();
      if (existing) {
        // A stale setup screen must never overwrite a configured PIN.
        throw new Error('Private access is already configured.');
      }

      const salt = createSalt();
      const hash = await hashPin(pin, salt);
      await writeRecord({ version: 1, salt, hash });
      clearRuntimeLock();
    });
  },

  async verifyPin(pin: string): Promise<VerifyPinResult> {
    return enqueue(async () => {
      try {
        const result = await verifyInOperation(pin, true);
        if (result.ok) return { ok: true };
        return {
          ok: false,
          reason: result.reason,
          ...(result.retryAfterMs !== undefined
            ? { retryAfterMs: result.retryAfterMs }
            : {}),
        };
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
    });
  },

  /** Persisted gate status; also performs the one allowed rebase/expiry write. */
  async getStatus(): Promise<PrivateAccessGateStatus> {
    return enqueue(async () => {
      try {
        const config = await readRecord();
        if (!config) {
          clearRuntimeLock();
          return { state: 'ready' };
        }

        const resolved = resolveThrottle(
          config,
          Date.now(),
          monotonicNow()
        );
        if (resolved.state === 'expired') {
          await writeRecord(resolved.record);
          clearRuntimeLock();
          return { state: 'ready' };
        }
        if (resolved.state === 'locked') {
          if (resolved.changed) {
            await writeRecord(resolved.record);
            return {
              state: 'locked',
              retryAfterMs: settleRebaseAfterWrite(resolved),
            };
          }
          return { state: 'locked', retryAfterMs: resolved.retryAfterMs };
        }
        return { state: 'ready' };
      } catch {
        return { state: 'unavailable' };
      }
    });
  },

  /**
   * Verify the current PIN before replacing it. Verification and replacement
   * happen in one queued critical section; failed attempts share the unlock
   * allowance and a successful change clears it.
   */
  async changePin(currentPin: string, newPin: string): Promise<VerifyPinResult> {
    return enqueue(async () => {
      try {
        const verified = await verifyInOperation(currentPin, false);
        if (!verified.ok) {
          return {
            ok: false,
            reason: verified.reason,
            ...(verified.retryAfterMs !== undefined
              ? { retryAfterMs: verified.retryAfterMs }
              : {}),
          };
        }

        if (!isValidPin(newPin)) {
          throw new Error(`PIN must be ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digits`);
        }

        const salt = createSalt();
        const hash = await hashPin(newPin, salt);
        await writeRecord({ version: 1, salt, hash });
        clearRuntimeLock();
        return { ok: true };
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
    });
  },

  /** Forget the PIN and the backup preference. Caller decides about data. */
  async reset(): Promise<void> {
    await enqueue(async () => {
      try {
        await removeStoredValue(PIN_KEY);
        await AsyncStorage.removeItem(BACKUP_KEY);
        clearRuntimeLock();
      } catch {
        throw unavailableError();
      }
    });
  },

  async isBackupEnabled(): Promise<boolean> {
    return enqueue(async () => (await AsyncStorage.getItem(BACKUP_KEY)) === '1');
  },

  async setBackupEnabled(enabled: boolean): Promise<void> {
    await enqueue(async () => {
      if (enabled) {
        await AsyncStorage.setItem(BACKUP_KEY, '1');
      } else {
        await AsyncStorage.removeItem(BACKUP_KEY);
      }
    });
  },
};

export { LOCKOUT_MS, MAX_ATTEMPTS };
