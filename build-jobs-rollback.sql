drop function if exists public.build_job_reap(uuid);
drop function if exists public.build_job_create(uuid, text, jsonb);
drop function if exists public.build_job_get(uuid);
drop function if exists public.build_job_claim(uuid);
drop function if exists public.build_job_finish(uuid, text, jsonb, text);
drop table if exists public.build_jobs;
notify pgrst, 'reload schema';
