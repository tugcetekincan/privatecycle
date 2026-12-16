import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/design/tokens';

interface PrivateLockoutPanelProps {
  retryAfterMs: number;
  testIDPrefix?: string;
}

/** Calm status panel shown above disabled PIN fields while a lockout counts down. */
export default function PrivateLockoutPanel({ retryAfterMs, testIDPrefix = 'private-lockout' }: PrivateLockoutPanelProps) {
  const { theme } = useTheme();
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return (
    <View testID={`${testIDPrefix}-panel`} style={[styles.panel, { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primarySoft }]}>
      <Text style={[styles.eyebrow, { color: theme.colors.textTertiary }]}>PLEASE WAIT</Text>
      <Text testID={`${testIDPrefix}-title`} style={[styles.title, { color: theme.colors.text }]}>Try again in {seconds}s</Text>
      <Text testID={`${testIDPrefix}-body`} style={[styles.body, { color: theme.colors.textSecondary }]}>
        Too many incorrect attempts. This wait continues if you close the app.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 16, paddingHorizontal: spacing.base, paddingVertical: spacing.base, marginBottom: spacing.base },
  eyebrow: { fontFamily: 'DMSans_600SemiBold', fontSize: 8.5, letterSpacing: 1.3, marginBottom: 3 },
  title: { fontFamily: 'Fraunces_500Medium', fontSize: 17, lineHeight: 22, fontWeight: '500' },
  body: { fontFamily: 'DMSans_400Regular', fontSize: 10.5, lineHeight: 15, marginTop: 3 },
});
