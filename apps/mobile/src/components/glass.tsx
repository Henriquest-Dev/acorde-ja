/**
 * Vidro ao estilo do iPhone.
 * - iPhone com iOS 26+: «Liquid Glass» nativo da Apple (GlassView).
 * - iPhone mais antigo e site: desfoque do que está por trás (BlurView / backdrop-filter).
 * - Android: camada translúcida sólida (o desfoque nativo do Android custa bateria
 *   e exige envolver o ecrã inteiro, por isso fica uma superfície fosca limpa).
 * Por cima vai sempre um fio de luz no contorno, como nos materiais da Apple.
 */
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { glass } from '@/theme/tokens';

const LIQUID = Platform.OS === 'ios' && safeLiquid();

function safeLiquid() {
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

export function Glass({
  children,
  style,
  intensity = 60,
  stroke = true,
  interactive,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  /** Fio de luz no contorno. */
  stroke?: boolean;
  /** Liquid Glass reage ao toque (iOS 26). */
  interactive?: boolean;
}) {
  const { scheme } = useTheme();
  const g = glass[scheme];
  const border = stroke ? { borderWidth: StyleSheet.hairlineWidth, borderColor: g.stroke } : null;

  if (LIQUID) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme={scheme} isInteractive={interactive} style={[styles.clip, style]}>
        {children}
      </GlassView>
    );
  }
  if (Platform.OS === 'android') {
    return <View style={[styles.clip, { backgroundColor: g.fallback }, border, style]}>{children}</View>;
  }
  return (
    <View style={[styles.clip, border, style]}>
      <BlurView intensity={intensity} tint={g.tint} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: g.fill }]} pointerEvents="none" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
