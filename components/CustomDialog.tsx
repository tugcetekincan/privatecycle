import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Platform,
  ScrollView,
  findNodeHandle,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { floatingShadow, fonts } from '@/design/tokens';
import { Check, X, AlertTriangle, Info, HelpCircle } from 'lucide-react-native';

export interface DialogButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive' | 'primary';
}

export interface DialogProps {
  visible: boolean;
  title: string;
  message?: string;
  type?: 'success' | 'error' | 'warning' | 'info' | 'confirm';
  buttons?: DialogButton[];
  onDismiss?: () => void;
  children?: React.ReactNode;
  /**
   * Render above an open Sheet inside that sheet's own Modal. A second native
   * Modal cannot be relied on there, especially on iOS, so the inline overlay
   * keeps the confirmation above the entry without a nested presentation.
   */
  inline?: boolean;
}

const CustomDialog: React.FC<DialogProps> = ({
  visible,
  title,
  message,
  type = 'info',
  buttons = [{ text: 'OK', style: 'primary' }],
  onDismiss,
  children,
  inline = false,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const styles = createStyles(theme);
  const dialogRef = useRef<React.ComponentRef<typeof View>>(null);
  const titleRef = useRef<React.ComponentRef<typeof Text>>(null);

  // The inline dialog lives inside the Sheet's native Modal, so it cannot use
  // Modal's focus trap. Move focus in, keep Tab/Escape inside, and restore the
  // trigger on dismissal. Native screens rely on the sheet hiding its
  // descendants plus accessibilityViewIsModal below.
  useEffect(() => {
    if (!visible || !inline) return;

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const node = dialogRef.current as unknown as HTMLElement | null;
      if (!node) return;
      const previous =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const focusableSelector =
        'button, [role="button"], input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])';
      const focusables = (): HTMLElement[] =>
        Array.from(node.querySelectorAll<HTMLElement>(focusableSelector)).filter(
          (element) =>
            !element.hasAttribute('disabled') &&
            element.getAttribute('aria-disabled') !== 'true' &&
            element.offsetParent !== null
        );
      const focusFirst = () => {
        const first = focusables()[0];
        (first ?? node).focus();
      };
      const redirectFocus = () => {
        const first = focusables()[0];
        (first ?? node).focus();
      };

      focusFirst();
      let dismissTimer: ReturnType<typeof setTimeout> | null = null;

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          // React Native Web can defer state updates made directly inside a
          // document-level listener; leave the native event before dismissing.
          dismissTimer = setTimeout(() => onDismiss?.(), 0);
          return;
        }
        if (event.key !== 'Tab') return;

        const items = focusables();
        if (items.length === 0) {
          event.preventDefault();
          node.focus();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        const first = items[0];
        const last = items[items.length - 1];

        if (!active || active === node || !node.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      };

      const onFocusIn = (event: FocusEvent) => {
        const target = event.target as Node | null;
        if (target && !node.contains(target)) {
          event.stopPropagation();
          redirectFocus();
        }
      };

      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('focusin', onFocusIn);
      return () => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('focusin', onFocusIn);
        if (dismissTimer) clearTimeout(dismissTimer);
        if (previous && document.contains(previous)) previous.focus();
      };
    }

    const titleHandle = titleRef.current ? findNodeHandle(titleRef.current) : null;
    if (titleHandle == null) return;
    const timer = setTimeout(() => {
      AccessibilityInfo.setAccessibilityFocus(titleHandle);
    }, 50);
    return () => clearTimeout(timer);
  }, [visible, inline, onDismiss]);

  const getIcon = () => {
    const iconSize = 24;
    const iconColor = getIconColor();
    
    switch (type) {
      case 'success':
        return <Check size={iconSize} color={iconColor} />;
      case 'error':
        return <X size={iconSize} color={iconColor} />;
      case 'warning':
        return <AlertTriangle size={iconSize} color={iconColor} />;
      case 'info':
        return <Info size={iconSize} color={iconColor} />;
      case 'confirm':
        return <HelpCircle size={iconSize} color={iconColor} />;
      default:
        return <Info size={iconSize} color={iconColor} />;
    }
  };

  const getIconColor = () => {
    switch (type) {
      case 'success':
        return theme.colors.success;
      case 'error':
        return theme.colors.error;
      case 'warning':
        return theme.colors.warning;
      case 'info':
        return theme.colors.primary;
      case 'confirm':
        return theme.colors.warning;
      default:
        return theme.colors.primary;
    }
  };

  const getIconBackgroundColor = () => {
    const baseColor = getIconColor();
    return theme.isDark ? `${baseColor}20` : `${baseColor}10`;
  };

  const handleButtonPress = (button: DialogButton) => {
    // Dismiss first: the action may synchronously open a follow-up dialog.
    onDismiss?.();
    if (button.onPress) {
      button.onPress();
    }
  };

  const getButtonStyle = (buttonStyle: string, index: number, total: number) => {
    const isVerticalLayout = total > 2;
    
    if (isVerticalLayout) {
      switch (buttonStyle) {
        case 'primary':
          return [styles.verticalButton, styles.primaryButton];
        case 'destructive':
          return [styles.verticalButton, styles.destructiveButton];
        case 'cancel':
          return [styles.verticalButton, styles.cancelVerticalButton];
        default:
          return [styles.verticalButton, styles.defaultButton];
      }
    } else {
      switch (buttonStyle) {
        case 'primary':
          return [styles.button, styles.primaryButton];
        case 'destructive':
          return [styles.button, styles.destructiveButton];
        case 'cancel':
          return [styles.button, styles.cancelButton];
        default:
          return [styles.button, styles.defaultButton];
      }
    }
  };

  const getButtonTextStyle = (buttonStyle: string) => {
    switch (buttonStyle) {
      case 'primary':
        return [styles.buttonText, styles.primaryButtonText];
      case 'destructive':
        return [styles.buttonText, styles.destructiveButtonText];
      case 'cancel':
        return [styles.buttonText, styles.cancelButtonText];
      default:
        return [styles.buttonText, styles.defaultButtonText];
    }
  };

  if (!visible) return null;

  const dialogSurface = (
    <View
      ref={dialogRef}
      testID="dialog"
      role="dialog"
      aria-modal
      aria-labelledby="dialog-title-label"
      accessibilityViewIsModal
      tabIndex={-1}
      style={styles.dialog}>
      <ScrollView bounces={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={[styles.iconContainer, { backgroundColor: getIconBackgroundColor() }]}>
            {getIcon()}
          </View>
          <Text
            ref={titleRef}
            nativeID="dialog-title-label"
            testID="dialog-title"
            accessibilityRole="header"
            style={styles.title}>
            {title}
          </Text>
        </View>

        <View style={styles.content}>
          {message && (
            <Text testID="dialog-message" style={styles.message}>{message}</Text>
          )}
          {children}
        </View>

        <View style={[styles.buttonContainer, buttons.length > 2 && styles.verticalButtonContainer]}>
          {buttons.map((button, index) => (
            <TouchableOpacity
              key={index}
              accessibilityRole="button"
              testID={`dialog-button-${button.text
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')}`}
              style={getButtonStyle(button.style || 'default', index, buttons.length)}
              onPress={() => handleButtonPress(button)}
              activeOpacity={0.7}
            >
              <Text style={getButtonTextStyle(button.style || 'default')}>
                {button.text}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );

  if (inline) {
    return <View style={styles.inlineOverlay}>{dialogSurface}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onDismiss}
    >
      <View style={styles.overlay}>{dialogSurface}</View>
    </Modal>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: theme.colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  inlineOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 20,
    elevation: 20,
  },
  dialog: {
    backgroundColor: theme.colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.border,
    width: '100%',
    maxWidth: 360,
    maxHeight: '82%',
    ...floatingShadow(theme),
  },
  header: {
    alignItems: 'flex-start',
    paddingTop: 20,
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  scrollContent: { flexGrow: 0 },
  iconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontFamily: fonts.serif,
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '500',
    letterSpacing: -0.4,
    color: theme.colors.text,
    textAlign: 'left',
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 4,
  },
  message: {
    fontFamily: fonts.sans,
    fontSize: 11.5,
    lineHeight: 18,
    color: theme.colors.textSecondary,
    textAlign: 'left',
  },
  buttonContainer: {
    flexDirection: 'column',
    gap: 7,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
  },
  verticalButtonContainer: {
    flexDirection: 'column',
  },
  button: {
    minHeight: 42,
    outlineWidth: 0,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  verticalButton: {
    minHeight: 42,
    outlineWidth: 0,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  buttonText: {
    fontFamily: fonts.sansSemi,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  primaryButtonText: {
    color: theme.colors.onPrimary,
  },
  destructiveButton: {
    backgroundColor: theme.colors.danger,
    borderColor: theme.colors.danger,
  },
  destructiveButtonText: {
    color: theme.colors.onPrimary,
  },
  cancelButton: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    minHeight: 34,
    paddingVertical: 6,
  },
  cancelVerticalButton: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    minHeight: 34,
    paddingVertical: 6,
  },
  cancelButtonText: {
    color: theme.colors.textSecondary,
    fontFamily: fonts.sansMedium,
    fontWeight: '500',
  },
  defaultButton: {
    backgroundColor: 'transparent',
    borderColor: theme.colors.borderStrong,
  },
  defaultButtonText: {
    color: theme.colors.text,
  },
});

export default CustomDialog;
