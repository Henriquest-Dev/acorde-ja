-- Painel de administrador. Só a Edge Function `admin` (service_role) chama estas
-- funções, depois de confirmar que quem pede está em admin_users e entrou com 2FA.

-- Números da visão geral, numa só ida à base de dados.
create or replace function public.admin_stats()
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with prices(product_id, monthly) as (
    values ('offly_pro_monthly', 3.99::numeric), ('offly_pro_yearly', 24.99 / 12),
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

-- Lista de assinaturas com o email da conta, com pesquisa, filtro e páginas.
create or replace function public.admin_subscriptions(p_search text default null, p_status text default null,
                                                      p_limit int default 50, p_offset int default 0)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with base as (
    select s.id, s.user_id, s.store, s.product_id, s.original_transaction_id as external_id, s.status,
           s.auto_renew, s.current_period_end, s.created_at, s.updated_at,
           u.email, u.created_at as user_created_at, u.last_sign_in_at, p.display_name, p.country,
           (s.status in ('active', 'canceled') and s.current_period_end > now()) as has_access,
           (exists (select 1 from paypal_trials t where t.subscription_id = s.original_transaction_id)
             and s.created_at > now() - interval '8 days') as in_trial
    from subscriptions s
    join auth.users u on u.id = s.user_id
    left join profiles p on p.id = s.user_id
    where (p_search is null or p_search = ''
           or u.email ilike '%' || p_search || '%'
           or coalesce(p.display_name, '') ilike '%' || p_search || '%'
           or s.original_transaction_id ilike '%' || p_search || '%')
      and (p_status is null or p_status = '' or s.status = p_status
           or (p_status = 'access' and s.status in ('active', 'canceled') and s.current_period_end > now()))
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'rows', coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at desc)
                      from (select * from base order by created_at desc
                            limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) b), '[]'::jsonb)
  );
$$;

-- Uma assinatura, com os eventos de pagamento recebidos e os pedidos de checkout.
create or replace function public.admin_subscription(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  select jsonb_build_object(
    'subscription', to_jsonb(s) || jsonb_build_object('email', u.email, 'display_name', p.display_name,
                                                      'country', p.country, 'user_created_at', u.created_at,
                                                      'last_sign_in_at', u.last_sign_in_at),
    'entitlements', coalesce((select jsonb_agg(to_jsonb(e)) from entitlements e where e.user_id = s.user_id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(b) order by b.received_at desc)
                        from (select id, provider, type, payload, received_at from billing_events
                              where user_id = s.user_id order by received_at desc limit 50) b), '[]'::jsonb),
    'checkouts', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at desc)
                           from paypal_checkouts c where c.user_id = s.user_id), '[]'::jsonb)
  )
  from subscriptions s
  join auth.users u on u.id = s.user_id
  left join profiles p on p.id = s.user_id
  where s.id = p_id;
$$;

-- Últimos avisos de pagamento (webhook e confirmações do app), com o email.
create or replace function public.admin_events(p_limit int default 100)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.received_at desc), '[]'::jsonb)
  from (select b.id, b.provider, b.type, b.payload, b.received_at, u.email
        from billing_events b left join auth.users u on u.id = b.user_id
        order by b.received_at desc limit least(greatest(p_limit, 1), 500)) x;
$$;

-- Registo de acessos ao painel.
create or replace function public.admin_audit(p_limit int default 100)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  from (select a.id, a.action, a.target_table, a.target_id, a.meta, a.created_at, u.email
        from audit_logs a left join auth.users u on u.id = a.actor_id
        where a.action like 'admin.%'
        order by a.created_at desc limit least(greatest(p_limit, 1), 500)) x;
$$;

-- Dar ou tirar acesso ao painel (só pelo SQL Editor do Supabase).
create or replace function public.admin_grant(p_email text, p_role text default 'owner')
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then return 'conta não encontrada: crie primeiro a conta no offly com este email'; end if;
  insert into admin_users (user_id, role) values (v_id, p_role)
  on conflict (user_id) do update set role = excluded.role;
  insert into audit_logs (actor_id, action, target_table, target_id, meta)
  values (null, 'admin.grant', 'admin_users', v_id::text, jsonb_build_object('role', p_role));
  return 'ok: ' || p_email || ' é ' || p_role;
end $$;

create or replace function public.admin_revoke(p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  delete from admin_users where user_id = v_id;
  insert into audit_logs (actor_id, action, target_table, target_id) values (null, 'admin.revoke', 'admin_users', v_id::text);
  return 'ok';
end $$;

do $$
declare f text;
begin
  foreach f in array array['admin_stats()', 'admin_subscriptions(text, text, int, int)', 'admin_subscription(uuid)',
                           'admin_events(int)', 'admin_audit(int)', 'admin_grant(text, text)', 'admin_revoke(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

grant execute on function public.admin_stats() to service_role;
grant execute on function public.admin_subscriptions(text, text, int, int) to service_role;
grant execute on function public.admin_subscription(uuid) to service_role;
grant execute on function public.admin_events(int) to service_role;
grant execute on function public.admin_audit(int) to service_role;
grant select on public.admin_users to service_role;
grant select, insert on public.audit_logs to service_role;
create index if not exists audit_logs_actor_created on public.audit_logs (actor_id, created_at desc);
