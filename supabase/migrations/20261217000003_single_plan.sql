-- Plano único: offly, $6.99 por mês, com tudo (Pro + assistente IA + família).
-- Os produtos antigos continuam mapeados para não estragar histórico.
create or replace function public.product_entitlements(p_product text) returns text[]
language sql immutable as $$
  select case
    when p_product = 'offly_monthly' then array['pro', 'pro_ai', 'family']
    when p_product in ('offly_pro_monthly', 'offly_pro_yearly', 'offly_pro_lifetime') then array['pro']
    when p_product in ('offly_pro_ai_monthly', 'offly_pro_ai_yearly') then array['pro', 'pro_ai']
    when p_product = 'offly_family_yearly' then array['pro', 'family']
    else array[]::text[]
  end
$$;

-- Receita mensal recorrente com o preço do plano único.
create or replace function public.admin_stats()
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with prices(product_id, monthly) as (
    values ('offly_monthly', 6.99::numeric), ('offly_pro_monthly', 3.99), ('offly_pro_yearly', 24.99 / 12),
           ('offly_pro_ai_monthly', 6.99), ('offly_pro_ai_yearly', 44.99 / 12),
           ('offly_family_yearly', 49.99 / 12)
  ),
  subs as (
    select s.*, (s.status in ('active', 'canceled') and s.current_period_end > now()) as has_access,
           exists (select 1 from paypal_trials t where t.subscription_id = s.original_transaction_id)
             and s.created_at > now() - interval '8 days' as in_trial
    from subscriptions s
  ),
  days as (select generate_series(current_date - 29, current_date, interval '1 day')::date d)
  select jsonb_build_object(
    'generated_at', now(),
    'users_total', (select count(*) from auth.users),
    'users_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'subs_with_access', (select count(*) from subs where has_access),
    'subs_paying', (select count(*) from subs where has_access and not in_trial),
    'subs_trial', (select count(*) from subs where has_access and in_trial),
    'subs_renewing', (select count(*) from subs where has_access and status = 'active'),
    'subs_canceled', (select count(*) from subs where status = 'canceled'),
    'subs_expired', (select count(*) from subs where status = 'expired'),
    'subs_refunded', (select count(*) from subs where status = 'refunded'),
    'mrr', (select coalesce(round(sum(p.monthly), 2), 0) from subs s join prices p using (product_id)
            where s.has_access and s.status = 'active' and not s.in_trial),
    'by_product', (select coalesce(jsonb_object_agg(product_id, n), '{}'::jsonb)
                   from (select product_id, count(*) n from subs where has_access group by product_id) x),
    'series', (select jsonb_agg(jsonb_build_object(
                 'day', d,
                 'signups', (select count(*) from auth.users u where u.created_at::date = d),
                 'subs', (select count(*) from subscriptions s where s.created_at::date = d)) order by d)
               from days),
    'checkouts_30d', (select count(*) from paypal_checkouts where created_at > now() - interval '30 days')
  );
$$;

revoke execute on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.admin_stats() to service_role;
