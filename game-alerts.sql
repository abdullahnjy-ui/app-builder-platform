-- الدفعة 4د: تنبيهات داخل المنصة للمدير (نشر لعبة جديدة، بلوغ عدد لعبات منشورة، تكرار الأخطاء).
-- شغّله مرة واحدة في Supabase SQL Editor بعد game-projects.sql وgame-publish.sql. للتراجع: game-alerts-rollback.sql
-- لا يغيّر أي جدول أو دالة قائمة. يضيف جدولين ودوال ومشغّلين. فشل التنبيه لا يوقف النشر ولا تسجيل الأحداث أبداً.

create table if not exists public.game_alert_settings (
  id int primary key default 1,
  milestone_step int not null default 100,
  err_threshold int not null default 5,
  constraint game_alert_settings_one check (id = 1),
  constraint game_alert_settings_step check (milestone_step between 1 and 100000),
  constraint game_alert_settings_err check (err_threshold between 1 and 1000)
);
insert into public.game_alert_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.game_alerts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('published', 'milestone', 'errors')),
  project_id uuid references public.game_projects(id) on delete cascade,
  title text not null,
  detail text,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists game_alerts_created_idx on public.game_alerts (created_at desc);

-- لا وصول مباشر لأحد: كل شيء عبر الدوال أدناه
alter table public.game_alert_settings enable row level security;
alter table public.game_alerts enable row level security;
revoke all on public.game_alert_settings from anon, authenticated, public;
revoke all on public.game_alerts from anon, authenticated, public;

create or replace function public.is_game_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role in ('admin', 'super_admin'))
$$;

-- 1) نشر لعبة لأول مرة + بلوغ عدد اللعبات المنشورة مضاعفاً للخطوة
create or replace function public.game_alert_on_publish() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; stp int;
begin
  begin
    insert into public.game_alerts (kind, project_id, title, detail, dedupe_key)
      values ('published', new.id, 'لعبة جديدة منشورة', left(coalesce(new.name, ''), 80), 'pub:' || new.id)
      on conflict (dedupe_key) do nothing;
    select milestone_step into stp from public.game_alert_settings where id = 1;
    select count(*) into n from public.game_projects where published_version is not null;
    if stp is not null and n > 0 and n % stp = 0 then
      insert into public.game_alerts (kind, project_id, title, detail, dedupe_key)
        values ('milestone', null, 'وصلت المنصة إلى ' || n || ' لعبة منشورة', null, 'ms:' || n)
        on conflict (dedupe_key) do nothing;
    end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists game_alert_publish on public.game_projects;
create trigger game_alert_publish after update of published_version on public.game_projects
  for each row when (old.published_version is null and new.published_version is not null)
  execute function public.game_alert_on_publish();

-- 2) تكرار الأخطاء: تنبيه واحد لكل لعبة في الساعة عند بلوغ الحد خلال آخر ساعة
create or replace function public.game_alert_on_error() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; th int; pname text;
begin
  begin
    select err_threshold into th from public.game_alert_settings where id = 1;
    select count(*) into n from public.game_events
      where project_id = new.project_id and event = 'error' and created_at > now() - interval '1 hour';
    if th is not null and n >= th then
      select name into pname from public.game_projects where id = new.project_id;
      insert into public.game_alerts (kind, project_id, title, detail, dedupe_key)
        values ('errors', new.project_id, 'أخطاء متكررة في لعبة منشورة',
          left(coalesce(pname, '') || ' — ' || n || ' أخطاء في آخر ساعة. آخر خطأ: ' || coalesce(new.info, '—'), 300),
          'err:' || new.project_id || ':' || floor(extract(epoch from now()) / 3600)::bigint)
        on conflict (dedupe_key) do nothing;
    end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists game_alert_error on public.game_events;
create trigger game_alert_error after insert on public.game_events
  for each row when (new.event = 'error')
  execute function public.game_alert_on_error();

-- 3) دوال المدير فقط
create or replace function public.game_alerts_list(p_all boolean default false) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  return json_build_object(
    'unread', (select count(*) from public.game_alerts where read_at is null),
    'settings', (select row_to_json(s) from (select milestone_step, err_threshold from public.game_alert_settings where id = 1) s),
    'items', coalesce((select json_agg(t) from (
      select a.id, a.kind, a.title, a.detail, a.project_id, p.name as project_name, u.email as owner_email,
             a.created_at, (a.read_at is not null) as is_read
      from public.game_alerts a
      left join public.game_projects p on p.id = a.project_id
      left join public.profiles u on u.id = p.user_id
      where p_all or a.read_at is null
      order by a.created_at desc limit 100) t), '[]'::json));
end $$;

create or replace function public.game_alerts_mark(p_id bigint default null) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  update public.game_alerts set read_at = now() where read_at is null and (p_id is null or id = p_id);
  delete from public.game_alerts where read_at < now() - interval '90 days';
  return (select count(*) from public.game_alerts where read_at is null)::int;
end $$;

create or replace function public.game_alert_settings_set(p_step int, p_err int) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  if p_step is null or p_step < 1 or p_step > 100000 then raise exception 'عدد اللعبات يجب أن يكون بين 1 و100000'; end if;
  if p_err is null or p_err < 1 or p_err > 1000 then raise exception 'عدد الأخطاء يجب أن يكون بين 1 و1000'; end if;
  update public.game_alert_settings set milestone_step = p_step, err_threshold = p_err where id = 1;
  return json_build_object('milestone_step', p_step, 'err_threshold', p_err);
end $$;

revoke all on function public.is_game_admin() from public, anon, authenticated;
revoke all on function public.game_alerts_list(boolean) from public, anon;
revoke all on function public.game_alerts_mark(bigint) from public, anon;
revoke all on function public.game_alert_settings_set(int, int) from public, anon;
revoke all on function public.game_alert_on_publish() from public, anon, authenticated;
revoke all on function public.game_alert_on_error() from public, anon, authenticated;
grant execute on function public.game_alerts_list(boolean) to authenticated;
grant execute on function public.game_alerts_mark(bigint) to authenticated;
grant execute on function public.game_alert_settings_set(int, int) to authenticated;
