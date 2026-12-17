/**
 * Planos do offly (USD). Um só plano pago, igual para todos.
 *
 * O `productId` tem de coincidir com supabase/functions/_shared/paypal.ts
 * (PAYPAL_PLANS) e com product_entitlements() na base de dados.
 */

export type PlanId = 'free' | 'offly';

export interface PlanPrice {
  /** Preço em USD. */
  usd: number;
  productId: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  /** Preço mensal; o plano Grátis não tem. */
  monthly?: PlanPrice;
  features: string[];
}

export const CURRENCY = 'USD';

/** O que é grátis para sempre (em todos os aparelhos). */
export const FREE_FEATURES = [
  'Desafios de dias limpos com contador',
  'Hábitos novos para pôr no lugar',
  'Respiração guiada e sessões de foco',
  'Proteção do aparelho contra sites adultos',
  '«Preciso de ajuda agora» sempre disponível',
];

/** O que o plano offly acrescenta. */
export const PAID_FEATURES = [
  'O Offy, assistente para os momentos de impulso, a qualquer hora',
  'Família: até 5 pessoas incluídas e painel do responsável',
  'Android completo: limites em todas as apps, sites adultos e de apostas, horários e modo estrito',
  'Pausa de intenção antes de abrir apps (Android)',
  'Relatórios completos do tempo de ecrã (Android)',
];

export const PLANS: Plan[] = [
  { id: 'free', name: 'Grátis', tagline: 'Para começar hoje', features: FREE_FEATURES },
  {
    id: 'offly',
    name: 'offly',
    tagline: 'Tudo incluído, para ti e para a tua família',
    monthly: { usd: 6.99, productId: 'offly_monthly' },
    features: PAID_FEATURES,
  },
];

export const PAID_PLAN = PLANS[1]!;

export function formatUsd(v: number): string {
  return `$${v.toFixed(2)}`;
}
