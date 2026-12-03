import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import MoodPicker from '@/components/MoodPicker';
import type { MoodTag } from '@/services/MoodTags';
import { ThemeProvider } from '@/hooks/useTheme';

const renderPicker = (props: Partial<React.ComponentProps<typeof MoodPicker>> = {}) =>
  render(
    <ThemeProvider>
      <MoodPicker valence={0} tags={[]} onChange={jest.fn()} {...props} />
    </ThemeProvider>
  );

describe('MoodPicker', () => {
  it('renders section headings as literal uppercase (no locale casing)', () => {
    const screen = renderPicker();
    // Literal strings, not textTransform: Android uppercases with the device
    // locale, which turns "i" into dotted İ on Turkish devices.
    expect(screen.getByText('THE DAY, OVERALL')).toBeTruthy();
    expect(screen.getByText('FEELINGS — TAP AGAIN FOR STRENGTH')).toBeTruthy();
  });

  it('adds a feeling at level 1 on first tap', () => {
    const onChange = jest.fn();
    const screen = renderPicker({ onChange });

    fireEvent.press(screen.getByTestId('mood-tag-calm'));

    expect(onChange).toHaveBeenCalledWith({ valence: 0, tags: [{ id: 'calm', level: 1 }] });
  });

  it('clears the overall face when the selected one is tapped again', () => {
    const onChange = jest.fn();
    const screen = renderPicker({ valence: 4, onChange });

    fireEvent.press(screen.getByTestId('mood-valence-4'));

    expect(onChange).toHaveBeenCalledWith({ valence: 0, tags: [] });
  });

  it('honours the testID prefix and shows the saved pill', () => {
    const screen = renderPicker({ testIDPrefix: 'day-modal-mood', saved: true });

    expect(screen.getByTestId('day-modal-mood-valence-3')).toBeTruthy();
    expect(screen.getByTestId('day-modal-mood-tag-anxious')).toBeTruthy();
    expect(screen.getByTestId('day-modal-mood-saved')).toBeTruthy();
  });

  it('collapses the feelings behind one disclosure when opted in', () => {
    const screen = renderPicker({ collapsibleFeelings: true });

    expect(screen.getByText('Add feelings')).toBeTruthy();
    expect(screen.getByText('Optional · 8 feelings')).toBeTruthy();
    expect(screen.queryByTestId('mood-tag-calm')).toBeNull();
    expect(screen.getByTestId('mood-feelings-toggle').props.accessibilityState).toEqual({
      expanded: false,
    });

    fireEvent.press(screen.getByTestId('mood-feelings-toggle'));

    expect(screen.getByTestId('mood-tag-calm')).toBeTruthy();
    expect(screen.getAllByTestId(/^mood-tag-/)).toHaveLength(8);
    expect(screen.getByTestId('mood-feelings-toggle').props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(screen.getByText('FEELINGS — TAP AGAIN FOR STRENGTH')).toBeTruthy();
  });

  it('summarises selected feelings truthfully without claiming a save', () => {
    const onChange = jest.fn();
    const screen = renderPicker({
      collapsibleFeelings: true,
      tags: [
        { id: 'calm', level: 2 },
        { id: 'tired', level: 1 },
      ] as MoodTag[],
      valence: 3,
      onChange,
    });

    expect(screen.getByText('Edit feelings')).toBeTruthy();
    expect(screen.getByText('2 feelings · Calm ×2, Tired')).toBeTruthy();
    // The picker only knows the draft; it must not invent a saved state.
    expect(screen.queryByText(/saved/i)).toBeNull();

    // Collapsing is presentation only: it never clears a selection.
    fireEvent.press(screen.getByTestId('mood-feelings-toggle'));
    fireEvent.press(screen.getByTestId('mood-feelings-toggle'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('2 feelings · Calm ×2, Tired')).toBeTruthy();
  });

  it('starts collapsed again for each newly opened day', () => {
    const common = {
      collapsibleFeelings: true,
      valence: 4,
      tags: [{ id: 'calm', level: 1 }] as MoodTag[],
      onChange: jest.fn(),
    };
    const screen = render(
      <ThemeProvider>
        <MoodPicker {...common} feelingsResetKey="2026-12-01" />
      </ThemeProvider>
    );

    fireEvent.press(screen.getByTestId('mood-feelings-toggle'));
    expect(screen.getByTestId('mood-tag-calm')).toBeTruthy();

    screen.rerender(
      <ThemeProvider>
        <MoodPicker {...common} feelingsResetKey="2026-12-02" />
      </ThemeProvider>
    );

    expect(screen.queryByTestId('mood-tag-calm')).toBeNull();
    expect(screen.getByTestId('mood-feelings-toggle').props.accessibilityState).toEqual({
      expanded: false,
    });
  });
});
