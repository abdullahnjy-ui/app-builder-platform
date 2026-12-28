drop policy if exists package_jobs_select_own on public.package_jobs;
drop function if exists public.package_job_create(uuid, text);
drop index if exists public.package_jobs_user_time;
notify pgrst, 'reload schema';
