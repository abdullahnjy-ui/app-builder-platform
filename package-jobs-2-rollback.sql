drop function if exists public.package_job_finish(uuid, text, text, text);
drop function if exists public.package_job_html(uuid);
drop function if exists public.package_job_get(uuid);
drop function if exists public.package_job_create(uuid, text);
notify pgrst, 'reload schema';
