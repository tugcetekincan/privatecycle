import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { cardShadow, radii, spacing } from '@/design/tokens';

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  testID?: string;
  tone?: 'surface' | 'tint';
  padding?: number;
}

/** Flat paper card with a warm hairline border. `tint` uses the clay wash. */
export function Card({ children, style, testID, tone = 'surface', padding = spacing.lg }: CardProps) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        cardShadow(theme),
        {
          backgroundColor: tone === 'tint' ? theme.colors.surfaceTint : theme.colors.surface,
          borderColor: tone === 'tint' ? theme.colors.primarySoft : theme.colors.border,
          padding,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

interface GradientCardProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  testID?: string;
  from?: string;
  to?: string;
}

/**
 * Hero / Today card. Paper Almanac keeps this as a warm tonal card rather than
 * a glossy gradient: smoked paper in dark mode, cream paper in light mode.
 */
export function GradientCard({ children, style, testID }: GradientCardProps) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.gradientCard,
        cardShadow(theme),
        {
          backgroundColor: theme.isDark ? theme.colors.surface : theme.colors.surface,
          borderColor: theme.isDark ? theme.colors.border : theme.colors.border,
        },
        style,
      ]}>
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    borderWidth: 1,
  },
  gradientCard: {
    borderRadius: radii.hero,
    borderWidth: 1,
    overflow: 'hidden',
  },
  content: {
    padding: spacing.xl,
  },
});
