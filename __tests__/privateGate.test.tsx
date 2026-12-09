import React from 'react';
import { AccessibilityInfo, AppState, Platform, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PrivateGate from '@/components/PrivateGate';
import { ThemeProvider } from '@/hooks/useTheme';
import {
  PrivateAccessService,
  PRIVATE_ACCESS_UNAVAILABLE_MESSAGE,
} from '@/services/PrivateAccessService';

type GateService = typeof PrivateAccessService;
const mockedService = PrivateAccessService as jest.Mocked<GateService>;

jest.mock('@/services/PrivateAccessService', () => ({
  PrivateAccessService: {
    isConfigured: jest.fn(),
    setupPin: jest.fn(),
    verifyPin: jest.fn(),
    getStatus: jest.fn(),
    changePin: jest.fn(),
    reset: jest.fn(),
  },
  PRIVATE_ACCESS_UNAVAILABLE_MESSAGE:
    'Private access is temporarily unavailable. Try again.',
}));

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({
    canGoBack: () => true,
    back: jest.fn(),
    replace: jest.fn(),
  }),
}));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const ReactNative = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: any) =>
      React.createElement(ReactNative.View, props, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

const renderGate = () =>
  render(
    <ThemeProvider>
      <PrivateGate>
        <Text testID="private-unlocked-content">Private content</Text>
      </PrivateGate>
    </ThemeProvider>
  );

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('PrivateGate lockout', () => {
  let appStateListeners: Array<(state: string) => void>;
  let announce: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    appStateListeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _event: string,
      listener: (state: string) => void
    ) => {
      appStateListeners.push(listener);
      return { remove: jest.fn() };
    }) as any);
    announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    jest.replaceProperty(Platform, 'OS', 'ios');

    mockedService.isConfigured.mockResolvedValue(true);
    mockedService.getStatus.mockResolvedValue({ state: 'ready' });
    mockedService.verifyPin.mockResolvedValue({ ok: false, reason: 'invalid' });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('restores a persisted wait with disabled entry and a live countdown', async () => {
    mockedService.getStatus.mockResolvedValue({ state: 'locked', retryAfterMs: 24_000 });
    const screen = renderGate();
    await flush();

    expect(screen.getByTestId('private-lockout-panel')).toBeTruthy();
    expect(screen.getByText('Try again in 24s')).toBeTruthy();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(false);
    expect(screen.getByTestId('private-pin-unlock').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByText('Unlock in 24s')).toBeTruthy();
    expect(screen.queryByTestId('private-unlocked-content')).toBeNull();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Try again in 23s')).toBeTruthy();
    expect(screen.getByText('Unlock in 23s')).toBeTruthy();
  });

  it('re-enables the form at expiry without auto-unlocking', async () => {
    mockedService.getStatus
      .mockResolvedValueOnce({ state: 'locked', retryAfterMs: 1000 })
      .mockResolvedValue({ state: 'ready' });
    const screen = renderGate();
    await flush();
    expect(screen.getByText('Try again in 1s')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await flush();

    await waitFor(() => {
      expect(screen.queryByTestId('private-lockout-panel')).toBeNull();
    });
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);
    expect(screen.getByText('Unlock')).toBeTruthy();
    expect(screen.queryByTestId('private-unlocked-content')).toBeNull();
  });

  it('announces the wait once and the ready state once, not every tick', async () => {
    mockedService.getStatus
      .mockResolvedValueOnce({ state: 'locked', retryAfterMs: 3000 })
      .mockResolvedValue({ state: 'ready' });
    renderGate();
    await flush();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0][0]).toContain('Try again in 3 seconds');

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(announce).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await flush();
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(2));
    expect(announce.mock.calls[1][0]).toContain('try your PIN again');
  });

  it('shows the non-destructive unavailable state and retries the read', async () => {
    mockedService.isConfigured
      .mockRejectedValueOnce(new Error('storage down'))
      .mockResolvedValue(true);
    const screen = renderGate();
    await flush();

    expect(screen.getByTestId('private-pin-error').props.children).toBe(
      PRIVATE_ACCESS_UNAVAILABLE_MESSAGE
    );
    expect(screen.getByTestId('private-pin-retry')).toBeTruthy();
    expect(screen.getByTestId('private-error-close')).toBeTruthy();
    expect(screen.getByTestId('private-pin-reset')).toBeTruthy();

    fireEvent.press(screen.getByTestId('private-pin-retry'));
    await flush();
    await waitFor(() => expect(screen.getByTestId('private-pin-input')).toBeTruthy());
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);
  });

  it('fails closed when verification reports unavailable', async () => {
    mockedService.verifyPin.mockResolvedValue({ ok: false, reason: 'unavailable' });
    const screen = renderGate();
    await flush();

    fireEvent.changeText(screen.getByTestId('private-pin-input'), '1234');
    fireEvent.press(screen.getByTestId('private-pin-unlock'));
    await flush();

    expect(screen.getByTestId('private-pin-error').props.children).toBe(
      PRIVATE_ACCESS_UNAVAILABLE_MESSAGE
    );
    expect(screen.getByTestId('private-pin-retry')).toBeTruthy();
    expect(screen.queryByTestId('private-unlocked-content')).toBeNull();
  });

  it('ignores a late correct result after the app backgrounds', async () => {
    let resolveVerify: (value: { ok: true } | { ok: false; reason: 'invalid' }) => void =
      () => undefined;
    mockedService.verifyPin.mockReturnValue(
      new Promise(resolve => {
        resolveVerify = resolve;
      })
    );
    const screen = renderGate();
    await flush();

    fireEvent.changeText(screen.getByTestId('private-pin-input'), '1234');
    fireEvent.press(screen.getByTestId('private-pin-unlock'));
    await flush();
    expect(mockedService.verifyPin).toHaveBeenCalledTimes(1);

    act(() => {
      appStateListeners.forEach(listener => listener('background'));
    });
    await act(async () => {
      resolveVerify({ ok: true });
      await Promise.resolve();
    });

    expect(screen.queryByTestId('private-unlocked-content')).toBeNull();
    expect(screen.getByTestId('private-pin-input')).toBeTruthy();
  });

  it('restores the wait when the app foregrounds', async () => {
    const screen = renderGate();
    await flush();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);

    mockedService.getStatus.mockResolvedValue({
      state: 'locked',
      retryAfterMs: 12_000,
    });
    act(() => {
      appStateListeners.forEach(listener => listener('active'));
    });
    await flush();

    expect(await screen.findByTestId('private-lockout-panel')).toBeTruthy();
    expect(screen.getByText('Try again in 12s')).toBeTruthy();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(false);
  });

  it('derives the countdown from a monotonic deadline, not timer callbacks', async () => {
    let mono = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => mono);
    mockedService.getStatus
      .mockResolvedValueOnce({ state: 'locked', retryAfterMs: 30_000 })
      .mockResolvedValue({ state: 'ready' });
    const screen = renderGate();
    await flush();
    expect(screen.getByText('Try again in 30s')).toBeTruthy();

    mono += 30_000;
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await flush();

    await waitFor(() => {
      expect(screen.queryByTestId('private-lockout-panel')).toBeNull();
    });
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);
  });

  it('keeps entry disabled while a foreground status read is pending', async () => {
    let resolveStatus: (value: { state: 'locked'; retryAfterMs: number }) => void =
      () => undefined;
    const deferred = new Promise<{ state: 'locked'; retryAfterMs: number }>(resolve => {
      resolveStatus = resolve;
    });
    const screen = renderGate();
    await flush();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);

    mockedService.getStatus.mockReturnValueOnce(deferred);
    act(() => {
      appStateListeners.forEach(listener => listener('active'));
    });
    await flush();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(false);

    act(() => {
      resolveStatus({ state: 'locked', retryAfterMs: 5000 });
    });
    await flush();
    expect(await screen.findByTestId('private-lockout-panel')).toBeTruthy();
    expect(screen.getByText('Try again in 5s')).toBeTruthy();
  });

  it('ignores an older status response after a newer refresh resolves', async () => {
    let resolveOld: (value: { state: 'locked'; retryAfterMs: number }) => void =
      () => undefined;
    const oldResponse = new Promise<{ state: 'locked'; retryAfterMs: number }>(
      resolve => {
        resolveOld = resolve;
      }
    );
    const screen = renderGate();
    await flush();

    mockedService.getStatus
      .mockReturnValueOnce(oldResponse)
      .mockResolvedValueOnce({ state: 'ready' });
    act(() => {
      appStateListeners.forEach(listener => listener('active'));
    });
    await flush();
    act(() => {
      appStateListeners.forEach(listener => listener('active'));
    });
    await flush();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);

    act(() => {
      resolveOld({ state: 'locked', retryAfterMs: 9000 });
    });
    await flush();
    expect(screen.queryByTestId('private-lockout-panel')).toBeNull();
    expect(screen.getByTestId('private-pin-input').props.editable).toBe(true);
  });

  it('renders the gate when an announcement throws', async () => {
    announce.mockImplementation(() => {
      throw new Error('announcement unavailable');
    });
    mockedService.getStatus.mockResolvedValue({
      state: 'locked',
      retryAfterMs: 7000,
    });
    const screen = renderGate();
    await flush();

    expect(screen.getByTestId('private-lockout-panel')).toBeTruthy();
    expect(screen.getByText('Try again in 7s')).toBeTruthy();
  });

  it('does not submit twice on rapid taps', async () => {
    mockedService.verifyPin.mockReturnValue(new Promise(() => undefined));
    const screen = renderGate();
    await flush();

    fireEvent.changeText(screen.getByTestId('private-pin-input'), '1234');
    fireEvent.press(screen.getByTestId('private-pin-unlock'));
    fireEvent.press(screen.getByTestId('private-pin-unlock'));
    await flush();

    expect(mockedService.verifyPin).toHaveBeenCalledTimes(1);
  });

  it('does not read the form status before the PIN is configured', async () => {
    mockedService.isConfigured.mockResolvedValue(false);
    const screen = renderGate();
    await flush();

    expect(screen.getByTestId('private-pin-setup-input')).toBeTruthy();
    expect(mockedService.getStatus).not.toHaveBeenCalled();
  });
});
