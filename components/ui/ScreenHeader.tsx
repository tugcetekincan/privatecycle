import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { spacing, typography } from '@/design/tokens';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Kept for API compatibility; the redesign has no decorative header tile. */
  icon?: React.ReactNode;
  testID?: string;
}

/** Serif page title + quiet subtitle. No decorative icon tile. */
export default function ScreenHeader({ title, subtitle, testID }: ScreenHeaderProps) {
  const { theme } = useTheme();
  return (
    <View testID={testID} style={styles.header}>
      <Text accessibilityRole="header" style={[typography.pageTitle, { color: theme.colors.text }]}>{title}</Text>
      {subtitle && (
        <Text style={[typography.pageSubtitle, styles.subtitle, { color: theme.colors.textSecondary }]}>
          {subtitle}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 22,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.md,
  },
  subtitle: {
    marginTop: 4,
  },
});
