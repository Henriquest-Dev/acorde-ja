import {
  Inter_200ExtraLight,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Network from 'expo-network';
import * as Notifications from 'expo-notifications';
import { Stack, router, useRootNavigationState, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppButton, AppErrorState, AppLogo, AppText, AppToastHost } from '@/components';
import { getDb } from '@/database/db';
import { installDevWebHook } from '@/dev/webHook';
import { ensureDefaultLimits, ensureDefaultSchedule } from '@/repositories/limits';
import { configureNotifications } from '@/services/notifications';
import { enforceChallengeLock } from '@/services/challenge';
import { refreshFamilyLink } from '@/services/family';
import { refreshPlan } from '@/features/billing/access';
import { IS_WEB } from '@/platform';
import { pullProfile } from '@/services/profile';
import { getSupabase, isBackendConfigured } from '@/services/supabase';
import { flushSync } from '@/services/sync';
import { syncRulesToNative } from '@/services/usage';
import { usePrefs } from '@/stores/prefs';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000 } },
});
installDevWebHook(queryClient);

AppState.addEventListener('change', (s) => {
  focusManager.setFocused(s === 'active');
  // Ao voltar ao app, relê o plano (no máximo a cada 10 minutos).
  if (s === 'active' && Date.now() - usePrefs.getState().prefs.plan.checkedAt > 10 * 60_000) void refreshPlan().catch(() => undefined);
});

/** Arranque: base de dados, preferências, valores por defeito e regras nativas. */
async function bootSequence(loadPrefs: () => Promise<void>) {
  await getDb();
  await loadPrefs();
  await ensureDefaultLimits();
  await ensureDefaultSchedule();
  configureNotifications();
  await syncRulesToNative().catch(() => undefined);
  await enforceChallengeLock().catch(() => undefined);
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_200ExtraLight, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [bootError, setBootError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const { prefs, loaded, load } = usePrefs();

  const boot = useCallback(() => {
    // Estado só é actualizado depois das operações assíncronas (callbacks .then).
    void bootSequence(load).then(
      () => setReady(true),
      (e: unknown) => setBootError(e instanceof Error ? e.message : String(e)),
    );
  }, [load]);

  useEffect(() => {
    boot();
  }, [boot]);

  const retryBoot = useCallback(() => {
    setBootError(null);
    boot();
  }, [boot]);

  useEffect(() => {
    if ((fontsLoaded || fontError) && (ready || bootError)) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded, fontError, ready, bootError]);

  // Ao regressar ao primeiro plano: reaplica regras e sincroniza a fila.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      void syncRulesToNative().catch(() => undefined);
      void enforceChallengeLock().catch(() => undefined);
      void flushSync().catch(() => undefined);
      void refreshFamilyLink()
        .then((r) => (r?.limitsChanged ? queryClient.invalidateQueries({ queryKey: ['limits'] }) : undefined))
        .catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ['today'] });
    });
    return () => sub.remove();
  }, []);

  // Sincronização após reconexão à Internet.
  useEffect(() => {
    const sub = Network.addNetworkStateListener((s) => {
      if (s.isConnected && s.isInternetReachable !== false) void flushSync().catch(() => undefined);
    });
    return () => sub.remove();
  }, []);

  // Abrir o aplicativo a partir de uma notificação com deep link.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('acordeja://')) router.push(url.replace('acordeja://', '/') as never);
    });
    return () => sub.remove();
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
      <SafeAreaProvider>
        <ThemeProvider preference={prefs.theme}>
          <QueryClientProvider client={queryClient}>
            <Shell
              bootError={bootError}
              onRetry={retryBoot}
              ready={ready && loaded}
              onboardingDone={prefs.onboardingDone}
              signedIn={prefs.signedIn}
              needsProfile={isBackendConfigured && prefs.signedIn && (prefs.displayName.trim().length < 2 || !prefs.country)}
              biometricLock={prefs.biometricLock}
            />
          </QueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell({
  bootError,
  onRetry,
  ready,
  onboardingDone,
  signedIn,
  needsProfile,
  biometricLock,
}: {
  bootError: string | null;
  onRetry: () => void;
  ready: boolean;
  onboardingDone: boolean;
  signedIn: boolean;
  needsProfile: boolean;
  biometricLock: boolean;
}) {
  const { colors, scheme } = useTheme();
  const segments = useSegments();
  const navState = useRootNavigationState();

  // Ordem de entrada: 1) login (só a primeira vez, depois funciona offline), 2) onboarding, 3) app.
  const needsLogin = isBackendConfigured && !signedIn;
  const landed = useRef(false);
  useEffect(() => {
    if (!ready || !navState?.key) return;
    const first = segments[0] as string | undefined;
    const second = segments[1] as string | undefined;
    if (first === 'auth' && second === 'callback') return;
    if (needsLogin) {
      // Ao abrir o app, o primeiro ecrã é sempre «Entrar» (a recuperação de palavra-passe só por escolha).
      if (first !== 'auth' || (!landed.current && second !== 'sign-in' && second !== 'sign-up')) router.replace('/auth/sign-in');
      landed.current = true;
      return;
    }
    // Depois de entrar: nome, país e números de ajuda (também para quem já tinha conta).
    if (needsProfile) {
      if (first !== 'profile-setup') router.replace('/profile-setup');
      return;
    }
    if (!onboardingDone && first !== 'onboarding' && first !== 'profile-setup') router.replace('/onboarding');
  }, [ready, navState?.key, onboardingDone, needsLogin, needsProfile, segments]);

  // A sessão do Supabase decide o «já entrou»: entrar (email, criar conta, ligação do email) ou sair.
  // Só depois de as preferências estarem carregadas (senão gravaria os valores por defeito por cima).
  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !ready) return;
    const set = (v: boolean) => {
      if (usePrefs.getState().prefs.signedIn !== v) void usePrefs.getState().update({ signedIn: v });
    };
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
        set(true);
        // Conta com sessão: sincronização automática (sem perguntar) e o perfil da conta no telemóvel.
        if (!usePrefs.getState().prefs.cloudSync) void usePrefs.getState().update({ cloudSync: true, aiConsent: true });
        void pullProfile().catch(() => undefined);
        void refreshPlan().catch(() => undefined);
      }
      if (event === 'SIGNED_OUT') {
        set(false);
        void usePrefs.getState().update({ plan: { entitlements: [], until: null, checkedAt: Date.now() } });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [ready]);

  if (bootError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
        <AppErrorState message={`Não foi possível abrir a base de dados local. ${bootError}`} onRetry={onRetry} />
      </View>
    );
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <View style={[{ flex: 1, backgroundColor: colors.background }, IS_WEB && { width: '100%', maxWidth: 560, alignSelf: 'center' }]}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: 'fade' }}>
        <Stack.Protected guard={!onboardingDone && !needsLogin}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={onboardingDone && !needsLogin}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="block" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          <Stack.Screen name="limit-warning" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          <Stack.Screen name="help-now" options={{ presentation: 'modal' }} />
          <Stack.Screen name="breathing" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="launcher" options={{ animation: 'fade', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Screen name="auth" />
        <Stack.Screen name="profile-setup" options={{ gestureEnabled: false }} />
      </Stack>
      {biometricLock && Platform.OS !== 'web' ? <BiometricGate /> : null}
      <AppToastHost />
    </View>
  );
}

/** Bloqueio biométrico local opcional (Face ID / impressão digital). */
function BiometricGate() {
  const { colors } = useTheme();
  const [locked, setLocked] = useState(true);
  const lastActive = useRef(0);

  const unlock = useCallback(() => {
    void LocalAuthentication.authenticateAsync({ promptMessage: 'Desbloquear o offly', cancelLabel: 'Cancelar' }).then((res) => {
      if (res.success) setLocked(false);
    });
  }, []);

  useEffect(() => {
    unlock();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') lastActive.current = Date.now();
      if (s === 'active' && Date.now() - lastActive.current > 60_000) {
        setLocked(true);
        unlock();
      }
    });
    return () => sub.remove();
  }, [unlock]);

  if (!locked) return null;
  return (
    <View
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: colors.background,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 20,
        padding: 32,
      }}
    >
      <AppLogo size={72} />
      <AppText variant="h2">offly</AppText>
      <AppButton label="Desbloquear" onPress={unlock} style={{ alignSelf: 'stretch' }} />
    </View>
  );
}
