/** AppModal, AppBottomSheet e AppToast. */
import { Feather } from '@expo/vector-icons';
import { useEffect, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideInUp,
  SlideOutDown,
  SlideOutUp,
  ZoomIn,
  ZoomOut,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, springs, spacing } from '@/theme/tokens';
import { Glass } from './glass';
import { IS_WEB } from '@/platform';
import { AppText } from './AppText';

/** Fundo das janelas: escurece e desfoca o que está por trás (no Android só escurece). */
function Backdrop({ onPress }: { onPress?: () => void }) {
  const { colors, scheme } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(180)} style={StyleSheet.absoluteFill}>
      {Platform.OS !== 'android' ? <BlurView intensity={24} tint={scheme} style={StyleSheet.absoluteFill} /> : null}
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'android' ? colors.overlay : 'rgba(0,0,0,0.38)' }]}
        onPress={onPress}
        accessibilityLabel="Fechar"
      />
    </Animated.View>
  );
}

export function AppModal({
  visible,
  onClose,
  title,
  children,
  dismissible = true,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  dismissible?: boolean;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={dismissible ? onClose : () => undefined}>
      {/* No Android, o Modal é outra janela: sem isto os gestos (ex.: a barra do tempo) não funcionam. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Backdrop onPress={dismissible ? onClose : undefined} />
        <View style={styles.backdrop} pointerEvents="box-none">
          {/* A janela cresce com uma mola a partir do centro, como os alertas do iPhone. */}
          <Animated.View
            entering={reduce ? FadeIn : IS_WEB ? ZoomIn.duration(220) : ZoomIn.springify().damping(springs.snappy.damping).stiffness(springs.snappy.stiffness).withInitialValues({ transform: [{ scale: 0.9 }] })}
            exiting={reduce ? FadeOut : ZoomOut.duration(160)}
            style={[styles.modal, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            {title ? (
              <AppText variant="h3" style={{ marginBottom: spacing.md }} accessibilityRole="header">
                {title}
              </AppText>
            ) : null}
            {children}
          </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function AppBottomSheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  if (!visible) return null;
  return <SheetBody onClose={onClose} title={title}>{children}</SheetBody>;
}

/** Folha que sobe com mola e fecha ao arrastar para baixo, como no iPhone. */
function SheetBody({ onClose, title, children }: { onClose: () => void; title?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const drag = useSharedValue(0);
  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-20, 20])
    .onUpdate((e) => {
      // Para cima resiste (efeito elástico); para baixo segue o dedo.
      drag.value = e.translationY > 0 ? e.translationY : e.translationY / 6;
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(onClose)();
      else drag.value = withSpring(0, springs.snappy);
    });
  const dragStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Backdrop onPress={onClose} />
          <View style={{ flex: 1 }} pointerEvents="box-none" />
          <GestureDetector gesture={pan}>
          <Animated.View
            entering={reduce ? undefined : IS_WEB ? SlideInDown.duration(300) : SlideInDown.springify().damping(springs.smooth.damping).stiffness(springs.smooth.stiffness)}
            exiting={reduce ? undefined : SlideOutDown.duration(200)}
            style={[
              dragStyle,
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingBottom: insets.bottom + spacing.lg,
              },
            ]}
          >
            <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
            {title ? (
              <View style={styles.sheetHeader}>
                <AppText variant="h3" accessibilityRole="header">
                  {title}
                </AppText>
                <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={10}>
                  <Feather name="x" size={22} color={colors.textMuted} />
                </Pressable>
              </View>
            ) : null}
            {children}
          </Animated.View>
          </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

interface ToastState {
  message: string | null;
  kind: 'info' | 'error';
  show(message: string, kind?: 'info' | 'error'): void;
  hide(): void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  kind: 'info',
  show: (message, kind = 'info') => set({ message, kind }),
  hide: () => set({ message: null }),
}));

export const toast = (message: string, kind: 'info' | 'error' = 'info') => useToast.getState().show(message, kind);

export function AppToastHost() {
  const { message, kind, hide } = useToast();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(hide, 3200);
    return () => clearTimeout(t);
  }, [message, hide]);
  if (!message) return null;
  const error = kind === 'error';
  // Aviso em cápsula que desce do topo com mola, ao jeito da Dynamic Island.
  return (
    <Animated.View
      entering={SlideInUp.springify().damping(springs.snappy.damping).stiffness(springs.snappy.stiffness)}
      exiting={SlideOutUp.duration(220)}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[styles.toastWrap, { top: insets.top + 8 }]}
    >
    <Glass style={[styles.toast, error && { backgroundColor: colors.text }]} stroke={!error}>
      <Feather
        name={kind === 'error' ? 'alert-circle' : 'check-circle'}
        size={18}
        color={kind === 'error' ? colors.background : colors.text}
      />
      <AppText
        variant="small"
        style={{
          flex: 1,
          color: kind === 'error' ? colors.background : colors.text,
        }}
      >
        {message}
      </AppText>
    </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  modal: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radii.xl,
    padding: spacing.xxl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '88%',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  toastWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 1000 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radii.pill,
    maxWidth: 520,
  },
});
