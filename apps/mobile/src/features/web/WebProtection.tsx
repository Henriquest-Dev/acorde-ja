/** «Proteção» na versão web: explica onde vive o bloqueio e leva ao que o site pode fazer. */
import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { AppButton, AppCard, AppHeader, AppText, ListRow, Screen } from '@/components';
import { ANDROID_APP_URL } from '@/platform';
import { spacing } from '@/theme/tokens';

export function WebProtection() {
  return (
    <Screen testID="protection-web">
      <AppHeader title="Proteção" back onBack={() => router.navigate('/')} />
      <AppCard>
        <AppText variant="bodyStrong">O bloqueio funciona no telemóvel</AppText>
        <AppText variant="small" tone="secondary" style={{ marginTop: 4 }}>
          Limites de tempo por app, bloqueio de sites adultos e de apostas, horários e modo restrito precisam do app offly no Android. Entra
          lá com esta mesma conta: o plano, a família e o assistente são os mesmos.
        </AppText>
        <AppButton
          label="Descarregar para Android"
          variant="secondary"
          style={{ marginTop: spacing.md }}
          onPress={() => void Linking.openURL(ANDROID_APP_URL)}
        />
      </AppCard>
      <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
        <ListRow
          icon={{ set: 'feather', name: 'users' }}
          title="Família"
          subtitle="Ver o uso e definir limites nos telemóveis da família"
          chevron
          onPress={() => router.push('/family')}
        />
        <ListRow
          icon={{ set: 'feather', name: 'life-buoy' }}
          title="Preciso de ajuda agora"
          subtitle="Linhas de apoio do teu país"
          chevron
          onPress={() => router.push('/help-now')}
        />
      </View>
    </Screen>
  );
}
