import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { glass, springs } from '@/theme/tokens';
import { AppText } from './AppText';
import { Glass } from './glass';

const ICONS: Record<string, (color: string, focused: boolean) => ReactNode> = {
  index: (c, f) => <MaterialCommunityIcons name={f ? 'home-variant' : 'home-variant-outline'} size={22} color={c} />,
  protection: (c, f) => <MaterialCommunityIcons name={f ? 'shield-check' : 'shield-check-outline'} size={22} color={c} />,
  focus: (c) => <Feather name="clock" size={20} color={c} />,
  progress: (c) => <MaterialCommunityIcons name="chart-bar" size={22} color={c} />,
  assistant: (c) => <MaterialCommunityIcons name="robot-outline" size={22} color={c} />,
};

const BAR_HEIGHT = 62;
const SIDE = 16;

/** Teclado aberto: a barra flutuante esconde-se para não tapar o que se escreve. */
export function useKeyboardVisible() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/** Espaço que os ecrãs dos separadores deixam livre por baixo, para a barra flutuante. */
const TabBarSpace = createContext(0);
export const useTabBarSpace = () => useContext(TabBarSpace);

export function TabBarSpaceProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <TabBarSpace.Provider value={BAR_HEIGHT + Math.max(insets.bottom, 12) + 12}>{children}</TabBarSpace.Provider>;
}

/**
 * Barra de separadores flutuante em vidro (Início, Proteção, Foco, Progresso, IA).
 * Uma cápsula de seleção desliza com mola até ao separador tocado, como no iPhone.
 */
export function AppTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const itemW = width ? (width - 8) / count : 0;
  const x = useSharedValue(0);

  useEffect(() => {
    if (!itemW) return;
    const to = state.index * itemW;
    x.value = reduce ? to : withSpring(to, springs.snappy);
  }, [state.index, itemW, reduce, x]);

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const keyboard = useKeyboardVisible();
  if (keyboard) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
      <View style={[styles.shadow, Platform.OS === 'android' && { backgroundColor: glass[scheme].fallback }]}>
      <Glass style={styles.bar} interactive>
        <View accessibilityRole="tablist" style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {itemW ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pill,
                { width: itemW - 8, backgroundColor: scheme === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)' },
                pill,
              ]}
            />
          ) : null}
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const { options } = descriptors[route.key]!;
            const label = (options.title ?? route.name) as string;
            const color = focused ? colors.text : colors.textMuted;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
                testID={`tab-${route.name}`}
                onPress={() => {
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) {
                    void Haptics.selectionAsync().catch(() => undefined);
                    navigateToTab(route.key);
                  }
                }}
                style={styles.item}
              >
                <TabIcon focused={focused}>{ICONS[route.name]?.(color, focused)}</TabIcon>
                <AppText variant="caption" style={{ color, fontSize: 10, marginTop: 2 }} weight={focused ? 'semibold' : 'medium'}>
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Glass>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: SIDE, right: SIDE, alignItems: 'center' },
  bar: { flex: 1, borderRadius: BAR_HEIGHT / 2 },
  shadow: {
    width: '100%',
    maxWidth: 520,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  row: { flex: 1, flexDirection: 'row', paddingHorizontal: 4 },
  pill: { position: 'absolute', top: 5, bottom: 5, left: 8, borderRadius: (BAR_HEIGHT - 10) / 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
});

/** O ícone do separador escolhido dá um pequeno salto com mola. */
function TabIcon({ focused, children }: { focused: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (focused && !reduce) s.value = withSequence(withSpring(1.16, springs.snappy), withSpring(1, springs.bouncy));
  }, [focused, reduce, s]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={anim}>{children}</Animated.View>;
}
