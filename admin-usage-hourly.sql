-- تقرير الاستهلاك بالساعة للمدير: عدد العمليات والرموز والتكلفة لكل ساعة (بناء التطبيقات من usage_log، واقتراحات الألعاب من game_ai_log).
-- شغّله مرة واحدة في Supabase SQL Editor بعد game-alerts.sql (يستعمل is_game_admin). للتراجع: admin-usage-hourly-rollback.sql
-- لا يغيّر أي جدول ولا يكتب شيئاً. للقراءة فقط.

create or replace function public.admin_usage_hourly(p_hours int default 48) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare h int := least(greatest(coalesce(p_hours, 48), 1), 720);
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  return coalesce((select json_agg(t order by t.hour desc, t.kind) from (
    select date_trunc('hour', created_at) as hour, kind::text as kind, count(*)::int as n,
           coalesce(sum(tokens_in), 0)::bigint as tokens_in, coalesce(sum(tokens_out), 0)::bigint as tokens_out,
           coalesce(sum(cost_usd), 0)::numeric(12, 4) as cost
    from public.usage_log where created_at > now() - make_interval(hours => h) group by 1, 2
    union all
    select date_trunc('hour', created_at), 'game_ai', count(*)::int, 0::bigint, 0::bigint,
           coalesce(sum(cost_usd), 0)::numeric(12, 4)
    from public.game_ai_log where created_at > now() - make_interval(hours => h) group by 1
  ) t), '[]'::json);
end $$;

revoke all on function public.admin_usage_hourly(int) from public, anon;
grant execute on function public.admin_usage_hourly(int) to authenticated;

notify pgrst, 'reload schema';
