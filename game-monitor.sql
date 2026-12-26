-- 5د: تقرير استهلاك للمدير + أرشفة المشاريع القديمة. شغّله مرة واحدة في Supabase SQL Editor.
-- يعتمد على: game-projects.sql وgame-publish.sql وgame-alerts.sql وgame-ai.sql وgame-assets.sql (شُغّلت سابقاً).
-- إضافي وآمن: عمود جديد ودالتان، ولا يغيّر شيئاً قائماً. للتراجع: game-monitor-rollback.sql

alter table public.game_projects add column if not exists archived_at timestamptz;

-- أرشفة/إلغاء أرشفة مشروع (صاحبه فقط). لا تُؤرشف لعبة منشورة.
create or replace function public.game_archive(p_project uuid, p_archived boolean) returns json
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'active') then raise exception 'الحساب غير نشط'; end if;
  select * into p from public.game_projects where id = p_project and user_id = auth.uid() for update;
  if p.id is null then raise exception 'المشروع غير موجود'; end if;
  if p_archived and p.visibility <> 'private' then raise exception 'أوقف نشر اللعبة أولاً ثم أرشفها.'; end if;
  update public.game_projects set archived_at = case when p_archived then now() else null end where id = p.id;
  return json_build_object('archived', p_archived);
end $$;

-- تقرير المدير: أرقام مجمّعة فقط (ولا محتوى ألعاب). للمدير فقط.
create or replace function public.game_admin_report() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_game_admin() then raise exception 'غير مصرّح'; end if;
  return json_build_object(
    'ai', json_build_object(
      'calls_24h', (select count(*) from public.game_ai_log where created_at > now() - interval '24 hours'),
      'users_24h', (select count(distinct user_id) from public.game_ai_log where created_at > now() - interval '24 hours'),
      'calls_7d', (select count(*) from public.game_ai_log where created_at > now() - interval '7 days'),
      'cost_7d', (select coalesce(sum(cost_usd), 0) from public.game_ai_log where created_at > now() - interval '7 days'),
      'cost_total', (select coalesce(sum(cost_usd), 0) from public.game_ai_log),
      'by_day', coalesce((select json_agg(t order by t.day) from (
        select (created_at at time zone 'UTC')::date as day, count(*) as calls, coalesce(sum(cost_usd), 0) as cost
        from public.game_ai_log where created_at > now() - interval '7 days' group by 1) t), '[]'::json),
      'top_users', coalesce((select json_agg(t) from (
        select coalesce(pr.email, 'مستخدم') as email, count(*) as calls
        from public.game_ai_log l left join public.profiles pr on pr.id = l.user_id
        where l.created_at > now() - interval '7 days' group by 1 order by 2 desc limit 5) t), '[]'::json)),
    'games', json_build_object(
      'projects', (select count(*) from public.game_projects),
      'published', (select count(*) from public.game_projects where visibility <> 'private'),
      'archived', (select count(*) from public.game_projects where archived_at is not null),
      'versions', (select count(*) from public.game_versions),
      'assets_bytes', (select coalesce(sum(size), 0) from public.game_assets)),
    'events_7d', json_build_object(
      'starts', (select count(*) from public.game_events where event = 'start' and created_at > now() - interval '7 days'),
      'completes', (select count(*) from public.game_events where event = 'complete' and created_at > now() - interval '7 days'),
      'errors', (select count(*) from public.game_events where event = 'error' and created_at > now() - interval '7 days')));
end $$;

-- أي نشر (بأي طريقة) يُلغي الأرشفة تلقائياً حتى لا تبقى لعبة عامة مخفية من قائمة صاحبها
create or replace function public.game_projects_archive_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.visibility <> 'private' and new.archived_at is not null then new.archived_at := null; end if;
  return new;
end $$;
drop trigger if exists game_projects_archive_guard_trg on public.game_projects;
create trigger game_projects_archive_guard_trg before update on public.game_projects
  for each row execute function public.game_projects_archive_guard();

revoke all on function public.game_archive(uuid, boolean) from public, anon;
revoke all on function public.game_admin_report() from public, anon;
grant execute on function public.game_archive(uuid, boolean) to authenticated;
grant execute on function public.game_admin_report() to authenticated;

select 'game_monitor جاهز' as النتيجة;
