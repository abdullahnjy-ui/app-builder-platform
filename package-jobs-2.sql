drop function if exists public.package_job_create(uuid, text);
create or replace function public.package_job_create(p_user uuid, p_app text) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_name text; v_len int;
begin
  select a.name, length(a.html) into v_name, v_len from public.apps a where a.id::text = p_app and a.user_id = p_user;
  if not found then raise exception 'NOAPP'; end if;
  if v_len is null or v_len < 50 or v_len > 200000 then raise exception 'BADSIZE'; end if;
  perform pg_advisory_xact_lock(hashtext('pkg:' || p_user::text));
  if exists (select 1 from public.package_jobs where user_id = p_user and status in ('queued', 'building') and created_at > now() - interval '45 minutes') then
    raise exception 'ACTIVE';
  end if;
  if (select count(*) from public.package_jobs where user_id = p_user and status <> 'failed' and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'LIMIT';
  end if;
  insert into public.package_jobs (id, user_id, app_id, platform, status)
    select gen_random_uuid(), p_user, a.id::text, 'android', 'building' from public.apps a where a.id::text = p_app and a.user_id = p_user
    returning id into v_id;
  return json_build_object('id', v_id, 'name', v_name);
end $$;

create or replace function public.package_job_get(p_job uuid) returns json
language sql stable security definer set search_path = public, pg_temp as $$
  select json_build_object('id', j.id, 'user_id', j.user_id, 'status', j.status, 'created_at', j.created_at, 'file_path', j.file_path)
  from public.package_jobs j where j.id = p_job
$$;

create or replace function public.package_job_html(p_job uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select a.html from public.package_jobs j join public.apps a on a.id::text = j.app_id::text where j.id = p_job and j.status = 'building'
$$;

create or replace function public.package_job_finish(p_job uuid, p_status text, p_file text, p_error text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_status not in ('ready', 'failed') then raise exception 'BADSTATUS'; end if;
  if p_status = 'ready' and coalesce(p_file, '') = '' then raise exception 'NOFILE'; end if;
  update public.package_jobs set status = p_status, file_path = p_file, error = p_error, updated_at = now()
    where id = p_job and status = 'building';
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke all on function public.package_job_create(uuid, text) from public, anon, authenticated;
revoke all on function public.package_job_get(uuid) from public, anon, authenticated;
revoke all on function public.package_job_html(uuid) from public, anon, authenticated;
revoke all on function public.package_job_finish(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.package_job_create(uuid, text) to service_role;
grant execute on function public.package_job_get(uuid) to service_role;
grant execute on function public.package_job_html(uuid) to service_role;
grant execute on function public.package_job_finish(uuid, text, text, text) to service_role;
notify pgrst, 'reload schema';
