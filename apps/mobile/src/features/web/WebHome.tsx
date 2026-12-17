/**
 * Início na versão web: o que o site faz bem (assistente, foco, respiração, hábitos,
 * desafio, família e ajuda). Medir e bloquear apps é só no app Android.
 */
import { formatShortDate, greeting, todaySummary } from "@acorde/core";
import { Feather } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import {
  AppCard,
  AppText,
  FadeInItem,
  HeaderIconButton,
  ListRow,
  Offy,
  Screen,
  type RowIcon,
} from "@/components";
import { useActiveChallenges, useHabitsWeek } from "@/hooks/queries";
import { ANDROID_APP_URL } from "@/platform";
import { usePrefs } from "@/stores/prefs";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, spacing } from "@/theme/tokens";

const ACTIONS: {
  title: string;
  subtitle: string;
  icon: RowIcon;
  href: Href;
}[] = [
  {
    title: "Respirar 2 minutos",
    subtitle: "Quando a vontade aperta",
    icon: { set: "feather", name: "wind" },
    href: "/breathing",
  },
  {
    title: "Sessão de foco",
    subtitle: "Temporizador com sons calmos",
    icon: { set: "feather", name: "clock" },
    href: "/focus",
  },
  {
    title: "Família",
    subtitle: "Acompanhar os telemóveis da família",
    icon: { set: "feather", name: "users" },
    href: "/family",
  },
];

export function WebHome() {
  const { colors } = useTheme();
  const now = new Date();
  const name = usePrefs((s) => s.prefs.displayName)
    .trim()
    .split(" ")[0];
  const habits = useHabitsWeek(now);
  const challenges = useActiveChallenges();
  const habitToday = habits.data
    ? todaySummary(habits.data.habits, habits.data.entries, now)
    : null;
  const challenge = challenges.data?.[0];

  return (
    <Screen testID="dashboard-web">
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="muted">
            {formatShortDate(now)}
          </AppText>
          <AppText
            variant="h2"
            style={{ fontSize: 22 }}
            accessibilityRole="header"
          >
            {name
              ? `${greeting(now).replace("!", "")}, ${name}!`
              : greeting(now)}
          </AppText>
        </View>
        <HeaderIconButton
          icon="settings"
          label="Configurações"
          onPress={() => router.push("/settings")}
        />
      </View>

      <FadeInItem index={0}>
        <Pressable
          onPress={() => router.push("/assistant")}
          accessibilityRole="button"
          style={[
            styles.offyCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          testID="web-talk-offy"
        >
          <Offy size={72} mood="joy" />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Falar com o Offy</AppText>
            <AppText variant="small" tone="secondary">
              Estou aqui para os momentos difíceis. Sem julgamentos.
            </AppText>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        </Pressable>
      </FadeInItem>

      <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
        {challenge ? (
          <ListRow
            icon={{ set: "feather", name: "award" }}
            title={challenge.label}
            subtitle={`Dia ${challenge.stats.dayNumber} de ${challenge.stats.total}`}
            chevron
            onPress={() => router.push("/challenge")}
          />
        ) : (
          <ListRow
            icon={{ set: "feather", name: "award" }}
            title="Começar um desafio"
            subtitle="Dias seguidos sem recaídas"
            chevron
            onPress={() => router.push("/challenge")}
          />
        )}
        <ListRow
          icon={{ set: "feather", name: "check-square" }}
          title="Hábitos"
          subtitle={
            habitToday && habitToday.due > 0
              ? `${habitToday.done} de ${habitToday.due} hoje`
              : "Criar o primeiro hábito"
          }
          chevron
          onPress={() => router.push("/habits")}
        />
        {ACTIONS.map((a) => (
          <ListRow
            key={a.title}
            icon={a.icon}
            title={a.title}
            subtitle={a.subtitle}
            chevron
            onPress={() => router.push(a.href)}
          />
        ))}
      </View>

      <AppCard
        style={{ marginTop: spacing.xl }}
        testID="web-protect-card"
        onPress={() => router.push("/protection")}
        accessibilityLabel="Proteger este aparelho"
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
          }}
        >
          <Feather name="shield" size={22} color={colors.text} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Proteger este aparelho</AppText>
            <AppText variant="small" tone="secondary" style={{ marginTop: 2 }}>
              Sites adultos bloqueados no telemóvel inteiro, apps e apostas com
              o Tempo de Ecrã, e bloqueio completo no Android.
            </AppText>
          </View>
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        </View>
      </AppCard>

      <Pressable
        onPress={() => router.push("/help-now")}
        accessibilityRole="button"
        style={styles.help}
        hitSlop={8}
      >
        <Feather name="life-buoy" size={14} color={colors.textMuted} />
        <AppText variant="caption" tone="muted">
          Preciso de ajuda agora
        </AppText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  offyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    marginTop: spacing.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  help: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.xxl,
    paddingVertical: spacing.sm,
  },
});
