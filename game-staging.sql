-- 5ج: نسخة تجريبية (Staging) ونسخة منشورة (Production) مع ترقية وتراجع. شغّله مرة واحدة في Supabase SQL Editor.
-- يعتمد على: game-publish.sql وgame-assets.sql وgame-share.sql (شُغّلت سابقاً).
-- إضافي وآمن: يضيف عمودين وجدولاً ودوالاً جديدة ولا يغيّر النشر الحالي. للتراجع: game-staging-rollback.sql

-- 1) مؤشران جديدان على لقطات الإصدارات: التجريبية، والمنشورة السابقة (للتراجع)
alter table public.game_projects add column if not exists staging_version uuid references public.game_versions(id) on delete set null;
alter table public.game_projects add column if not exists previous_version uuid references public.game_versions(id) on delete set null;

-- 2) سجل العمليات (لا وصول مباشر للمتصفح)
create table if not exists public.game_releases (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.game_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('stage', 'promote', 'rollback')),
  version_id uuid,
  version_no int,
  created_at timestamptz not null default now()
);
create index if not exists game_releases_project_idx on public.game_releases (project_id, created_at desc);
alter table public.game_releases enable row level security;
revoke all on public.game_releases from public, anon, authenticated;

-- حساب نشط؟ (نفس شرط المشاركة)
create or replace function public.game_acct_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
$$;
revoke all on function public.game_acct_active() from public, anon;
grant execute on function public.game_acct_active() to authenticated;

-- 3) إنشاء نسخة تجريبية من المسودة الحالية (صاحب اللعبة فقط). تحلّ محل التجريبية السابقة.
create or replace function public.game_stage(p_project uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p record; vid uuid; vno int;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not public.game_acct_active() then raise exception 'الحساب غير نشط'; end if;
  select * into p from public.game_projects where id = p_project and user_id = auth.uid() for update;
  perform set_config('app.release_op', '1', true);
  if p.id is null then raise exception 'المشروع غير موجود'; end if;
  if p.staging_version is not null then
    delete from public.game_versions
      where id = p.staging_version and project_id = p.id and label = 'تجريبي'
        and id is distinct from p.published_version and id is distinct from p.previous_version;
  end if;
  insert into public.game_versions (project_id, user_id, label, template, name, config)
    values (p.id, auth.uid(), 'تجريبي', p.template, p.name, p.config) returning id, version into vid, vno;
  update public.game_projects set staging_version = vid where id = p.id;
  insert into public.game_releases (project_id, user_id, action, version_id, version_no) values (p.id, auth.uid(), 'stage', vid, vno);
  return json_build_object('slug', p.slug, 'version_id', vid, 'version', vno);
end $$;

-- 4) ترقية التجريبية إلى المنشورة. أول مرة (أو بعد إيقاف النشر) يلزم تحديد نوع النشر.
create or replace function public.game_promote(p_project uuid, p_visibility text default null) returns json
language plpgsql security definer set search_path = public as $$
declare p record; vis text; vno int;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not public.game_acct_active() then raise exception 'الحساب غير نشط'; end if;
  select * into p from public.game_projects where id = p_project and user_id = auth.uid() for update;
  perform set_config('app.release_op', '1', true);
  if p.id is null then raise exception 'المشروع غير موجود'; end if;
  if p.staging_version is null then raise exception 'لا توجد نسخة تجريبية. أنشئها أولاً.'; end if;
  if p_visibility is not null and p_visibility not in ('public', 'members') then raise exception 'نوع النشر غير صالح'; end if;
  vis := coalesce(p_visibility, p.visibility);
  if vis not in ('public', 'members') then raise exception 'اختر نوع النشر (عام أو لأعضاء المنصة).'; end if;
  select version into vno from public.game_versions where id = p.staging_version and project_id = p.id;
  if vno is null then raise exception 'لا توجد نسخة تجريبية. أنشئها أولاً.'; end if;
  update public.game_versions set label = 'منشور' where id = p.staging_version and project_id = p.id;
  update public.game_projects set previous_version = p.published_version, published_version = p.staging_version,
    staging_version = null, visibility = vis where id = p.id;
  insert into public.game_releases (project_id, user_id, action, version_id, version_no) values (p.id, auth.uid(), 'promote', p.staging_version, vno);
  return json_build_object('slug', p.slug, 'visibility', vis, 'version', vno);
end $$;

-- 5) تراجع فوري إلى النسخة المنشورة السابقة (والتراجع مرة ثانية يعيد الأحدث)
create or replace function public.game_rollback(p_project uuid) returns json
language plpgsql security definer set search_path = public as $$
declare p record; vno int;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not public.game_acct_active() then raise exception 'الحساب غير نشط'; end if;
  select * into p from public.game_projects where id = p_project and user_id = auth.uid() for update;
  perform set_config('app.release_op', '1', true);
  if p.id is null then raise exception 'المشروع غير موجود'; end if;
  if p.previous_version is null then raise exception 'لا توجد نسخة سابقة للتراجع إليها.'; end if;
  select version into vno from public.game_versions where id = p.previous_version and project_id = p.id;
  if vno is null then raise exception 'لا توجد نسخة سابقة للتراجع إليها.'; end if;
  update public.game_projects set published_version = p.previous_version, previous_version = p.published_version where id = p.id;
  insert into public.game_releases (project_id, user_id, action, version_id, version_no) values (p.id, auth.uid(), 'rollback', p.previous_version, vno);
  return json_build_object('slug', p.slug, 'version', vno);
end $$;

-- 6) حالة الإصدارات + آخر العمليات (لصاحب اللعبة فقط)
create or replace function public.game_release_state(p_project uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  select * into p from public.game_projects where id = p_project and user_id = auth.uid();
  if p.id is null then raise exception 'المشروع غير موجود'; end if;
  return json_build_object(
    'staging', (select json_build_object('id', v.id, 'version', v.version, 'created_at', v.created_at) from public.game_versions v where v.id = p.staging_version),
    'production', (select json_build_object('id', v.id, 'version', v.version) from public.game_versions v where v.id = p.published_version),
    'previous', (select json_build_object('id', v.id, 'version', v.version) from public.game_versions v where v.id = p.previous_version),
    'log', coalesce((select json_agg(t) from (
      select action, version_no, created_at from public.game_releases where project_id = p.id order by id desc limit 10) t), '[]'::json));
end $$;

-- 7) معاينة النسخة التجريبية: صاحب اللعبة وأعضاؤها المقبولون فقط (ليست عامة)
create or replace function public.get_staging_game(p_slug text) returns json
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select p.id as pid, p.user_id, v.name, v.template, v.config into r
    from public.game_projects p join public.game_versions v on v.id = p.staging_version and v.project_id = p.id where p.slug = p_slug;
  if not found then return null; end if;
  if auth.uid() is null then return null; end if;
  if r.user_id <> auth.uid() and public.game_member_role(r.pid) is null then return null; end if;
  if not public.game_acct_active() then return null; end if;
  return json_build_object('name', r.name, 'template', r.template, 'config', r.config);
end $$;

create or replace function public.get_staging_game_assets(p_slug text) returns json
language plpgsql stable security definer set search_path = public as $$
declare r record; res jsonb := '{}'::jsonb; s text; v text; a record;
begin
  if auth.uid() is null then return null; end if;
  select p.id as pid, p.user_id, ver.config into r
    from public.game_projects p join public.game_versions ver on ver.id = p.staging_version and ver.project_id = p.id where p.slug = p_slug;
  if not found then return null; end if;
  if r.user_id <> auth.uid() and public.game_member_role(r.pid) is null then return null; end if;
  if not public.game_acct_active() then return null; end if;
  foreach s in array array['car', 'star', 'cone', 'collect', 'crash'] loop
    v := r.config -> 'assets' ->> s;
    if v is not null and v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select mime, data, kind into a from public.game_assets where id = v::uuid and user_id = r.user_id and project_id = r.pid;
      if found and ((s in ('car', 'star', 'cone') and a.kind = 'image') or (s in ('collect', 'crash') and a.kind = 'audio')) then
        res := res || jsonb_build_object(s, 'data:' || a.mime || ';base64,' || a.data);
      end if;
    end if;
  end loop;
  return res::json;
end $$;

revoke all on function public.game_stage(uuid) from public, anon;
revoke all on function public.game_promote(uuid, text) from public, anon;
revoke all on function public.game_rollback(uuid) from public, anon;
revoke all on function public.game_release_state(uuid) from public, anon;
revoke all on function public.get_staging_game(text) from public;
revoke all on function public.get_staging_game_assets(text) from public;
grant execute on function public.game_stage(uuid) to authenticated;
grant execute on function public.game_promote(uuid, text) to authenticated;
grant execute on function public.game_rollback(uuid) to authenticated;
grant execute on function public.game_release_state(uuid) to authenticated;
grant execute on function public.get_staging_game(text) to anon, authenticated;
grant execute on function public.get_staging_game_assets(text) to anon, authenticated;

-- 8) حماية التراجع: النشر القديم (publish_game) يحفظ المنشورة السابقة تلقائياً، ولا يُحذف مؤشر تجريبي/سابق بالخطأ
create or replace function public.game_projects_release_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.published_version is distinct from old.published_version
     and coalesce(current_setting('app.release_op', true), '') <> '1' then
    new.previous_version := old.published_version;
    new.staging_version := null;
  end if;
  return new;
end $$;
drop trigger if exists game_projects_release_guard_trg on public.game_projects;
create trigger game_projects_release_guard_trg before update on public.game_projects
  for each row execute function public.game_projects_release_guard();

create or replace function public.game_versions_release_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.release_op', true), '') = '1' then return old; end if;
  if exists (select 1 from public.game_projects p where p.id = old.project_id
             and (p.staging_version = old.id or p.previous_version = old.id)) then
    raise exception 'هذه اللقطة هي النسخة التجريبية أو نسخة التراجع. رقِّ التجريبية أو أنشئ غيرها أولاً.';
  end if;
  return old;
end $$;
drop trigger if exists game_versions_release_guard_trg on public.game_versions;
create trigger game_versions_release_guard_trg before delete on public.game_versions
  for each row execute function public.game_versions_release_guard();

select 'game_staging جاهز' as النتيجة;
