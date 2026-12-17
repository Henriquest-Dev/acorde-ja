/**
 * «Proteção» na versão web, por aparelho.
 * - iPhone/iPad: perfil de DNS (filtra sites adultos no aparelho inteiro) + Tempo de Ecrã guiado
 *   (limites de apps, apostas e um código guardado por uma pessoa de confiança).
 * - Android: app offly (bloqueio completo) ou DNS privado.
 * - Computador: perfil (Mac) ou DNS (Windows / navegador).
 * Um site não consegue bloquear outras apps: aqui só prometemos o que o aparelho faz de verdade.
 */
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import {
  AppButton,
  AppCard,
  AppHeader,
  AppText,
  ListRow,
  Screen,
  SectionTitle,
  SegmentedControl,
  toast,
} from "@/components";
import { ANDROID_APP_URL, webUrl } from "@/platform";
import { useTheme } from "@/theme/ThemeProvider";
import { radii, spacing } from "@/theme/tokens";

/** Perfil servido pelo Supabase com o tipo que o Safari reconhece; o site é a reserva. */
const PROFILE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL
  ? `${process.env.EXPO_PUBLIC_SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/protection-profile`
  : webUrl("protecao/offly.mobileconfig");

type Device = "iphone" | "android" | "computer";

const DNS_HOST = "family-filter-dns.cleanbrowsing.org";
const DOH_URL = "https://doh.cleanbrowsing.org/doh/family-filter/";
const DNS_V4 = ["185.228.168.168", "185.228.169.168"];
const GAMBLING_SITES = [
  "bet365.com",
  "betano.com",
  "sportingbet.com",
  "betfair.com",
  "blaze.com",
  "pixbet.com",
  "estrelabet.com",
  "placard.pt",
  "betclic.pt",
  "solverde.pt",
];
const STEPS_KEY = "offly.protection.steps";

function detectDevice(): Device {
  if (Platform.OS !== "web" || typeof navigator === "undefined")
    return "android";
  const ua = navigator.userAgent;
  if (
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  )
    return "iphone";
  if (/Android/.test(ua)) return "android";
  return "computer";
}

function loadSteps(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(STEPS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copiado.");
  } catch {
    toast(text);
  }
}

/** Testa se um domínio adulto conhecido está bloqueado pelo DNS deste aparelho. */
async function testFilter(): Promise<"protected" | "open"> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    await fetch(`https://www.pornhub.com/favicon.ico?offly=${Date.now()}`, {
      mode: "no-cors",
      cache: "no-store",
      signal: ctrl.signal,
    });
    return "open";
  } catch {
    return "protected";
  } finally {
    clearTimeout(t);
  }
}

function Step({
  id,
  title,
  children,
  steps,
  onToggle,
}: {
  id: string;
  title: string;
  children: ReactNode;
  steps: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  const { colors } = useTheme();
  const done = !!steps[id];
  return (
    <View
      style={[
        styles.step,
        { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <Pressable
        onPress={() => onToggle(id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={title}
        style={[
          styles.check,
          {
            borderColor: done ? colors.text : colors.border,
            backgroundColor: done ? colors.text : "transparent",
          },
        ]}
        testID={`step-${id}`}
      >
        {done ? (
          <Feather name="check" size={14} color={colors.background} />
        ) : null}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText
          variant="bodyStrong"
          style={
            done
              ? { textDecorationLine: "line-through", opacity: 0.6 }
              : undefined
          }
        >
          {title}
        </AppText>
        {children}
      </View>
    </View>
  );
}

function P({ children }: { children: ReactNode }) {
  return (
    <AppText variant="small" tone="secondary">
      {children}
    </AppText>
  );
}

function Copyable({ value }: { value: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => void copy(value)}
      style={[styles.code, { borderColor: colors.border }]}
      accessibilityLabel={`Copiar ${value}`}
    >
      <AppText
        variant="small"
        style={{
          fontFamily: Platform.select({
            web: "ui-monospace, monospace",
            default: undefined,
          }),
          flex: 1,
        }}
      >
        {value}
      </AppText>
      <Feather name="copy" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

export function WebProtection() {
  const { colors } = useTheme();
  const [device, setDevice] = useState<Device>(detectDevice);
  const [steps, setSteps] = useState<Record<string, boolean>>(loadSteps);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<"protected" | "open" | null>(null);

  const toggle = (id: string) =>
    setSteps((cur) => {
      const next = { ...cur, [id]: !cur[id] };
      try {
        localStorage.setItem(STEPS_KEY, JSON.stringify(next));
      } catch {
        /* sem armazenamento: fica só nesta visita */
      }
      return next;
    });

  const runTest = async () => {
    setTesting(true);
    setResult(await testFilter());
    setTesting(false);
  };

  const TestCard = (
    <AppCard style={{ marginTop: spacing.lg }}>
      <AppText variant="bodyStrong">Confirmar que está a funcionar</AppText>
      <P>
        Depois de instalar, testa aqui. O offly tenta abrir um site adulto
        conhecido e diz-te se foi bloqueado.
      </P>
      <AppButton
        label={testing ? "A testar…" : "Testar proteção"}
        variant="secondary"
        loading={testing}
        onPress={runTest}
        style={{ marginTop: spacing.md }}
        testID="protection-test"
      />
      {result ? (
        <View
          style={[
            styles.result,
            {
              borderColor: result === "protected" ? colors.text : colors.border,
            },
          ]}
          testID="protection-result"
        >
          <Feather
            name={result === "protected" ? "shield" : "alert-triangle"}
            size={16}
            color={colors.text}
          />
          <AppText variant="small" style={{ flex: 1 }}>
            {result === "protected"
              ? "Protegido: o site adulto foi bloqueado neste aparelho."
              : "Ainda não está protegido: o site abriu. Revê os passos acima e volta a testar."}
          </AppText>
        </View>
      ) : null}
    </AppCard>
  );

  return (
    <Screen testID="protection-web">
      <AppHeader title="Proteção" back onBack={() => router.navigate("/")} />
      <AppText variant="body" tone="secondary">
        Protege este aparelho em poucos minutos. Escolhe o teu aparelho e segue
        os passos — marca cada um quando terminares.
      </AppText>
      <View style={{ marginTop: spacing.lg }}>
        <SegmentedControl
          options={[
            { value: "iphone", label: "iPhone" },
            { value: "android", label: "Android" },
            { value: "computer", label: "Computador" },
          ]}
          value={device}
          onChange={(v) => {
            setDevice(v);
            setResult(null);
          }}
          testID="protection-device"
        />
      </View>

      {device === "iphone" ? (
        <>
          <SectionTitle>
            1 · Bloquear sites adultos no iPhone inteiro
          </SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="ios-profile"
            title="Instalar o perfil de proteção do offly"
          >
            <P>
              Funciona no Safari, no Chrome, nas apps e nos dados móveis. Abre
              esta página no Safari e toca no botão.
            </P>
            <AppButton
              label="Instalar perfil"
              onPress={() =>
                void Linking.openURL(PROFILE_URL)
              }
              style={{ marginTop: spacing.sm }}
              testID="protection-profile"
            />
            <P>
              Depois: Definições → «Perfil descarregado» → Instalar → escreve o
              código do iPhone → Instalar. O iPhone mostra «Não verificado»: é
              normal para perfis fora da App Store.
            </P>
          </Step>

          <SectionTitle>
            2 · Bloquear apps e apostas com o Tempo de Ecrã
          </SectionTitle>
          <P>
            O Tempo de Ecrã é o bloqueio da própria Apple. Com o código guardado
            por outra pessoa, não o consegues desligar num momento de impulso.
            (No Brasil chama-se «Tempo de Uso».)
          </P>
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            <Step
              steps={steps}
              onToggle={toggle}
              id="ios-st-on"
              title="Ativar o Tempo de Ecrã"
            >
              <P>
                Definições → Tempo de Ecrã → Ativar Tempo de Ecrã → «Este é o
                meu iPhone».
              </P>
            </Step>
            <Step
              steps={steps}
              onToggle={toggle}
              id="ios-st-code"
              title="Pedir a uma pessoa de confiança para criar o código"
            >
              <P>
                Definições → Tempo de Ecrã → «Bloquear definições do Tempo de
                Ecrã». Entrega o iPhone a essa pessoa (família ou padrinho de
                recuperação) para escrever um código de 4 números que tu não
                sabes.
              </P>
            </Step>
            <Step
              steps={steps}
              onToggle={toggle}
              id="ios-st-limits"
              title="Pôr limites nas apps que te prendem"
            >
              <P>
                Tempo de Ecrã → Limites de apps → Adicionar limite → escolhe
                Redes sociais, Jogos ou apps concretas (TikTok, Instagram…) →
                define o tempo por dia → ativa «Bloquear no fim do limite».
              </P>
            </Step>
            <Step
              steps={steps}
              onToggle={toggle}
              id="ios-st-bets"
              title="Apagar as apps de apostas e impedir que voltem"
            >
              <P>
                Apaga as apps de apostas. Depois: Tempo de Ecrã → Restrições de
                conteúdo e privacidade → ativar → Compras na App Store e iTunes
                → Instalar apps → Não permitir. Assim não as consegues voltar a
                instalar sem o código.
              </P>
            </Step>
            <Step
              steps={steps}
              onToggle={toggle}
              id="ios-st-sites"
              title="Bloquear sites de apostas no Safari"
            >
              <P>
                Restrições de conteúdo e privacidade → Restrições de conteúdo →
                Conteúdo web → Limitar sites para adultos → «Nunca permitir» →
                Adicionar site. Junta estes (toca para copiar):
              </P>
              <View style={{ gap: 6, marginTop: 4 }}>
                {GAMBLING_SITES.map((s) => (
                  <Copyable key={s} value={s} />
                ))}
              </View>
            </Step>
          </View>
          {TestCard}
        </>
      ) : null}

      {device === "android" ? (
        <>
          <SectionTitle>1 · Bloqueio completo com o app offly</SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="and-app"
            title="Instalar o app offly para Android"
          >
            <P>
              Limites de tempo por app, bloqueio de sites adultos e de apostas,
              horários, modo estrito e o tempo de ecrã de cada app. Entra com
              esta mesma conta.
            </P>
            <AppButton
              label="Descarregar para Android"
              onPress={() => void Linking.openURL(ANDROID_APP_URL)}
              style={{ marginTop: spacing.sm }}
              testID="protection-apk"
            />
            <P>
              Se o Android pedir, autoriza o Chrome a instalar apps «de origem
              desconhecida» — o offly não está na Play Store.
            </P>
          </Step>

          <SectionTitle>
            2 · Filtro de sites adultos no telemóvel inteiro
          </SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="and-dns"
            title="Ligar o DNS privado"
          >
            <P>
              Funciona mesmo sem o app. Definições → Rede e Internet (ou
              Ligações) → DNS privado → «Nome de anfitrião do fornecedor» →
              escreve:
            </P>
            <Copyable value={DNS_HOST} />
            <P>
              Guarda. A partir daí todas as apps e navegadores passam pelo
              filtro.
            </P>
          </Step>
          {TestCard}
        </>
      ) : null}

      {device === "computer" ? (
        <>
          <SectionTitle>Mac</SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="mac-profile"
            title="Instalar o perfil de proteção"
          >
            <P>O mesmo perfil do iPhone também funciona no Mac.</P>
            <AppButton
              label="Descarregar perfil"
              variant="secondary"
              onPress={() =>
                void Linking.openURL(PROFILE_URL)
              }
              style={{ marginTop: spacing.sm }}
            />
            <P>
              Depois: Definições do Sistema → Privacidade e segurança → Perfis →
              offly · Proteção → Instalar.
            </P>
          </Step>

          <SectionTitle>Windows</SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="win-dns"
            title="Mudar o DNS do Windows"
          >
            <P>
              Definições → Rede e Internet → Wi-Fi ou Ethernet → Propriedades →
              Atribuição de servidor DNS → Editar → Manual → IPv4 ligado:
            </P>
            {DNS_V4.map((ip) => (
              <Copyable key={ip} value={ip} />
            ))}
            <P>
              Em «Encriptação de DNS» escolhe «Apenas encriptado (DNS sobre
              HTTPS)» se aparecer.
            </P>
          </Step>

          <SectionTitle>Só no navegador (Chrome, Edge)</SectionTitle>
          <Step
            steps={steps}
            onToggle={toggle}
            id="browser-dns"
            title="Ligar o DNS seguro do navegador"
          >
            <P>
              Definições → Privacidade e segurança → Segurança → «Usar DNS
              seguro» → Personalizado → cola:
            </P>
            <Copyable value={DOH_URL} />
          </Step>
          {TestCard}
        </>
      ) : null}

      <AppText variant="caption" tone="muted" style={{ marginTop: spacing.lg }}>
        O filtro de sites é o CleanBrowsing Family (gratuito): bloqueia conteúdo
        adulto e os proxies e VPNs usados para o contornar. Os sites de apostas
        bloqueiam-se no Tempo de Ecrã (iPhone) ou no app offly (Android).
      </AppText>

      <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
        <ListRow
          icon={{ set: "feather", name: "users" }}
          title="Família"
          subtitle="Acompanhar e proteger os telemóveis da família"
          chevron
          onPress={() => router.push("/family")}
        />
        <ListRow
          icon={{ set: "feather", name: "life-buoy" }}
          title="Preciso de ajuda agora"
          subtitle="Linhas de apoio do teu país"
          chevron
          onPress={() => router.push("/help-now")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  code: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  result: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
});
