alter table public.package_jobs enable row level security;
revoke all on public.package_jobs from public, anon;
revoke insert, update, delete on public.package_jobs from authenticated;
grant select on public.package_jobs to authenticated;
drop policy if exists package_jobs_select_own on public.package_jobs;
create policy package_jobs_select_own on public.package_jobs for select to authenticated using (user_id = auth.uid());
create index if not exists package_jobs_user_time on public.package_jobs (user_id, created_at);
update storage.buckets set public = false, file_size_limit = 31457280 where id = 'packages';
create or replace function public.package_job_create(p_user uuid, p_app text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('pkg:' || p_user::text));
  if exists (select 1 from public.package_jobs where user_id = p_user and status in ('queued', 'building') and created_at > now() - interval '45 minutes') then
    raise exception 'ACTIVE';
  end if;
  if (select count(*) from public.package_jobs where user_id = p_user and status <> 'failed' and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'LIMIT';
  end if;
  insert into public.package_jobs (id, user_id, app_id, platform, status)
    select gen_random_uuid(), p_user, a.id, 'android', 'building' from public.apps a where a.id::text = p_app and a.user_id = p_user
    returning id into v_id;
  if v_id is null then raise exception 'NOAPP'; end if;
  return v_id;
end $$;
revoke all on function public.package_job_create(uuid, text) from public, anon, authenticated;
grant execute on function public.package_job_create(uuid, text) to service_role;
notify pgrst, 'reload schema';
