import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { radii, spacing, typography } from '@/design/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive';

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  testID?: string;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
}

/** Pill action button: clay for the one primary action, hairline for secondary. */
export default function PrimaryButton({ title, onPress, testID, variant = 'primary', disabled = false, loading = false, icon, style, accessibilityLabel }: PrimaryButtonProps) {
  const { theme } = useTheme();
  const palette: Record<ButtonVariant, { background: string; border: string; text: string }> = {
    primary: { background: theme.colors.primary, border: theme.colors.primary, text: theme.colors.onPrimary },
    secondary: { background: 'transparent', border: theme.colors.borderStrong, text: theme.colors.text },
    destructive: { background: 'transparent', border: theme.colors.dangerSoft, text: theme.colors.danger },
  };
  const colors = palette[variant];
  return (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      activeOpacity={0.8}
      disabled={disabled || loading}
      onPress={onPress}
      style={[styles.button, { backgroundColor: colors.background, borderColor: colors.border, opacity: disabled ? 0.45 : 1 }, style]}>
      {loading ? <ActivityIndicator color={colors.text} size="small" /> : icon}
      <Text style={[typography.rowTitle, styles.text, { color: colors.text }]}>{title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  text: { fontSize: 13, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
});
