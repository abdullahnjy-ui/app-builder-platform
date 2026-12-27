create or replace function public.game_ai_is_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = p_user and status = 'active' and role in ('admin', 'super_admin'))
$$;

revoke all on function public.game_ai_is_admin(uuid) from public, anon, authenticated;
grant execute on function public.game_ai_is_admin(uuid) to service_role;

notify pgrst, 'reload schema';
