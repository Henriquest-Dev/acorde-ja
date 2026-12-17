import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppButton,
  AppHeader,
  AppText,
  FadeInItem,
  Screen,
  SectionTitle,
  toast,
} from "@/components";
import {
  BillingError,
  BillingNotConfiguredError,
  confirmWebReturn,
  FamilyMemberError,
  SignInRequiredError,
  fetchEntitlements,
  fetchPlanInfo,
  openBillingPortal,
  purchase,
  restorePurchases,
} from "@/features/billing/billing";
import {
  FREE_FEATURES,
  PAID_FEATURES,
  PAID_PLAN,
  formatUsd,
} from "@/features/billing/plans";
import { refreshPlan } from "@/features/billing/access";
import { IS_WEB } from "@/platform";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, spacing } from "@/theme/tokens";

const errorText = (e: unknown, fallback: string) =>
  e instanceof BillingError ||
  e instanceof BillingNotConfiguredError ||
  e instanceof SignInRequiredError ||
  e instanceof FamilyMemberError
    ? e.message
    : fallback;

function List({ items, muted }: { items: string[]; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {items.map((f) => (
        <View
          key={f}
          style={{
            flexDirection: "row",
            gap: spacing.sm,
            alignItems: "flex-start",
          }}
        >
          <Feather
            name="check"
            size={15}
            color={muted ? colors.textMuted : colors.text}
            style={{ marginTop: 2 }}
          />
          <AppText
            variant="small"
            tone={muted ? "secondary" : undefined}
            style={{ flex: 1 }}
          >
            {f}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Plano único: offly, $6.99 por mês, tudo incluído. */
export default function Billing() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const ent = useQuery({
    queryKey: ["entitlements"],
    queryFn: fetchEntitlements,
  });
  const planInfo = useQuery({
    queryKey: ["plan-info"],
    queryFn: fetchPlanInfo,
  });

  // Site: regresso do PayPal (/settings/billing?paypal=ok&subscription_id=I-...).
  const params = useLocalSearchParams<{
    paypal?: string;
    subscription_id?: string;
  }>();
  const handled = useRef(false);
  useEffect(() => {
    if (!IS_WEB || handled.current || !params.paypal) return;
    handled.current = true;
    router.setParams({
      paypal: undefined,
      subscription_id: undefined,
      token: undefined,
      ba_token: undefined,
    } as never);
    if (params.paypal !== "ok") {
      toast("Pagamento cancelado. Nada foi cobrado.");
      return;
    }
    toast("A confirmar o pagamento com o PayPal…");
    void confirmWebReturn(params.subscription_id ?? null).then((st) => {
      void ent.refetch();
      void refreshPlan();
      toast(
        st.entitlements.length
          ? "Plano activo. Obrigado!"
          : "Ainda não recebemos a confirmação do PayPal. Toca em «Restaurar compras» daqui a um minuto.",
      );
    });
  }, [params.paypal, params.subscription_id, ent]);

  const member = planInfo.data?.familyMember === true;
  const active = (ent.data?.entitlements ?? []).length > 0;
  const price = PAID_PLAN.monthly!;

  const buy = async () => {
    setBusy(true);
    try {
      const state = await purchase("offly", price);
      void ent.refetch();
      void refreshPlan();
      toast(
        state.entitlements.length
          ? "Plano activo. Obrigado!"
          : "Ainda não recebemos a confirmação do PayPal. Se pagaste, toca em «Restaurar compras» daqui a um minuto.",
      );
    } catch (e) {
      toast(errorText(e, "Não foi possível abrir o pagamento."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="billing"
      footer={
        member ? (
          <View
            style={[
              styles.box,
              { borderColor: colors.border, backgroundColor: colors.card },
            ]}
            testID="billing-family-member"
          >
            <Feather name="users" size={18} color={colors.text} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">
                Incluído no plano da família
              </AppText>
              <AppText variant="small" tone="secondary">
                {planInfo.data?.paidBy
                  ? `Quem paga é ${planInfo.data.paidBy}, o responsável do grupo.`
                  : "Quem paga é o responsável do grupo."}{" "}
                Não precisas de pagar nada.
              </AppText>
            </View>
          </View>
        ) : active ? null : (
          <View style={{ gap: spacing.sm }}>
            <AppButton
              label={`Assinar por ${formatUsd(price.usd)}/mês`}
              onPress={buy}
              loading={busy}
              testID="billing-cta"
            />
            <AppText variant="caption" tone="muted" align="center">
              Renova todos os meses. Cancela quando quiseres, sem custos.
            </AppText>
          </View>
        )
      }
    >
      <AppHeader title="Plano" back />
      <FadeInItem index={0}>
        <AppText
          variant="display"
          style={{ fontSize: 40, letterSpacing: -1.5 }}
        >
          offly
        </AppText>
        <AppText
          variant="body"
          tone="secondary"
          style={{ marginTop: spacing.xs }}
        >
          Um só plano, com tudo. Para ti e para até 5 pessoas da tua família.
        </AppText>
      </FadeInItem>

      {active ? (
        <View
          style={[
            styles.box,
            { borderColor: colors.text, marginTop: spacing.xl },
          ]}
          testID="billing-current"
        >
          <Feather name="check-circle" size={18} color={colors.text} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">
              {member ? "Plano da família activo" : "Plano offly activo"}
            </AppText>
            <AppText variant="caption" tone="muted">
              {ent.data?.expiresAt
                ? `Renova ou termina a ${new Date(ent.data.expiresAt).toLocaleDateString("pt-PT")}`
                : "Sem data de fim"}
            </AppText>
          </View>
          {member ? null : (
            <AppText
              variant="small"
              style={{ textDecorationLine: "underline" }}
              onPress={() =>
                void openBillingPortal().then((ok) =>
                  ok
                    ? undefined
                    : toast("Para gerir a subscrição, contacte o suporte."),
                )
              }
            >
              Gerir
            </AppText>
          )}
        </View>
      ) : null}

      <FadeInItem index={1}>
        <View
          style={[
            styles.card,
            {
              borderColor: colors.text,
              backgroundColor: colors.card,
              marginTop: spacing.xl,
            },
          ]}
          testID="plan-offly"
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
            }}
          >
            <View>
              <AppText variant="h3">offly</AppText>
              <AppText variant="caption" tone="muted">
                {PAID_PLAN.tagline}
              </AppText>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <AppText variant="h2" style={{ fontSize: 28 }}>
                {formatUsd(price.usd)}
              </AppText>
              <AppText variant="caption" tone="muted">
                por mês
              </AppText>
            </View>
          </View>
          <View style={{ marginTop: spacing.lg }}>
            <AppText
              variant="caption"
              tone="muted"
              style={{ marginBottom: spacing.sm }}
            >
              TUDO O QUE É GRÁTIS, E AINDA:
            </AppText>
            <List items={PAID_FEATURES} />
          </View>
        </View>
      </FadeInItem>

      <SectionTitle>Grátis para sempre</SectionTitle>
      <FadeInItem index={2}>
        <View
          style={[styles.card, { borderColor: colors.border }]}
          testID="plan-free"
        >
          <List items={FREE_FEATURES} muted />
        </View>
      </FadeInItem>

      <AppButton
        label="Restaurar compras"
        variant="ghost"
        size="sm"
        style={{ marginTop: spacing.lg }}
        onPress={() =>
          void restorePurchases()
            .then((st) => {
              void ent.refetch();
              void refreshPlan();
              toast(
                st.entitlements.length
                  ? "Plano restaurado."
                  : "Não encontrámos um plano activo nesta conta.",
              );
            })
            .catch((e) =>
              toast(errorText(e, "Não foi possível restaurar."), "error"),
            )
        }
      />
      <AppText
        variant="caption"
        tone="muted"
        align="center"
        style={{ marginTop: spacing.sm }}
      >
        Preço em dólares americanos (USD). O pagamento é feito no PayPal; o
        offly nunca vê os dados do teu cartão. Se a subscrição terminar durante
        um desafio, a proteção mantém-se até à data escolhida.
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  card: { borderRadius: radii.lg, padding: spacing.lg, borderWidth: 1 },
});
