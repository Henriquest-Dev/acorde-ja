import { Platform } from 'react-native';

/** Versão web (site / app instalada pelo navegador). Sem medir nem bloquear apps: isso só existe no Android. */
export const IS_WEB = Platform.OS === 'web';

/** Onde descarregar o app Android (bloqueio de apps e sites). Configurável no site. */
export const ANDROID_APP_URL =
  process.env.EXPO_PUBLIC_ANDROID_APP_URL || 'https://github.com/henriquest-dev/acorde-ja/raw/ccr-f6e1192c-17op39/release/offly-0.2.6.apk';

/** Rotas que só fazem sentido no telemóvel (medir e bloquear apps, launcher, permissões). */
export const NATIVE_ONLY_ROUTES = [
  '/settings/limits',
  '/settings/schedules',
  '/settings/permissions',
  '/settings/launcher',
  '/settings/strict',
  '/protection',
];
