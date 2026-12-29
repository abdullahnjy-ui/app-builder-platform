create or replace function public.my_build_jobs() returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb)
  from (
    select j.id, j.status, j.stage, j.created_at, j.updated_at,
           j.raw->>'used' as model,
           case when j.status = 'done' and (j.raw->>'tin') ~ '^[0-9]+$' then (j.raw->>'tin')::bigint else null end as tin,
           case when j.status = 'done' and (j.raw->>'tout') ~ '^[0-9]+$' then (j.raw->>'tout')::bigint else null end as tout,
           case when j.status = 'failed' then left(coalesce(j.error, ''), 120) else null end as error
    from public.build_jobs j
    where j.user_id = auth.uid()
    order by j.created_at desc
    limit 15
  ) x;
$$;
revoke all on function public.my_build_jobs() from public, anon;
grant execute on function public.my_build_jobs() to authenticated;
notify pgrst, 'reload schema';
