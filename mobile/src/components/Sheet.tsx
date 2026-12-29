import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, TOUCH, useTheme } from '@/theme';
import { Text } from './Text';
import { MAX_WIDTH } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons that stay in view under the content. */
  footer?: ReactNode;
  /** Set for content that scrolls itself (a FlatList). */
  still?: boolean;
}

/** A panel from the bottom for a choice or a short form. Longer forms get a screen of their own. */
export function Sheet({ open, onClose, title, children, footer, still }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#00000088' }} />
        <View
          accessibilityViewIsModal
          style={{ width: '100%', maxWidth: MAX_WIDTH, maxHeight: '88%', alignSelf: 'center', backgroundColor: theme.bg, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, paddingBottom: Math.max(insets.bottom, space.l) }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.xs, paddingTop: space.s }}>
            <Text kind="heading" style={{ flex: 1 }} numberOfLines={2}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
              <X size={22} color={theme.muted} />
            </Pressable>
          </View>
          {still ? <View style={{ flexShrink: 1, paddingHorizontal: space.l }}>{children}</View> : (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: space.l, paddingVertical: space.s, gap: space.l }}>
              {children}
            </ScrollView>
          )}
          {footer && <View style={{ paddingHorizontal: space.l, paddingTop: space.m, gap: space.s }}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
