drop function if exists public.build_job_stage(uuid, text);
alter table public.build_jobs drop column if exists stage;
notify pgrst, 'reload schema';
