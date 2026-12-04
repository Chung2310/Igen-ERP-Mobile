import { type ComponentRef, type PropsWithChildren, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, EllipsisVertical } from 'lucide-react-native';
import { colors } from '@/theme/colors';

export type FullScreenHeaderMenuItem = {
  key: string;
  label: string;
  icon: ReactNode;
  onPress: () => void;
  destructive?: boolean;
};

export type FullScreenFormModalProps = PropsWithChildren<{
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Optional left text label (e.g. "Hủy" in crimson for add/edit mode); defaults to "<" back icon. */
  cancelLabel?: string;
  /** Optional right save action rendered as clean blue text (e.g. "Lưu"). */
  onSave?: () => void;
  saveLabel?: string;
  saving?: boolean;
  rightAction?: ReactNode;
  /** Optional top-right overflow menu (⋮) that opens a floating dropdown popover below the header. */
  menuItems?: FullScreenHeaderMenuItem[];
  /**
   * Optional key for sub-pages rendered inside the same modal (e.g. view vs edit, or step/lesson index).
   * Whenever `pageKey` changes while the modal is visible, the body plays a smooth horizontal page transition.
   */
  pageKey?: string | number;
  /** Direction of the sub-page transition when `pageKey` changes. Defaults to 'forward'. */
  pageDirection?: 'forward' | 'back';
  footer?: ReactNode;
  /** Default true: wraps children in a full-height ScrollView. Set false if children manage their own ScrollView/FlatList. */
  scrollable?: boolean;
  /** Optional subtle gray band under header matching the detail/form reference style. Default true. */
  showHeaderBand?: boolean;
}>;

/**
 * Màn hình toàn trang (full-screen) nền trắng cho các form Thêm / Sửa / Xem chi tiết
 * thay thế cho popup dialog cũ, đồng bộ phong cách header `< / Hủy | Tiêu đề | Lưu / Edit`.
 */
export function FullScreenFormModal({
  visible,
  title,
  onClose,
  cancelLabel,
  onSave,
  saveLabel = 'Lưu',
  saving = false,
  rightAction,
  menuItems,
  pageKey,
  pageDirection = 'forward',
  footer,
  scrollable = true,
  showHeaderBand = true,
  children,
}: FullScreenFormModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [mounted, setMounted] = useState(visible);
  const [menuOpen, setMenuOpen] = useState(false);
  const slideProgress = useRef(new Animated.Value(visible ? 0 : 1)).current;
  const contentSlide = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const menuAnim = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const prevPageKeyRef = useRef(pageKey);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const hasMenu = Boolean(menuItems && menuItems.length > 0);

  useEffect(() => {
    if (!visible || !hasMenu) {
      setMenuOpen(false);
    }
  }, [hasMenu, visible]);

  useEffect(() => {
    if (!visible) {
      prevPageKeyRef.current = pageKey;
      contentSlide.setValue(0);
      contentOpacity.setValue(1);
      return;
    }
    if (pageKey === undefined || prevPageKeyRef.current === pageKey) {
      prevPageKeyRef.current = pageKey;
      return;
    }
    prevPageKeyRef.current = pageKey;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    const startX = pageDirection === 'back' ? -56 : 56;
    contentSlide.stopAnimation();
    contentOpacity.stopAnimation();
    contentSlide.setValue(startX);
    contentOpacity.setValue(0.2);
    Animated.parallel([
      Animated.timing(contentSlide, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [contentOpacity, contentSlide, pageDirection, pageKey, visible]);

  useEffect(() => {
    if (menuOpen) {
      menuAnim.stopAnimation();
      menuAnim.setValue(0);
      Animated.timing(menuAnim, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [menuAnim, menuOpen]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      slideProgress.stopAnimation();
      slideProgress.setValue(1);
      Animated.timing(slideProgress, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (mounted) {
      slideProgress.stopAnimation();
      Animated.timing(slideProgress, {
        toValue: 1,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          setMounted(false);
        }
      });
    }
  }, [mounted, slideProgress, visible]);

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  const topPad = Math.max(insets.top, Platform.OS === 'android' ? 28 : 16);
  const bottomPad = Math.max(insets.bottom, 16);
  const translateX = slideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(screenWidth, 320)],
  });
  const backdropOpacity = slideProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.22, 0],
  });

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (menuOpen) {
          setMenuOpen(false);
          return;
        }
        onClose();
      }}
    >
      <View style={styles.modalHost}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdropScrim, { opacity: backdropOpacity }]}
        />
        <Animated.View style={[styles.animatedPage, { transform: [{ translateX }] }]}>
          <KeyboardAvoidingView
            style={[
              styles.root,
              Platform.OS === 'android' && keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
            ]}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
        {/* Top navigation header: < or Hủy | Centered Title | Lưu or Right Action */}
        <View style={[styles.header, { paddingTop: topPad }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cancelLabel || 'Quay lại'}
            onPress={onClose}
            hitSlop={10}
            style={({ pressed }) => [
              cancelLabel ? styles.headerTextBtn : styles.headerSideBtn,
              pressed && styles.pressed,
            ]}
          >
            {cancelLabel ? (
              <Text style={styles.headerCancelText}>{cancelLabel}</Text>
            ) : (
              <ChevronLeft size={24} strokeWidth={1.9} color="#374151" />
            )}
          </Pressable>

          <Animated.Text numberOfLines={1} style={[styles.headerTitle, { opacity: contentOpacity }]}>
            {title}
          </Animated.Text>

          <View style={styles.headerRightSlot}>
            {rightAction ??
              (onSave ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={saveLabel}
                  disabled={saving}
                  onPress={onSave}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.headerTextBtn,
                    saving && { opacity: 0.45 },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.headerSaveText}>{saving ? 'Đang lưu...' : saveLabel}</Text>
                </Pressable>
              ) : hasMenu ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tùy chọn"
                  onPress={() => setMenuOpen((prev) => !prev)}
                  hitSlop={10}
                  style={({ pressed }) => [styles.headerSideBtn, pressed && styles.pressed]}
                >
                  <EllipsisVertical size={20} strokeWidth={1.9} color="#374151" />
                </Pressable>
              ) : null)}
          </View>
        </View>

        {showHeaderBand ? <View style={styles.headerBand} /> : null}

        {scrollable ? (
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: footer ? 24 : bottomPad + 20 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              style={{
                opacity: contentOpacity,
                transform: [{ translateX: contentSlide }],
              }}
            >
              {children}
            </Animated.View>
          </ScrollView>
        ) : (
          <Animated.View
            style={[
              styles.nonScrollBody,
              !footer && { paddingBottom: bottomPad },
              {
                opacity: contentOpacity,
                transform: [{ translateX: contentSlide }],
              },
            ]}
          >
            {children}
          </Animated.View>
        )}

        {footer ? (
          <View style={[styles.footer, { paddingBottom: bottomPad }]}>{footer}</View>
        ) : null}

        {menuOpen && menuItems && menuItems.length > 0 ? (
          <Pressable
            style={styles.menuBackdrop}
            onPress={() => setMenuOpen(false)}
          >
            <Animated.View
              style={[
                styles.menuPopover,
                {
                  top: topPad + 44,
                  opacity: menuAnim,
                  transform: [
                    {
                      translateY: menuAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-8, 0],
                      }),
                    },
                    {
                      scale: menuAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.95, 1],
                      }),
                    },
                  ],
                },
              ]}
              onStartShouldSetResponder={() => true}
            >
              {menuItems.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  onPress={() => {
                    setMenuOpen(false);
                    item.onPress();
                  }}
                  style={({ pressed }) => [
                    styles.menuRow,
                    pressed && styles.menuRowPressed,
                  ]}
                >
                  <View style={styles.menuIconSlot}>{item.icon}</View>
                  <Text
                    numberOfLines={1}
                    style={styles.menuRowLabel}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </Animated.View>
          </Pressable>
        ) : null}
          </KeyboardAvoidingView>
        </Animated.View>
      </View>
    </Modal>
  );
}

/**
 * Wrapper hiệu ứng trượt nhẹ từ phải sang trái cho các màn hình chi tiết render inline.
 */
export function SlideInPage({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim]);

  return (
    <Animated.View
      style={[
        { flex: 1 },
        style,
        {
          opacity: anim,
          transform: [
            {
              translateX: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [36, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  modalHost: {
    flex: 1,
  },
  backdropScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0F172A',
  },
  animatedPage: {
    flex: 1,
    backgroundColor: colors.white,
  },
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8EDF4',
  },
  headerSideBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextBtn: {
    minWidth: 44,
    height: 40,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCancelText: {
    color: '#B91C1C',
    fontSize: 15,
    fontWeight: '500',
  },
  headerSaveText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.55,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#111827',
    fontSize: 16.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    paddingHorizontal: 6,
  },
  headerRightSlot: {
    minWidth: 40,
    height: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 4,
  },
  headerBand: {
    height: 8,
    backgroundColor: '#F4F6FA',
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  nonScrollBody: {
    flex: 1,
    backgroundColor: colors.white,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8EDF4',
    backgroundColor: colors.white,
  },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
    backgroundColor: 'rgba(15, 23, 42, 0.14)',
  },
  menuPopover: {
    position: 'absolute',
    right: 12,
    minWidth: 210,
    maxWidth: 260,
    backgroundColor: colors.white,
    borderRadius: 8,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8EDF4',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  menuRowPressed: {
    backgroundColor: '#F8FAFC',
  },
  menuIconSlot: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRowLabel: {
    flex: 1,
    color: '#111827',
    fontSize: 15,
    fontWeight: '400',
  },
  menuRowLabelDestructive: {
    color: '#DC2626',
  },
});
