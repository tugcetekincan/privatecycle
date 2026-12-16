import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { fonts, radii, spacing, typography } from '@/design/tokens';

interface EmptyStateProps {
  title: string;
  body?: string;
  icon?: React.ReactNode;
  testID?: string;
  plain?: boolean;
}

export default function EmptyState({ title, body, icon, testID, plain = false }: EmptyStateProps) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.container,
        plain && styles.plain,
        !plain && { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}>
      {icon && <View style={styles.icon}>{icon}</View>}
      <Text style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
      {body && (
        <Text style={[typography.caption, styles.body, { color: theme.colors.textSecondary }]}>{body}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radii.card, padding: spacing.xl, alignItems: 'center' },
  plain: { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: spacing.sm, paddingVertical: spacing.base },
  icon: { marginBottom: spacing.sm },
  title: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 25, fontWeight: '500', letterSpacing: -0.3, textAlign: 'center' },
  body: { textAlign: 'center', marginTop: 6, lineHeight: 17 },
});
