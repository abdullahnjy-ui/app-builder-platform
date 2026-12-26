-- مكتبة الألعاب: قائمة يضبطها المدير. شغّله مرة واحدة في Supabase SQL Editor.
-- يعتمد على is_game_admin() من game-alerts.sql. ينشئ جدولاً ودوالاً جديدة فقط، ويمكن تكراره.

create table if not exists public.game_library (
  key text primary key check (key ~ '^[a-z0-9:_-]{1,60}$'),
  kind text not null check (kind in ('builtin', 'project')),
  title text not null check (char_length(title) between 1 and 60),
  slug text check (slug is null or slug ~ '^[a-z0-9]{6,40}$'),
  hidden boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'project') = (slug is not null))
);
alter table public.game_library enable row level security;
revoke all on public.game_library from public, anon, authenticated;

-- القائمة: الجاهزة (builtin) تظهر للجميع مع علامة hidden، ولعبات الأعضاء تظهر فقط إن كانت منشورة وغير مخفية. المدير يرى الكل.
create or replace function public.game_library_list() returns json
language plpgsql stable security definer set search_path = public as $$
declare adm boolean := coalesce(public.is_game_admin(), false);
begin
  return coalesce((select json_agg(x order by x.sort, x.created_at) from (
    select l.key, l.kind, l.title, l.slug, l.hidden, l.sort, l.created_at,
      coalesce(l.kind = 'builtin' or p.visibility = 'public' or (p.visibility = 'members' and auth.uid() is not null), false) as live
    from public.game_library l
    left join public.game_projects p on l.kind = 'project' and p.slug = l.slug
    where adm or l.kind = 'builtin'
       or (not l.hidden and (p.visibility = 'public' or (p.visibility = 'members' and auth.uid() is not null)))
  ) x), '[]'::json);
end $$;

-- إضافة/تعديل عنصر (للمدير فقط). لعبة عضو يجب أن تكون منشورة.
create or replace function public.game_library_set(p_key text, p_kind text, p_title text, p_slug text default null, p_hidden boolean default false) returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  if p_kind not in ('builtin', 'project') then raise exception 'نوع غير صالح'; end if;
  if p_key is null or p_key !~ '^[a-z0-9:_-]{1,60}$' then raise exception 'مفتاح غير صالح'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 60 then raise exception 'اسم اللعبة بين 1 و60 حرفاً'; end if;
  if p_kind = 'project' then
    if p_slug is null or not exists (select 1 from public.game_projects where slug = p_slug and visibility in ('public', 'members')) then
      raise exception 'اللعبة غير موجودة أو غير منشورة';
    end if;
  else p_slug := null; end if;
  insert into public.game_library (key, kind, title, slug, hidden) values (p_key, p_kind, btrim(p_title), p_slug, coalesce(p_hidden, false))
  on conflict (key) do update set title = excluded.title, hidden = excluded.hidden, slug = excluded.slug;
  return json_build_object('key', p_key, 'hidden', coalesce(p_hidden, false));
end $$;

-- إزالة عنصر من المكتبة (للمدير). لا تحذف اللعبة نفسها من حساب صاحبها.
create or replace function public.game_library_remove(p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_game_admin() then raise exception 'هذه الميزة للمدير فقط'; end if;
  delete from public.game_library where key = p_key and kind = 'project';
end $$;

revoke all on function public.game_library_list() from public;
revoke all on function public.game_library_set(text, text, text, text, boolean) from public, anon;
revoke all on function public.game_library_remove(text) from public, anon;
grant execute on function public.game_library_list() to anon, authenticated;
grant execute on function public.game_library_set(text, text, text, text, boolean) to authenticated;
grant execute on function public.game_library_remove(text) to authenticated;
notify pgrst, 'reload schema';
select 'game_library جاهز' as النتيجة;
