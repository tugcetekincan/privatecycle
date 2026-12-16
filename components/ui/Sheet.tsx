import React, { useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { fonts, radii, spacing, typography } from '@/design/tokens';

interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  testID: string;
  closeTestID: string;
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
  compact?: boolean;
  busy?: boolean;
  dialogOpen?: boolean;
  dialog?: React.ReactNode;
  onDismiss?: () => void;
}

/** Shared entry sheet: warm paper sheet, serif title, sticky footer. */
export default function Sheet({ visible, title, subtitle, testID, closeTestID, onClose, children, footer, compact = false, busy = false, dialogOpen = false, dialog, onDismiss }: SheetProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!visible) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={onClose} onDismiss={onDismiss} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={[styles.overlay, { backgroundColor: theme.colors.scrim }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          testID={testID}
          accessibilityViewIsModal
          accessibilityElementsHidden={dialogOpen}
          importantForAccessibility={dialogOpen ? 'no-hide-descendants' : 'auto'}
          style={[styles.sheet, compact && { height: '66%' }, { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border, marginTop: insets.top + spacing.xxl }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
            <View style={styles.copy}>
              <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>{title}</Text>
              {subtitle && <Text style={[typography.caption, styles.subtitle, { color: theme.colors.textTertiary }]}>{subtitle}</Text>}
            </View>
            <TouchableOpacity
              testID={closeTestID}
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={onClose}
              activeOpacity={0.7}
              style={[styles.close, { borderColor: theme.colors.border }, busy && styles.closeDisabled]}>
              <X size={16} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            pointerEvents={busy ? 'none' : 'auto'}>
            {children}
          </ScrollView>
          <View testID={`${testID}-footer`} style={[styles.footer, { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border, paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
            {footer}
          </View>
        </View>
        {dialog}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { height: '86%', maxHeight: '94%', width: '100%', maxWidth: 600, alignSelf: 'center', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, overflow: 'hidden' },
  handle: { width: 38, height: 4, borderRadius: radii.pill, alignSelf: 'center', marginTop: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingHorizontal: 22, paddingTop: spacing.base, paddingBottom: spacing.base, borderBottomWidth: 1 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 29, fontWeight: '500', letterSpacing: -0.4 },
  subtitle: { marginTop: 3 },
  close: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  closeDisabled: { opacity: 0.5 },
  scroll: { flex: 1 },
  content: { paddingVertical: spacing.xs },
  footer: { paddingHorizontal: 22, paddingTop: spacing.md, borderTopWidth: 1 },
});
