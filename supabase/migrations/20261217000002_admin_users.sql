-- Painel: lista de todas as contas, com nome, plano, bloqueio e papel de admin.
-- Só service_role (Edge Function `admin`). Bloquear e apagar são feitos pela API de Auth.
create or replace function public.admin_list_users(p_search text default null, p_filter text default null,
                                                   p_limit int default 50, p_offset int default 0)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with base as (
    select u.id, u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at, u.banned_until,
           (u.banned_until is not null and u.banned_until > now()) as banned,
           p.display_name, p.country, p.locale,
           a.role as admin_role,
           (select s.product_id from subscriptions s
             where s.user_id = u.id and s.status in ('active', 'canceled') and s.current_period_end > now()
             order by s.current_period_end desc limit 1) as plan,
           (select count(*) from subscriptions s where s.user_id = u.id) as subscriptions,
           exists (select 1 from family_members m where m.user_id = u.id and m.status = 'active') as in_family
    from auth.users u
    left join profiles p on p.id = u.id
    left join admin_users a on a.user_id = u.id
  )
  , filtered as (
    select * from base
    where (p_search is null or p_search = ''
           or email ilike '%' || p_search || '%'
           or coalesce(display_name, '') ilike '%' || p_search || '%')
      and (p_filter is null or p_filter = ''
           or (p_filter = 'paying' and plan is not null)
           or (p_filter = 'free' and plan is null)
           or (p_filter = 'banned' and banned)
           or (p_filter = 'admins' and admin_role is not null))
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'rows', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc)
                      from (select * from filtered order by created_at desc
                            limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) f), '[]'::jsonb)
  );
$$;

revoke execute on function public.admin_list_users(text, text, int, int) from public, anon, authenticated;
grant execute on function public.admin_list_users(text, text, int, int) to service_role;
