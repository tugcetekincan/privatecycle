import {
  hashPin,
  isValidPin,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  verifyPinHash,
} from '@/services/privateAccess/pin';

const PIN_KEY = 'private_access_v1';

type Service = typeof import('@/services/PrivateAccessService')['PrivateAccessService'];

const store = () =>
  ((globalThis as any).__privateSecureStore ||= new Map<string, string>()) as Map<
    string,
    string
  >;

let service: Service;
let SecureStore: typeof import('expo-secure-store');
let wallNow = 1_800_000_000_000;
let monotonicNow = 1_000;

const load = () => {
  jest.resetModules();
  SecureStore = require('expo-secure-store');
  service = require('@/services/PrivateAccessService').PrivateAccessService;
  return service;
};

const advance = (ms: number) => {
  wallNow += ms;
  monotonicNow += ms;
};

const storedRecord = () => {
  const raw = store().get(PIN_KEY);
  return raw ? JSON.parse(raw) : null;
};

const seedLegacyRecord = (pin = '1234') => {
  store().set(
    PIN_KEY,
    JSON.stringify({ version: 1, salt: 'test-salt', hash: `digest:test-salt:${pin}` })
  );
};

describe('private PIN helpers', () => {
  it('accepts 4-6 digit PINs and rejects everything else', () => {
    expect(PIN_MIN_LENGTH).toBe(4);
    expect(PIN_MAX_LENGTH).toBe(6);
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('12345')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPin('')).toBe(false);
  });

  it('salts before hashing and compares equal hashes safely', async () => {
    const digest = jest.fn(async (value: string) => `hash(${value})`);

    const hash = await hashPin('1234', 'salt', digest);

    expect(digest).toHaveBeenCalledWith('salt:1234');
    expect(hash).toBe('hash(salt:1234)');
    expect(verifyPinHash(hash, 'hash(salt:1234)')).toBe(true);
    expect(verifyPinHash(hash, 'hash(salt:9999)')).toBe(false);
    expect(verifyPinHash('short', 'longer')).toBe(false);
  });
});

describe('PrivateAccessService', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    store().clear();
    wallNow = 1_800_000_000_000;
    monotonicNow = 1_000;
    jest.spyOn(Date, 'now').mockImplementation(() => wallNow);
    jest.spyOn(performance, 'now').mockImplementation(() => monotonicNow);
    load();
  });

  it('has no PIN until one is configured', async () => {
    expect(await service.isConfigured()).toBe(false);
    expect(await service.verifyPin('1234')).toEqual({
      ok: false,
      reason: 'missing',
    });
    expect(await service.getStatus()).toEqual({ state: 'ready' });
  });

  it('sets up and verifies a PIN, rejecting invalid formats', async () => {
    await expect(service.setupPin('123')).rejects.toThrow();
    expect(await service.isConfigured()).toBe(false);

    await service.setupPin('1234');
    expect(await service.isConfigured()).toBe(true);
    expect(await service.verifyPin('1234')).toEqual({ ok: true });
    expect(await service.verifyPin('9999')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('uses a legacy record without a throttle as a clean allowance', async () => {
    seedLegacyRecord('1234');
    load();

    expect(await service.getStatus()).toEqual({ state: 'ready' });
    for (let attempt = 1; attempt < 5; attempt++) {
      expect(await service.verifyPin('0000')).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
    expect(await service.verifyPin('0000')).toMatchObject({
      ok: false,
      reason: 'locked',
    });
  });

  it('persists a partial count across a module reload and locks on the fifth', async () => {
    await service.setupPin('1234');
    for (let attempt = 1; attempt <= 4; attempt++) {
      expect(await service.verifyPin('0000')).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
    expect(storedRecord().throttle.failedAttempts).toBe(4);

    load();
    const status = await service.getStatus();
    expect(status).toEqual({ state: 'ready' });
    expect(await service.verifyPin('0000')).toMatchObject({
      ok: false,
      reason: 'locked',
    });
    expect(storedRecord().throttle.failedAttempts).toBe(0);
  });

  it('keeps a lockout across reload and denies the correct PIN before expiry', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }

    load();
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
    expect(await service.verifyPin('1234')).toMatchObject({
      ok: false,
      reason: 'locked',
    });
  });

  it('expires exactly at the deadline and grants a fresh allowance', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }

    advance(29_999);
    expect(await service.getStatus()).toMatchObject({ state: 'locked' });
    advance(1);
    expect(await service.getStatus()).toEqual({ state: 'ready' });
    expect(storedRecord().throttle).toBeUndefined();

    expect(await service.verifyPin('0000')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await service.verifyPin('1234')).toEqual({ ok: true });
  });

  it('clears persisted failures after a successful authenticated unlock', async () => {
    await service.setupPin('1234');
    await service.verifyPin('0000');
    await service.verifyPin('0000');
    expect(storedRecord().throttle.failedAttempts).toBe(2);

    expect(await service.verifyPin('1234')).toEqual({ ok: true });
    expect(storedRecord().throttle).toBeUndefined();

    for (let attempt = 1; attempt <= 4; attempt++) {
      expect(await service.verifyPin('0000')).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
  });

  it('blocks the correct PIN while the wait is active', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }
    expect(await service.verifyPin('1234')).toMatchObject({
      ok: false,
      reason: 'locked',
    });
  });

  it('serializes parallel failures and a correct attempt in submission order', async () => {
    await service.setupPin('1234');

    const results = await Promise.all([
      service.verifyPin('0000'),
      service.verifyPin('0000'),
      service.verifyPin('0000'),
      service.verifyPin('0000'),
      service.verifyPin('0000'),
      service.verifyPin('1234'),
    ]);

    expect(results.slice(0, 4)).toEqual(
      Array.from({ length: 4 }, () => ({ ok: false, reason: 'invalid' }))
    );
    expect(results[4]).toMatchObject({ ok: false, reason: 'locked' });
    expect(results[5]).toMatchObject({ ok: false, reason: 'locked' });
    expect(storedRecord().throttle.failedAttempts).toBe(0);
  });

  it('does not let concurrent change/reset resurrect stale state', async () => {
    await service.setupPin('1234');
    const results = await Promise.all([
      service.verifyPin('0000'),
      service.changePin('1234', '5678'),
      service.reset(),
      service.setupPin('2468'),
      service.verifyPin('2468'),
    ]);

    expect(results[0]).toEqual({ ok: false, reason: 'invalid' });
    expect(results[1]).toEqual({ ok: true });
    expect(results[2]).toBeUndefined();
    expect(results[3]).toBeUndefined();
    expect(results[4]).toEqual({ ok: true });
    expect(await service.isConfigured()).toBe(true);
  });

  it('serializes a deferred read with later change and reset', async () => {
    await service.setupPin('1234');
    const getMock = SecureStore.getItemAsync as jest.Mock;
    const originalGet = getMock.getMockImplementation();
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    let reads = 0;
    getMock.mockImplementation(async (key: string) => {
      if (reads++ === 0) await gate;
      return originalGet!(key);
    });

    const verify = service.verifyPin('1234');
    const change = service.changePin('1234', '5678');
    const reset = service.reset();
    release();

    const [verifyResult, changeResult, resetResult] = await Promise.all([
      verify,
      change,
      reset,
    ]);
    expect(verifyResult).toEqual({ ok: true });
    expect(changeResult).toEqual({ ok: true });
    expect(resetResult).toBeUndefined();
    expect(await service.isConfigured()).toBe(false);
  });

  it('counts persistence time against a newly created wait', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 4; attempt++) {
      await service.verifyPin('0000');
    }

    const setMock = SecureStore.setItemAsync as jest.Mock;
    const originalSet = setMock.getMockImplementation();
    let started: () => void = () => undefined;
    const writeStarted = new Promise<void>(resolve => {
      started = resolve;
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    setMock.mockImplementationOnce(async (key: string, value: string) => {
      started();
      await gate;
      store().set(key, value);
    });

    const fifth = service.verifyPin('0000');
    await writeStarted;
    advance(10_000);
    release();
    const result = await fifth;

    expect(result).toMatchObject({ ok: false, reason: 'locked' });
    if (!result.ok && result.reason === 'locked') {
      expect(result.retryAfterMs).toBeGreaterThanOrEqual(19_000);
      expect(result.retryAfterMs).toBeLessThanOrEqual(21_000);
    }
    const record = storedRecord();
    expect(record.throttle.lockedUntil).toBe(wallNow + 20_000);

    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
    });
    load();
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 20_000,
    });
    setMock.mockImplementation(originalSet);
  });

  it('starts the wait when the fifth failure is determined, not before hashing', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 4; attempt++) {
      await service.verifyPin('0000');
    }

    const Crypto = require('expo-crypto');
    let started: () => void = () => undefined;
    const hashStarted = new Promise<void>(resolve => {
      started = resolve;
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    (Crypto.digestStringAsync as jest.Mock).mockImplementationOnce(async () => {
      started();
      await gate;
      return 'digest:test-salt:0000';
    });

    const fifth = service.verifyPin('0000');
    await hashStarted;
    advance(10_000);
    release();
    const result = await fifth;

    expect(result).toMatchObject({ ok: false, reason: 'locked' });
    const record = storedRecord();
    expect(record.throttle.lockedUntil).toBe(wallNow + 30_000);
    expect(record.throttle.observedAt).toBe(wallNow);

    load();
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
  });

  it('keeps the gate closed when clearing failures after a correct PIN fails', async () => {
    await service.setupPin('1234');
    await service.verifyPin('0000');
    await service.verifyPin('0000');

    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('write failed')
    );
    expect(await service.verifyPin('1234')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(storedRecord().throttle.failedAttempts).toBe(2);

    expect(await service.verifyPin('1234')).toEqual({ ok: true });
    expect(storedRecord().throttle).toBeUndefined();
  });

  it('preserves the original PIN and count when a change replacement write fails', async () => {
    await service.setupPin('1234');
    await service.verifyPin('0000');
    expect(storedRecord().throttle.failedAttempts).toBe(1);

    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('write failed')
    );
    expect(await service.changePin('1234', '5678')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(storedRecord().hash).toBe('digest:test-salt:1234');
    expect(storedRecord().throttle.failedAttempts).toBe(1);

    expect(await service.verifyPin('1234')).toEqual({ ok: true });
    expect(await service.verifyPin('5678')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('stays closed when the expiry clear write fails, then recovers', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }
    advance(30_000);

    const setMock = SecureStore.setItemAsync as jest.Mock;
    const originalSet = setMock.getMockImplementation();
    setMock.mockRejectedValue(new Error('write failed'));
    expect(await service.getStatus()).toEqual({ state: 'unavailable' });
    expect(storedRecord().throttle).toBeDefined();

    setMock.mockImplementation(originalSet);
    expect(await service.getStatus()).toEqual({ state: 'ready' });
    expect(storedRecord().throttle).toBeUndefined();
  });

  it('counts persistence time against a rebased wait', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }
    wallNow -= 10_000;
    load();

    const setMock = SecureStore.setItemAsync as jest.Mock;
    const originalSet = setMock.getMockImplementation();
    let started: () => void = () => undefined;
    const writeStarted = new Promise<void>(resolve => {
      started = resolve;
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    setMock.mockImplementationOnce(async (key: string, value: string) => {
      started();
      await gate;
      store().set(key, value);
    });

    const status = service.getStatus();
    await writeStarted;
    advance(10_000);
    release();
    const result = await status;
    expect(result).toMatchObject({
      state: 'locked',
    });
    if (result.state === 'locked') {
      expect(result.retryAfterMs).toBeGreaterThanOrEqual(19_000);
      expect(result.retryAfterMs).toBeLessThanOrEqual(21_000);
    }
    expect(storedRecord().throttle.lockedUntil).toBe(wallNow + 20_000);

    load();
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 20_000,
    });
    setMock.mockImplementation(originalSet);
  });

  it('recovers after a failed rebase write without extending forever', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }
    wallNow -= 10_000;
    load();

    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('write failed')
    );
    expect(await service.getStatus()).toEqual({ state: 'unavailable' });

    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
    advance(5_000);
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 25_000,
    });
  });

  it('recovers the queue after a storage rejection', async () => {
    await service.setupPin('1234');
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('disk unavailable')
    );

    expect(await service.verifyPin('0000')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(await service.verifyPin('1234')).toEqual({ ok: true });
  });

  it('fails closed on storage read, write and remove errors', async () => {
    await service.setupPin('1234');
    const getMock = SecureStore.getItemAsync as jest.Mock;
    const originalGet = getMock.getMockImplementation();

    getMock.mockImplementation(async () => {
      throw new Error('read failed');
    });
    await expect(service.isConfigured()).rejects.toThrow(
      'Private access is temporarily unavailable'
    );
    expect(await service.getStatus()).toEqual({ state: 'unavailable' });
    expect(await service.verifyPin('1234')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    getMock.mockImplementation(originalGet);

    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('write failed')
    );
    expect(await service.verifyPin('0000')).toEqual({
      ok: false,
      reason: 'unavailable',
    });

    (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValueOnce(
      new Error('delete failed')
    );
    await expect(service.reset()).rejects.toThrow(
      'Private access is temporarily unavailable'
    );
    expect(await service.isConfigured()).toBe(true);
  });

  it('treats an empty or malformed stored record as corrupt, not unconfigured', async () => {
    const base = { version: 1, salt: 'test-salt', hash: 'digest:test-salt:1234' };
    const corruptRecords = [
      '',
      '{',
      'null',
      JSON.stringify({ ...base, throttle: null }),
      JSON.stringify({
        ...base,
        throttle: {
          failedAttempts: 0,
          lockedUntil: wallNow - 1000,
          observedAt: wallNow,
        },
      }),
      JSON.stringify({
        ...base,
        throttle: {
          failedAttempts: 0,
          lockedUntil: wallNow + 30_000,
          observedAt: wallNow + 60_000,
        },
      }),
    ];

    for (const raw of corruptRecords) {
      store().clear();
      store().set(PIN_KEY, raw);
      load();

      await expect(service.isConfigured()).rejects.toThrow(
        'Private access is temporarily unavailable'
      );
      expect(await service.getStatus()).toEqual({ state: 'unavailable' });
      expect(await service.verifyPin('1234')).toEqual({
        ok: false,
        reason: 'unavailable',
      });
      await expect(service.setupPin('2468')).rejects.toThrow(
        'Private access is temporarily unavailable'
      );
      expect(store().get(PIN_KEY)).toBe(raw);
    }
  });

  it('treats a malformed present throttle as a closed gate, not a reset', async () => {
    store().set(
      PIN_KEY,
      JSON.stringify({
        version: 1,
        salt: 'test-salt',
        hash: 'digest:test-salt:1234',
        throttle: { failedAttempts: 'four', lockedUntil: 0, observedAt: wallNow },
      })
    );
    load();

    expect(await service.getStatus()).toEqual({ state: 'unavailable' });
    expect(await service.verifyPin('1234')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    await expect(service.isConfigured()).rejects.toThrow(
      'Private access is temporarily unavailable'
    );
    await expect(service.setupPin('2468')).rejects.toThrow(
      'Private access is temporarily unavailable'
    );
    expect(storedRecord().throttle.failedAttempts).toBe('four');
  });

  it('refuses unauthenticated setup over an existing PIN', async () => {
    await service.setupPin('1234');
    await expect(service.setupPin('5678')).rejects.toThrow(
      'Private access is already configured'
    );

    expect(await service.verifyPin('1234')).toEqual({ ok: true });
    expect(await service.verifyPin('5678')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('changes the PIN only with the current PIN and shares the failure allowance', async () => {
    await service.setupPin('1234');

    for (let attempt = 1; attempt <= 4; attempt++) {
      expect(await service.changePin('0000', '5678')).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
    expect(await service.changePin('0000', '5678')).toMatchObject({
      ok: false,
      reason: 'locked',
    });
    expect(await service.changePin('1234', '5678')).toMatchObject({
      ok: false,
      reason: 'locked',
    });

    advance(30_000);
    expect(await service.changePin('1234', '5678')).toEqual({ ok: true });
    expect(storedRecord().throttle).toBeUndefined();
    expect(await service.verifyPin('1234')).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    expect(await service.verifyPin('5678')).toEqual({ ok: true });
  });

  it('clears a partial failure count on a successful PIN change', async () => {
    await service.setupPin('1234');
    await service.verifyPin('0000');
    await service.verifyPin('0000');
    expect(storedRecord().throttle.failedAttempts).toBe(2);

    expect(await service.changePin('1234', '5678')).toEqual({ ok: true });
    expect(storedRecord().throttle).toBeUndefined();
  });

  it('resets the PIN and persisted gate state explicitly', async () => {
    await service.setupPin('1234');
    await service.setBackupEnabled(true);
    await service.verifyPin('0000');

    await service.reset();
    expect(await service.isConfigured()).toBe(false);
    expect(await service.isBackupEnabled()).toBe(false);
    expect(storedRecord()).toBeNull();
    expect(await service.getStatus()).toEqual({ state: 'ready' });

    await service.setupPin('2468');
    expect(await service.verifyPin('2468')).toEqual({ ok: true });
  });

  it('ignores wall-clock shifts during a live runtime wait', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }

    wallNow -= 10_000;
    monotonicNow += 5_000;
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 25_000,
    });

    wallNow += 20_000;
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 25_000,
    });
  });

  it('rebases a backward clock jump once after a restart', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }

    wallNow -= 10_000;
    load();

    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
    const rebased = storedRecord().throttle;
    expect(rebased.lockedUntil).toBe(wallNow + 30_000);
    expect(rebased.observedAt).toBe(wallNow);

    // A second read is not rebased again; the wait actually counts down.
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
    advance(5_000);
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 25_000,
    });
    expect(storedRecord().throttle.lockedUntil).toBe(rebased.lockedUntil);
  });

  it('bounds an impossibly distant persisted deadline to one 30s wait', async () => {
    store().set(
      PIN_KEY,
      JSON.stringify({
        version: 1,
        salt: 'test-salt',
        hash: 'digest:test-salt:1234',
        throttle: {
          failedAttempts: 0,
          lockedUntil: wallNow + 86_400_000,
          observedAt: wallNow - 1000,
        },
      })
    );
    load();

    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 30_000,
    });
    expect(storedRecord().throttle.lockedUntil).toBe(wallNow + 30_000);
    advance(5_000);
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 25_000,
    });
  });

  it('accepts a forward clock jump after a restart as elapsed time', async () => {
    await service.setupPin('1234');
    for (let attempt = 0; attempt < 5; attempt++) {
      await service.verifyPin('0000');
    }

    wallNow += 10_000;
    load();
    expect(await service.getStatus()).toMatchObject({
      state: 'locked',
      retryAfterMs: 20_000,
    });
  });
});
