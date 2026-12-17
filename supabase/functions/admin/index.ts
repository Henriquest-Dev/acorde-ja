// Edge Function do painel de administrador (com JWT).
// Segurança:
// - só contas em admin_users; papel 'owner' para ações que escrevem (ressincronizar);
// - exige 2FA (sessão aal2), salvo ADMIN_REQUIRE_MFA=false;
// - CORS só para o site do offly (WEB_APP_URL) e ADMIN_ORIGINS;
// - limite de 120 pedidos por minuto por admin; cada pedido fica em audit_logs;
// - nenhuma chave sai do servidor: o painel só recebe dados já filtrados.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { accessToken, decide, getSubscription, paypalApi, paypalEnvFromDeno, planById, SUB_ID_RE } from '../_shared/paypal.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['', 'access', 'active', 'canceled', 'expired', 'refunded'];
const PER_MINUTE = 120;

const origins = (): string[] => {
  const list = [Deno.env.get('WEB_APP_URL') ?? '', ...(Deno.env.get('ADMIN_ORIGINS') ?? '').split(',')];
  return list
    .map((s) => {
      try {
        return new URL(s.trim()).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean);
};

function claims(jwt: string): Record<string, unknown> {
  try {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
  } catch {
    return {};
  }
}

type Payment = { id: string; time: string; status: string; gross: number; fee: number; net: number; currency: string; payer_email?: string; subscription_id: string };

async function paypalPayments(env: NonNullable<ReturnType<typeof paypalEnvFromDeno>>, token: string, id: string, since: Date): Promise<Payment[]> {
  const start = since.toISOString();
  const end = new Date(Date.now() + 60_000).toISOString();
  const r = await paypalApi(env, token, 'GET', `/v1/billing/subscriptions/${id}/transactions?start_time=${start}&end_time=${end}`);
  if (r.status !== 200 || !r.data) return [];
  return ((r.data as { transactions?: any[] }).transactions ?? []).map((t) => ({
    id: String(t.id ?? ''),
    time: String(t.time ?? ''),
    status: String(t.status ?? ''),
    gross: Number(t.amount_with_breakdown?.gross_amount?.value ?? 0),
    fee: Number(t.amount_with_breakdown?.fee_amount?.value ?? 0),
    net: Number(t.amount_with_breakdown?.net_amount?.value ?? 0),
    currency: String(t.amount_with_breakdown?.gross_amount?.currency_code ?? 'USD'),
    payer_email: t.payer_email ? String(t.payer_email) : undefined,
    subscription_id: id,
  }));
}

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = origins().includes(origin);
  const cors: Record<string, string> = {
    'Access-Control-Allow-Origin': allowed ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });

  if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (origin && !allowed) return json({ error: 'origin_not_allowed' }, 403);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!jwt) return json({ error: 'unauthorized' }, 401);
  const { data: auth } = await admin.auth.getUser(jwt);
  const user = auth?.user;
  if (!user) return json({ error: 'unauthorized' }, 401);

  const { data: role } = await admin.from('admin_users').select('role').eq('user_id', user.id).maybeSingle();
  if (!role) {
    await admin.from('audit_logs').insert({ actor_id: user.id, action: 'admin.denied', meta: { reason: 'not_admin' } });
    return json({ error: 'forbidden' }, 403);
  }
  const mfaRequired = (Deno.env.get('ADMIN_REQUIRE_MFA') ?? 'true') !== 'false';
  if (mfaRequired && claims(jwt).aal !== 'aal2') return json({ error: 'mfa_required' }, 403);

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from('audit_logs').select('id', { count: 'exact', head: true }).eq('actor_id', user.id).gte('created_at', since);
  if ((count ?? 0) >= PER_MINUTE) return json({ error: 'rate_limited' }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  const action = String(body.action ?? '');
  const log = (meta: Record<string, unknown> = {}, target?: string) =>
    admin.from('audit_logs').insert({ actor_id: user.id, action: `admin.${action}`.slice(0, 60), target_id: target ?? null, meta });

  const env = paypalEnvFromDeno((k) => Deno.env.get(k));
  const paypal = async () => (env ? { env, token: await accessToken(env) } : null);

  try {
    if (action === 'me') {
      await log();
      return json({ id: user.id, email: user.email, role: role.role, mfa: claims(jwt).aal === 'aal2' });
    }

    if (action === 'overview') {
      const { data: stats, error } = await admin.rpc('admin_stats');
      if (error) throw error;
      // Pagamentos reais dos últimos 30 dias, lidos no PayPal.
      let payments: Payment[] | null = null;
      try {
        const pp = await paypal();
        if (pp) {
          const { data: subs } = await admin
            .from('subscriptions')
            .select('original_transaction_id')
            .eq('store', 'paypal')
            .gt('updated_at', new Date(Date.now() - 400 * 864e5).toISOString())
            .order('updated_at', { ascending: false })
            .limit(150);
          const ids = (subs ?? []).map((s) => s.original_transaction_id).filter((id): id is string => !!id && SUB_ID_RE.test(id));
          const since30 = new Date(Date.now() - 30 * 864e5);
          payments = (await inBatches(ids, 10, (id) => paypalPayments(pp.env, pp.token, id, since30).catch(() => [] as Payment[]))).flat();
          payments.sort((a, b) => b.time.localeCompare(a.time));
        }
      } catch {
        payments = null;
      }
      const done = (payments ?? []).filter((p) => p.status === 'COMPLETED');
      await log();
      return json({
        stats,
        paypal: payments
          ? {
              revenue_30d: +done.reduce((s, p) => s + p.gross, 0).toFixed(2),
              fees_30d: +done.reduce((s, p) => s + p.fee, 0).toFixed(2),
              net_30d: +done.reduce((s, p) => s + p.net, 0).toFixed(2),
              payments_30d: done.length,
              recent: payments.slice(0, 50),
            }
          : null,
      });
    }

    if (action === 'subscriptions') {
      const status = String(body.status ?? '');
      if (!STATUSES.includes(status)) return json({ error: 'invalid_status' }, 400);
      const search = String(body.search ?? '').slice(0, 100).replace(/[%_\\]/g, '');
      const page = Math.max(0, Math.min(1000, Number(body.page ?? 0) | 0));
      const { data, error } = await admin.rpc('admin_subscriptions', {
        p_search: search || null,
        p_status: status || null,
        p_limit: 50,
        p_offset: page * 50,
      });
      if (error) throw error;
      await log({ search: search || undefined, status: status || undefined, page });
      return json(data);
    }

    if (action === 'subscription') {
      const id = String(body.id ?? '');
      if (!UUID.test(id)) return json({ error: 'invalid_id' }, 400);
      const { data, error } = await admin.rpc('admin_subscription', { p_id: id });
      if (error) throw error;
      if (!data) return json({ error: 'not_found' }, 404);
      const sub = (data as { subscription: { store: string; original_transaction_id: string; created_at: string } }).subscription;
      let live: Record<string, unknown> | null = null;
      let payments: Payment[] = [];
      if (sub.store === 'paypal' && SUB_ID_RE.test(sub.original_transaction_id ?? '')) {
        try {
          const pp = await paypal();
          if (pp) {
            const s = await getSubscription(pp.env, pp.token, sub.original_transaction_id);
            if (!s) live = { error: 'not_found' };
            if (s) {
              live = {
                status: s.status,
                plan_id: s.plan_id,
                start_time: s.start_time,
                next_billing_time: s.billing_info?.next_billing_time ?? null,
                last_payment: s.billing_info?.last_payment ?? null,
                failed_payments_count: s.billing_info?.failed_payments_count ?? 0,
                payer_email: s.subscriber?.email_address ?? null,
                payer_name: [s.subscriber?.name?.given_name, s.subscriber?.name?.surname].filter(Boolean).join(' ') || null,
                payer_id: s.subscriber?.payer_id ?? null,
              };
            }
            const from = new Date(Math.min(Date.parse(sub.created_at), Date.now() - 864e5) - 864e5);
            payments = await paypalPayments(pp.env, pp.token, sub.original_transaction_id, from);
            payments.sort((a, b) => b.time.localeCompare(a.time));
          }
        } catch (e) {
          live = { error: /paypal_get_4\d\d/.test(String((e as Error)?.message)) ? 'not_found' : 'paypal_unavailable' };
        }
      }
      await log({}, id);
      return json({ ...(data as object), paypal: live, payments });
    }

    if (action === 'events') {
      const { data, error } = await admin.rpc('admin_events', { p_limit: 200 });
      if (error) throw error;
      await log();
      return json({ rows: data });
    }

    if (action === 'audit') {
      const { data, error } = await admin.rpc('admin_audit', { p_limit: 200 });
      if (error) throw error;
      await log();
      return json({ rows: data });
    }

    if (action === 'resync') {
      if (role.role !== 'owner') return json({ error: 'forbidden' }, 403);
      const id = String(body.id ?? '');
      if (!UUID.test(id)) return json({ error: 'invalid_id' }, 400);
      const { data: row } = await admin.from('subscriptions').select('user_id, store, original_transaction_id').eq('id', id).maybeSingle();
      if (!row || row.store !== 'paypal') return json({ error: 'not_found' }, 404);
      const pp = await paypal();
      if (!pp) return json({ error: 'not_configured' }, 503);
      const s = await getSubscription(pp.env, pp.token, row.original_transaction_id);
      if (!s) return json({ error: 'not_found_on_paypal' }, 404);
      const plan = planById(s.plan_id);
      const d = decide(s, row.user_id);
      let result: unknown = d.kind === 'none' ? d.reason : 'unknown_plan';
      if (plan && d.kind !== 'none') {
        const { data: applied, error } = await admin.rpc('paypal_apply', {
          p_user: row.user_id,
          p_subscription: s.id,
          p_product: plan.productId,
          p_status: d.status,
          p_period_end: d.kind === 'grant' ? d.periodEnd : null,
          p_payer: s.subscriber?.payer_id ?? null,
          p_trial: d.kind === 'grant' && d.trial,
          p_event_id: `admin:${s.id}:${s.status}:${s.billing_info?.last_payment?.time ?? s.start_time ?? ''}`,
          p_payload: { status: s.status, plan_id: s.plan_id, reason: d.reason, by: user.id },
        });
        if (error) throw error;
        result = applied;
      }
      await log({ result }, id);
      return json({ result });
    }

    if (action === 'users') {
      const filter = String(body.filter ?? '');
      if (!['', 'paying', 'free', 'banned', 'admins'].includes(filter)) return json({ error: 'invalid_filter' }, 400);
      const search = String(body.search ?? '').slice(0, 100).replace(/[%_\\]/g, '');
      const page = Math.max(0, Math.min(1000, Number(body.page ?? 0) | 0));
      const { data, error } = await admin.rpc('admin_list_users', {
        p_search: search || null,
        p_filter: filter || null,
        p_limit: 50,
        p_offset: page * 50,
      });
      if (error) throw error;
      await log({ search: search || undefined, filter: filter || undefined, page });
      return json(data);
    }

    // Bloquear, desbloquear e apagar contas: só 'owner', nunca a si próprio nem a outro admin,
    // e (bloquear/apagar) só com o email da conta escrito de novo como confirmação.
    if (action === 'user_block' || action === 'user_unblock' || action === 'user_delete') {
      if (role.role !== 'owner') return json({ error: 'forbidden' }, 403);
      const id = String(body.id ?? '');
      if (!UUID.test(id)) return json({ error: 'invalid_id' }, 400);
      if (id === user.id) return json({ error: 'cannot_target_self' }, 400);
      const { data: target } = await admin.auth.admin.getUserById(id);
      if (!target?.user) return json({ error: 'not_found' }, 404);
      const { data: isAdmin } = await admin.from('admin_users').select('user_id').eq('user_id', id).maybeSingle();
      if (isAdmin) return json({ error: 'cannot_target_admin' }, 400);
      const email = (target.user.email ?? '').toLowerCase();
      if (action !== 'user_unblock' && String(body.confirm ?? '').trim().toLowerCase() !== email) {
        return json({ error: 'confirmation_mismatch' }, 400);
      }

      if (action === 'user_block' || action === 'user_unblock') {
        const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: action === 'user_block' ? '876000h' : 'none' });
        if (error) throw error;
        await log({ email }, id);
        return json({ ok: true });
      }

      // Apagar: primeiro cancelar no PayPal as assinaturas que ainda cobram, para ninguém
      // continuar a pagar por uma conta que já não existe.
      const { data: subs } = await admin.from('subscriptions').select('original_transaction_id').eq('user_id', id).eq('store', 'paypal');
      const { data: pending } = await admin.from('paypal_checkouts').select('subscription_id').eq('user_id', id);
      const ids = [...new Set([...(subs ?? []).map((s) => s.original_transaction_id), ...(pending ?? []).map((p) => p.subscription_id)])]
        .filter((x): x is string => !!x && SUB_ID_RE.test(x));
      const cancelled: string[] = [];
      if (ids.length) {
        const pp = await paypal();
        if (!pp) return json({ error: 'not_configured' }, 503);
        for (const sid of ids) {
          const s = await getSubscription(pp.env, pp.token, sid).catch(() => undefined);
          if (s === undefined) return json({ error: 'paypal_unavailable', subscription: sid }, 502);
          if (!s || !['ACTIVE', 'SUSPENDED', 'APPROVED'].includes(s.status)) continue;
          const r = await paypalApi(pp.env, pp.token, 'POST', `/v1/billing/subscriptions/${sid}/cancel`, { reason: 'Conta offly eliminada' });
          if (r.status !== 204 && r.status !== 422) return json({ error: 'paypal_cancel_failed', subscription: sid }, 502);
          cancelled.push(sid);
        }
      }
      await log({ email, cancelled }, id);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) throw error;
      return json({ ok: true, cancelled });
    }

    return json({ error: 'invalid_action' }, 400);
  } catch (e) {
    console.error('admin', e);
    return json({ error: 'internal' }, 500);
  }
});
