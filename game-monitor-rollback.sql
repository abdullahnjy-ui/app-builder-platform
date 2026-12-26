drop trigger if exists game_projects_archive_guard_trg on public.game_projects;
drop function if exists public.game_projects_archive_guard();
-- تراجع 5د: يزيل الدالتين والعمود (تُفقد علامات الأرشفة فقط؛ المشاريع نفسها لا تُمسّ).
drop function if exists public.game_archive(uuid, boolean);
drop function if exists public.game_admin_report();
alter table public.game_projects drop column if exists archived_at;
