/** Screen, AppHeader e ListRow — estrutura base dos ecrãs. */
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, RefreshControl, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { layout, radii, spacing } from '@/theme/tokens';
import { AppText } from './AppText';
import { useTabBarSpace } from './AppTabBar';
import { Glass } from './glass';
import { PressableScale } from './motion';

/**
 * Cabeçalho ao estilo do iPhone: o título grande encolhe ao fazer scroll e passa
 * para uma barra de vidro fixa no topo; ao puxar para baixo, o título estica.
 */
interface CompactHeader {
  title: string;
  onBack?: () => void;
}
interface ScreenScroll {
  y: SharedValue<number>;
  setHeader: (h: CompactHeader | null) => void;
}
const ScreenScrollContext = createContext<ScreenScroll | null>(null);

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function Screen({
  children,
  scroll = true,
  padded = true,
  refreshing,
  onRefresh,
  contentStyle,
  edges = ['top'],
  footer,
  testID,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom')[];
  footer?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const tabSpace = useTabBarSpace();
  const y = useSharedValue(0);
  const [header, setHeader] = useState<CompactHeader | null>(null);
  const ctx = useMemo(() => ({ y, setHeader }), [y]);
  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
  });
  const topInset = edges.includes('top') ? insets.top : 0;
  const pad = {
    paddingTop: topInset + spacing.md,
    paddingBottom: (edges.includes('bottom') ? insets.bottom : 0) + spacing.xxl + (footer ? 0 : tabSpace),
    paddingHorizontal: padded ? layout.screenPadding : 0,
  };
  // A barra de vidro aparece mal o conteúdo passa por baixo dela.
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, 16], [0, 1], Extrapolation.CLAMP) }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [34, 58], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(y.value, [34, 58], [6, 0], Extrapolation.CLAMP) }],
  }));
  const barHeight = topInset + (header ? 44 : 0);
  return (
    <ScreenScrollContext.Provider value={ctx}>
    <Animated.View testID={testID} entering={reduce ? undefined : FadeIn.duration(220)} style={{ flex: 1, backgroundColor: colors.background }}>
      {scroll ? (
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={[pad, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? <RefreshControl tintColor={colors.text} refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
        >
          {children}
        </Animated.ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad, contentStyle]}>{children}</View>
      )}
      {scroll && barHeight > 0 ? (
        <View pointerEvents="box-none" style={[styles.topBar, { height: barHeight }]}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, barStyle]}>
            <Glass stroke={false} style={StyleSheet.absoluteFill} />
            <View style={[styles.topBarLine, { backgroundColor: colors.border }]} />
          </Animated.View>
          {header ? (
            <Animated.View style={[styles.compact, { top: topInset }, titleStyle]}>
              {header.onBack ? (
                <Pressable onPress={header.onBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={styles.compactBack}>
                  <Feather name="chevron-left" size={26} color={colors.text} />
                </Pressable>
              ) : null}
              <AppText variant="bodyStrong" numberOfLines={1} style={styles.compactTitle}>
                {header.title}
              </AppText>
            </Animated.View>
          ) : null}
        </View>
      ) : null}
      {footer ? (
        <View style={{ paddingHorizontal: layout.screenPadding, paddingBottom: insets.bottom + spacing.lg + tabSpace, paddingTop: spacing.sm }}>{footer}</View>
      ) : null}
    </Animated.View>
    </ScreenScrollContext.Provider>
  );
}

export function AppHeader({
  title,
  subtitle,
  back,
  onBack,
  right,
  large = true,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  large?: boolean;
}) {
  const { colors } = useTheme();
  const scrollCtx = useContext(ScreenScrollContext);
  const setHeader = scrollCtx?.setHeader;
  const backFn = back ? (onBack ?? goBack) : undefined;
  useEffect(() => {
    if (!setHeader) return;
    setHeader({ title, onBack: backFn });
    return () => setHeader(null);
    // backFn muda a cada render quando vem inline; o título chega para actualizar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setHeader, title, !!backFn]);
  const zero = useSharedValue(0);
  const y = scrollCtx?.y ?? zero;
  // Título grande: desvanece ao subir; ao puxar para baixo estica, como no iPhone.
  const largeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, 44], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(y.value, [-120, 0], [1.1, 1], Extrapolation.CLAMP) }],
  }));
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          onPress={backFn}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          hitSlop={12}
          style={styles.back}
        >
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
      ) : null}
      <Animated.View style={[{ flex: 1, transformOrigin: 'left center' }, largeStyle]}>
        <AppText variant={large ? 'h1' : 'h3'} accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </Animated.View>
      {right}
    </View>
  );
}

export function HeaderIconButton({ icon, onPress, label }: { icon: ComponentProps<typeof Feather>['name']; onPress: () => void; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.iconBtn, { borderColor: colors.borderStrong, opacity: pressed ? 0.6 : 1 }]}
    >
      <Feather name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

export type RowIcon =
  | { set: 'feather'; name: ComponentProps<typeof Feather>['name'] }
  | { set: 'mci'; name: ComponentProps<typeof MaterialCommunityIcons>['name'] };

export function RowIconView({ icon, size = 20, color }: { icon: RowIcon; size?: number; color?: string }) {
  const { colors } = useTheme();
  const c = color ?? colors.text;
  return icon.set === 'feather' ? <Feather name={icon.name} size={size} color={c} /> : <MaterialCommunityIcons name={icon.name} size={size + 2} color={c} />;
}

export function ListRow({
  icon,
  leading,
  title,
  subtitle,
  right,
  chevron,
  onPress,
  card = true,
  testID,
  accessibilityLabel,
}: {
  icon?: RowIcon;
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  card?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      {leading ?? (icon ? <View style={[styles.rowIcon, { backgroundColor: colors.elevated }]}><RowIconView icon={icon} size={17} /></View> : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="body" weight="medium" style={{ fontSize: 15 }}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {chevron ? <Feather name="chevron-right" size={18} color={colors.textMuted} /> : null}
    </>
  );
  const style = [styles.row, card && { backgroundColor: colors.card, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }];
  if (!onPress) {
    return (
      <View style={style} testID={testID} accessibilityLabel={accessibilityLabel}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} style={style} scaleTo={0.98}>
      {content}
    </PressableScale>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="bodyStrong" accessibilityRole="header">
        {children}
      </AppText>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xl, minHeight: 40 },
  back: { width: 32, height: 40, justifyContent: 'center' },
  iconBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.lg },
  // Ícone num quadrado arredondado, como nas Definições do iPhone.
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  topBarLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  compact: { position: 'absolute', left: 0, right: 0, height: 44, alignItems: 'center', justifyContent: 'center' },
  compactBack: { position: 'absolute', left: 8, height: 44, justifyContent: 'center' },
  compactTitle: { maxWidth: '64%', textAlign: 'center' },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xxl, marginBottom: spacing.md },
});
