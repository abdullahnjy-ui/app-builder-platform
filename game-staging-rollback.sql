drop trigger if exists game_projects_release_guard_trg on public.game_projects;
drop trigger if exists game_versions_release_guard_trg on public.game_versions;
drop function if exists public.game_projects_release_guard();
drop function if exists public.game_versions_release_guard();
-- تراجع 5ج: يزيل الدوال والسجل والمؤشرين الجديدين. النسخ المنشورة الحالية لا تتأثر (published_version يبقى).
drop function if exists public.game_stage(uuid);
drop function if exists public.game_promote(uuid, text);
drop function if exists public.game_rollback(uuid);
drop function if exists public.game_release_state(uuid);
drop function if exists public.get_staging_game(text);
drop function if exists public.get_staging_game_assets(text);
drop function if exists public.game_acct_active();
drop table if exists public.game_releases;
alter table public.game_projects drop column if exists staging_version;
alter table public.game_projects drop column if exists previous_version;
-- ملاحظة: تبقى لقطات «تجريبي» القديمة في game_versions وتُحسب ضمن سقف 30؛ احذفها يدوياً إن أردت.
