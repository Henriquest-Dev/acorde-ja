/**
 * Movimento ao estilo do iPhone: tudo responde ao dedo com molas (inércia real,
 * sem durações fixas), as listas entram em cascata curta e o conteúdo assenta
 * suavemente. Nada pulsa nem se repete sozinho — o offly serve para largar o
 * ecrã, não para o prender. Respeita «Reduzir movimento» do sistema.
 */
import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { IS_WEB } from '@/platform';
import { springs } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Toque com mola: encolhe e escurece ligeiramente, e volta com um pequeno ressalto. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: 1 - (1 - s.value) * 4 }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        if (!reduce) s.set(withSpring(scaleTo, springs.snappy));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduce) s.set(withSpring(1, springs.bouncy));
        rest.onPressOut?.(e);
      }}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Entrada: sobe e aparece com mola, em cascata curta pelo `index` (máx. 8 passos). */
export function FadeInItem({ children, style, index = 0 }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const entering = reduce
    ? FadeIn.duration(120)
    : IS_WEB
      ? // No site, as entradas com mola do Reanimated tiram o elemento do lugar; usa uma curva suave.
        FadeInDown.duration(380).delay(Math.min(index, 8) * 45)
      : FadeInDown.springify()
        .damping(springs.smooth.damping)
        .stiffness(springs.smooth.stiffness)
        .delay(Math.min(index, 8) * 45);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}
