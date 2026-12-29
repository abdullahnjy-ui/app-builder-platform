create or replace function public.build_job_stage(p_job uuid, p_stage text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if p_stage not in ('plan', 'design', 'generate', 'test', 'repair', 'retest', 'review') then return false; end if;
  update public.build_jobs set stage = p_stage, updated_at = now() where id = p_job and status = 'running';
  get diagnostics n = row_count;
  return n = 1;
end $$;
notify pgrst, 'reload schema';
