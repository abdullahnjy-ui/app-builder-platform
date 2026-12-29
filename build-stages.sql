alter table public.build_jobs add column if not exists stage text;
create or replace function public.build_job_stage(p_job uuid, p_stage text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_stage not in ('generate', 'test', 'repair', 'retest') then return false; end if;
  update public.build_jobs set stage = p_stage, updated_at = now() where id = p_job and status = 'running';
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.build_job_stage(uuid, text) from public, anon, authenticated;
grant execute on function public.build_job_stage(uuid, text) to service_role;
notify pgrst, 'reload schema';
