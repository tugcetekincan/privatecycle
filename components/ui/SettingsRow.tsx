import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { type TileTone } from './IconTile';
import { spacing, typography } from '@/design/tokens';

interface SettingsRowProps {
  icon: React.ReactNode;
  tone?: TileTone;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
  last?: boolean;
  titleColor?: string;
  subtitleColor?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
}

/** Quiet settings row: bare line icon, title + caption, optional trailing control. */
export default function SettingsRow({ icon, title, subtitle, right, onPress, testID, last = false, titleColor, subtitleColor, accessibilityLabel, disabled = false }: SettingsRowProps) {
  const { theme } = useTheme();
  const content = (
    <>
      <View style={styles.icon}>{icon}</View>
      <View style={styles.copy}>
        <Text style={[typography.rowTitle, { color: titleColor ?? theme.colors.text }]}>{title}</Text>
        {subtitle && (
          <Text style={[typography.caption, styles.subtitle, { color: subtitleColor ?? theme.colors.textTertiary }]}>{subtitle}</Text>
        )}
      </View>
      {right}
    </>
  );
  const rowStyle = [styles.row, last && styles.last, { borderBottomColor: theme.colors.border }, disabled && { opacity: 0.45 }];
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityHint={subtitle}
        accessibilityState={{ disabled }}
        disabled={disabled}
        activeOpacity={0.7}
        onPress={onPress}
        style={rowStyle}>
        {content}
      </TouchableOpacity>
    );
  }
  return <View testID={testID} style={rowStyle}>{content}</View>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  icon: { width: 20, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 },
  subtitle: { marginTop: 2, lineHeight: 15 },
});
