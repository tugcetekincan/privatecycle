import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { spacing, typography } from '@/design/tokens';

interface SectionHeaderProps {
  title: string;
  meta?: string;
  /** Kept for API compatibility; Paper Almanac uses no colored dot prefix. */
  dotColor?: string;
  style?: ViewStyle;
  testID?: string;
}

/** Literal uppercase label + optional right-hand meta, no colored dot. */
export default function SectionHeader({ title, meta, style, testID }: SectionHeaderProps) {
  const { theme } = useTheme();
  return (
    <View testID={testID} style={[styles.row, style]}>
      <Text accessibilityRole="header" style={[typography.sectionLabel, styles.label, { color: theme.colors.textTertiary }]}>
        {title}
      </Text>
      {meta && (
        <Text style={[typography.sectionMeta, styles.meta, { color: theme.colors.textTertiary }]}>{meta}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 22,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
  },
  label: { flexShrink: 1 },
  meta: { flexShrink: 1, textAlign: 'right' },
});
