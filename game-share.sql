-- الدفعة 4ج: مشاركة لعبة واحدة مع مشتركين آخرين (محرر أو مشاهد). شغّله مرة واحدة في Supabase SQL Editor.
-- بعد game-projects.sql وgame-publish.sql وgame-assets.sql. للتراجع: game-share-rollback.sql
-- المحرر: يفتح المسودة ويعدّلها ويحفظها. المشاهد: يفتحها ويجرّبها فقط. النشر والحذف وتغيير الرابط والأصول والدعوات للمالك وحده.
-- الدعوة تبقى «بانتظار القبول» ولا يُمنح وصول قبل أن يقبلها المدعو. حد الدعوات 20 في اليوم لكل مالك. ملاحظة: العضو يستطيع قراءة رابط اللعبة المنشورة (slug) لأنه يقرأ صف المشروع.
-- لا يحذف أي بيانات. يغيّر فقط سياستي القراءة والتعديل على game_projects ليشملا الأعضاء.

create table if not exists public.game_members (
  project_id uuid not null references public.game_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  status text not null default 'pending',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id),
  constraint game_members_role_ok check (role in ('editor', 'viewer')),
  constraint game_members_status_ok check (status in ('pending', 'accepted'))
);
alter table public.game_members add column if not exists status text not null default 'pending';
create index if not exists game_members_user_idx on public.game_members (user_id);
alter table public.game_members enable row level security;
revoke all on public.game_members from anon, authenticated, public;

-- دور العضو (غير المالك) في مشروع: editor أو viewer أو null
create or replace function public.game_member_role(p_project uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.game_members m
  where m.project_id = p_project and m.user_id = auth.uid() and m.status = 'accepted'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active')
$$;

-- دور المستخدم الحالي: owner أو editor أو viewer أو null
create or replace function public.game_my_role(p_project uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.game_projects where id = p_project and user_id = auth.uid()) then 'owner'
              else public.game_member_role(p_project) end
$$;

-- سياسات المشاريع: القراءة للمالك والأعضاء، والتعديل للمالك والمحرر. الإدخال والحذف كما كانا (للمالك فقط).
drop policy if exists game_projects_select on public.game_projects;
drop policy if exists game_projects_update on public.game_projects;
create policy game_projects_select on public.game_projects for select to authenticated
  using (user_id = auth.uid() or public.game_member_role(id) is not null);
create policy game_projects_update on public.game_projects for update to authenticated
  using (user_id = auth.uid() or public.game_member_role(id) = 'editor')
  with check (user_id = auth.uid() or public.game_member_role(id) = 'editor');

-- المحرر لا يغيّر صور وأصوات اللعبة: نحافظ على حقل assets من الإعدادات كما وضعه المالك
create or replace function public.game_projects_member_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() <> old.user_id then
    new.config := (new.config - 'assets')
      || case when old.config ? 'assets' then jsonb_build_object('assets', old.config -> 'assets') else '{}'::jsonb end;
  end if;
  return new;
end $$;
drop trigger if exists game_projects_member_trg on public.game_projects;
create trigger game_projects_member_trg before update on public.game_projects
  for each row execute function public.game_projects_member_guard();

-- دعوة مشترك موجود بالبريد (المالك فقط). تبقى معلّقة حتى يقبلها. الرد واحد سواء وُجد البريد أم لا، كي لا يُستعمل لتعداد الحسابات.
create or replace function public.game_member_add(p_project uuid, p_email text, p_role text) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); target uuid; em text;
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not exists (select 1 from public.game_projects where id = p_project and user_id = uid) then raise exception 'المشروع غير موجود أو لست مالكه'; end if;
  if p_role is null or p_role not in ('editor', 'viewer') then raise exception 'الدور يجب أن يكون محرراً أو مشاهداً'; end if;
  em := lower(btrim(coalesce(p_email, '')));
  if em = '' or length(em) > 200 or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'اكتب بريداً صحيحاً'; end if;
  perform pg_advisory_xact_lock(hashtext('game_invites:' || uid::text));
  if (select count(*) from public.game_members where invited_by = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'وصلت إلى حد الدعوات اليومي (20). حاول غداً.';
  end if;
  select u.id into target from auth.users u join public.profiles p on p.id = u.id
    where lower(u.email) = em and p.status = 'active' limit 1;
  if target is not null and target <> uid then
    perform pg_advisory_xact_lock(hashtext('game_members:' || p_project::text));
    if not exists (select 1 from public.game_members where project_id = p_project and user_id = target)
       and (select count(*) from public.game_members where project_id = p_project) >= 10 then
      raise exception 'وصلت إلى الحد الأقصى (10 أعضاء ودعوات لكل لعبة).';
    end if;
    insert into public.game_members (project_id, user_id, role, invited_by) values (p_project, target, p_role, uid)
      on conflict (project_id, user_id) do update set role = excluded.role;
  end if;
  return json_build_object('sent', true);
end $$;

-- ردّ المدعو: قبول أو رفض (الرفض يحذف الدعوة)
create or replace function public.game_invite_respond(p_project uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_accept then
    update public.game_members set status = 'accepted' where project_id = p_project and user_id = auth.uid() and status = 'pending';
  else
    delete from public.game_members where project_id = p_project and user_id = auth.uid() and status = 'pending';
  end if;
  if not found then raise exception 'الدعوة غير موجودة'; end if;
end $$;

-- دعواتي المعلّقة
create or replace function public.game_invites_list() returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  return coalesce((select json_agg(t) from (
    select p.id, p.name, m.role, o.email as owner_email, m.created_at
    from public.game_members m
    join public.game_projects p on p.id = m.project_id
    left join auth.users o on o.id = p.user_id
    where m.user_id = auth.uid() and m.status = 'pending' order by m.created_at desc limit 50) t), '[]'::json);
end $$;

-- إزالة عضو: المالك يزيل أي عضو، والعضو يغادر بنفسه
create or replace function public.game_member_remove(p_project uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_user is distinct from uid and not exists (select 1 from public.game_projects where id = p_project and user_id = uid) then
    raise exception 'لا تملك صلاحية إزالة هذا العضو';
  end if;
  delete from public.game_members where project_id = p_project and user_id = p_user;
  if not found then raise exception 'العضو غير موجود'; end if;
end $$;

-- قائمة أعضاء لعبة (المالك فقط)
create or replace function public.game_members_list(p_project uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not exists (select 1 from public.game_projects where id = p_project and user_id = auth.uid()) then raise exception 'المشروع غير موجود أو لست مالكه'; end if;
  return coalesce((select json_agg(t) from (
    select m.user_id, m.role, m.status, u.email, m.created_at
    from public.game_members m left join auth.users u on u.id = m.user_id
    where m.project_id = p_project order by m.created_at) t), '[]'::json);
end $$;

-- الألعاب التي شاركها الآخرون معي
create or replace function public.game_shared_with_me() returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  return coalesce((select json_agg(t) from (
    select p.id, p.name, m.role, o.email as owner_email, p.updated_at
    from public.game_members m
    join public.game_projects p on p.id = m.project_id
    left join auth.users o on o.id = p.user_id
    where m.user_id = auth.uid() and m.status = 'accepted'
      and exists (select 1 from public.profiles q where q.id = auth.uid() and q.status = 'active')
    order by p.updated_at desc limit 100) t), '[]'::json);
end $$;

revoke all on function public.game_member_role(uuid) from public, anon;
revoke all on function public.game_my_role(uuid) from public, anon;
revoke all on function public.game_projects_member_guard() from public, anon, authenticated;
revoke all on function public.game_member_add(uuid, text, text) from public, anon;
revoke all on function public.game_member_remove(uuid, uuid) from public, anon;
revoke all on function public.game_members_list(uuid) from public, anon;
revoke all on function public.game_shared_with_me() from public, anon;
revoke all on function public.game_invite_respond(uuid, boolean) from public, anon;
revoke all on function public.game_invites_list() from public, anon;
grant execute on function public.game_member_role(uuid) to authenticated;
grant execute on function public.game_my_role(uuid) to authenticated;
grant execute on function public.game_member_add(uuid, text, text) to authenticated;
grant execute on function public.game_member_remove(uuid, uuid) to authenticated;
grant execute on function public.game_members_list(uuid) to authenticated;
grant execute on function public.game_shared_with_me() to authenticated;
grant execute on function public.game_invite_respond(uuid, boolean) to authenticated;
grant execute on function public.game_invites_list() to authenticated;
