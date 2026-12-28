create table if not exists public.build_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rid text,
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  payload jsonb,
  raw jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.build_jobs enable row level security;
revoke all on public.build_jobs from public, anon, authenticated;
create index if not exists build_jobs_user_time on public.build_jobs (user_id, created_at);
create or replace function public.build_job_create(p_user uuid, p_rid text, p_payload jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('bld:' || p_user::text));
  delete from public.build_jobs where created_at < now() - interval '1 day' and status in ('done', 'failed');
  if exists (select 1 from public.build_jobs where user_id = p_user and status in ('queued', 'running') and created_at > now() - interval '30 minutes') then
    raise exception 'ACTIVE';
  end if;
  insert into public.build_jobs (user_id, rid, payload) values (p_user, p_rid, p_payload) returning id into v_id;
  return v_id;
end $$;
create or replace function public.build_job_reap(p_user uuid) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  with r as (update public.build_jobs set status = 'failed', error = 'stale', updated_at = now() where user_id = p_user and status in ('queued', 'running') and created_at <= now() - interval '30 minutes' returning rid)
  select coalesce(jsonb_agg(rid) filter (where rid is not null), '[]'::jsonb) from r;
$$;
create or replace function public.build_job_get(p_job uuid) returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  select (to_jsonb(j) - 'payload') || jsonb_build_object('descr', j.payload->>'desc') from public.build_jobs j where j.id = p_job;
$$;
create or replace function public.build_job_claim(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  update public.build_jobs set status = 'running', updated_at = now()
  where id = p_job and status = 'queued' and created_at > now() - interval '30 minutes'
  returning payload into v;
  return v;
end $$;
create or replace function public.build_job_finish(p_job uuid, p_status text, p_raw jsonb, p_error text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_status not in ('done', 'failed') then return false; end if;
  update public.build_jobs set status = p_status, raw = p_raw, error = p_error, updated_at = now()
  where id = p_job and status in ('queued', 'running') and (p_status = 'failed' or status = 'running');
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.build_job_create(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.build_job_get(uuid) from public, anon, authenticated;
revoke all on function public.build_job_claim(uuid) from public, anon, authenticated;
revoke all on function public.build_job_finish(uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.build_job_reap(uuid) from public, anon, authenticated;
grant execute on function public.build_job_create(uuid, text, jsonb) to service_role;
grant execute on function public.build_job_get(uuid) to service_role;
grant execute on function public.build_job_claim(uuid) to service_role;
grant execute on function public.build_job_finish(uuid, text, jsonb, text) to service_role;
grant execute on function public.build_job_reap(uuid) to service_role;
notify pgrst, 'reload schema';
