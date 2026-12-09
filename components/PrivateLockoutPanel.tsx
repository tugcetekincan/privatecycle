import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { radii, spacing, typography } from '@/design/tokens';

interface PrivateLockoutPanelProps {
  retryAfterMs: number;
  testIDPrefix?: string;
}

/** Compact neutral status panel shown above the disabled PIN fields. */
export default function PrivateLockoutPanel({
  retryAfterMs,
  testIDPrefix = 'private-lockout',
}: PrivateLockoutPanelProps) {
  const { theme } = useTheme();
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));

  return (
    <View testID={`${testIDPrefix}-panel`} style={[styles.panel, {
      backgroundColor: theme.colors.surfaceTint,
      borderColor: theme.colors.primarySoft,
    }]}>
      <Text style={[styles.eyebrow, { color: theme.colors.textSecondary }]}>
        PLEASE WAIT
      </Text>
      <Text
        testID={`${testIDPrefix}-title`}
        style={[styles.title, { color: theme.colors.text }]}>
        Try again in {seconds}s
      </Text>
      <Text
        testID={`${testIDPrefix}-body`}
        style={[styles.body, { color: theme.colors.textSecondary }]}>
        Too many incorrect attempts. This wait continues if you close the app.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: radii.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    marginBottom: spacing.lg,
  },
  eyebrow: {
    ...typography.micro,
    marginBottom: spacing.xxs,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '800',
  },
  body: {
    ...typography.body,
    marginTop: spacing.xxs,
  },
});
