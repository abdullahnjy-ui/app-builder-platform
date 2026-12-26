-- الدفعة 4ب: أصول الألعاب (صور وأصوات) والحصص. شغّله مرة واحدة في Supabase SQL Editor.
-- بعد game-projects.sql وgame-publish.sql. للتراجع: game-assets-rollback.sql
-- ما يفعله: جدول جديد للأصول + دوال للرفع والحذف والحصص + خفض حد المشاريع من 50 إلى 30.
-- لا يحذف أي جدول أو بيانات قائمة.

-- 1) جدول الأصول (الملف نفسه يُحفظ مشفراً base64 داخل الجدول، فلا روابط خارجية)
create table if not exists public.game_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null references public.game_projects(id) on delete cascade,
  name text not null default 'ملف',
  kind text not null,
  mime text not null,
  size int not null,
  data text not null,
  created_at timestamptz not null default now(),
  constraint game_assets_kind_ok check (kind in ('image', 'audio')),
  constraint game_assets_mime_ok check (mime in ('image/png', 'image/jpeg', 'image/webp', 'audio/mpeg', 'audio/wav')),
  constraint game_assets_size_ok check (size between 16 and 1048576),
  constraint game_assets_name_len check (char_length(name) between 1 and 40)
);
create index if not exists game_assets_project_idx on public.game_assets (project_id, created_at);
create index if not exists game_assets_user_idx on public.game_assets (user_id);

-- 2) الصلاحيات: القراءة لصاحب الملف فقط وبدون عمود data؛ لا إدخال ولا تعديل ولا حذف مباشر (فقط عبر الدوال)
alter table public.game_assets enable row level security;
drop policy if exists game_assets_select on public.game_assets;
create policy game_assets_select on public.game_assets for select to authenticated using (user_id = auth.uid());
revoke all on public.game_assets from anon, authenticated, public;
grant select (id, project_id, name, kind, mime, size, created_at) on public.game_assets to authenticated;

-- 3) حد المشاريع: 30 لكل مستخدم (كان 50). لا يؤثر على ما هو موجود، فقط على الإنشاء الجديد.
create or replace function public.game_projects_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.game_projects where user_id = new.user_id) >= 30 then
      raise exception 'وصلت إلى الحد الأقصى لمشاريع الألعاب (30). احذف مشروعاً قديماً أولاً.';
    end if;
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- 4) رفع أصل: يتحقق من الملكية والنوع وتوقيع الملف الحقيقي والحجم والحصص
create or replace function public.add_game_asset(p_project uuid, p_name text, p_mime text, p_data text) returns json
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b bytea; sz int; k text; nm text; new_id uuid; ok boolean := false;
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  if not exists (select 1 from public.game_projects where id = p_project and user_id = uid) then
    raise exception 'المشروع غير موجود. احفظ المشروع أولاً.';
  end if;
  k := case p_mime when 'image/png' then 'image' when 'image/jpeg' then 'image' when 'image/webp' then 'image'
                   when 'audio/mpeg' then 'audio' when 'audio/wav' then 'audio' else null end;
  if k is null then raise exception 'نوع الملف غير مسموح. المسموح: PNG وJPG وWebP وMP3 وWAV.'; end if;
  if p_data is null or length(p_data) < 8 or length(p_data) > 1400000 then raise exception 'حجم الملف غير مقبول (الحد 1 ميجابايت).'; end if;
  if p_data !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'محتوى الملف غير صالح.'; end if;
  b := decode(p_data, 'base64');
  sz := length(b);
  if sz < 16 or sz > 1048576 then raise exception 'حجم الملف غير مقبول (الحد 1 ميجابايت).'; end if;

  -- توقيع الملف الحقيقي (لا نثق بالامتداد ولا بالنوع المُعلن)
  if p_mime = 'image/png' then ok := substring(b from 1 for 4) = '\x89504e47'::bytea;
  elsif p_mime = 'image/jpeg' then ok := substring(b from 1 for 3) = '\xffd8ff'::bytea;
  elsif p_mime = 'image/webp' then ok := substring(b from 1 for 4) = '\x52494646'::bytea and substring(b from 9 for 4) = '\x57454250'::bytea;
  elsif p_mime = 'audio/wav' then ok := substring(b from 1 for 4) = '\x52494646'::bytea and substring(b from 9 for 4) = '\x57415645'::bytea;
  elsif p_mime = 'audio/mpeg' then ok := substring(b from 1 for 3) = '\x494433'::bytea or (get_byte(b, 0) = 255 and (get_byte(b, 1) & 224) = 224);
  end if;
  if not ok then raise exception 'محتوى الملف لا يطابق نوعه. ارفع ملفاً حقيقياً من النوع المسموح.'; end if;

  -- حصص (نقفل لكل مستخدم كي لا يتجاوزها برفعين متزامنين)
  perform pg_advisory_xact_lock(hashtext('game_assets:' || uid::text));
  if (select count(*) from public.game_assets where project_id = p_project) >= 20 then
    raise exception 'وصلت إلى الحد الأقصى (20 ملفاً لكل مشروع). احذف ملفاً أولاً.';
  end if;
  if (select coalesce(sum(size), 0) from public.game_assets where user_id = uid) + sz > 52428800 then
    raise exception 'تجاوزت حصة التخزين (50 ميجابايت). احذف ملفات لا تحتاجها.';
  end if;

  nm := left(btrim(regexp_replace(coalesce(p_name, ''), '[\x01-\x1f<>"''&\\]', '', 'g')), 40);
  if nm = '' then nm := 'ملف'; end if;
  insert into public.game_assets (user_id, project_id, name, kind, mime, size, data)
    values (uid, p_project, nm, k, p_mime, sz, p_data) returning id into new_id;
  return json_build_object('id', new_id, 'name', nm, 'kind', k, 'mime', p_mime, 'size', sz);
end $$;

-- 5) حذف أصل (لصاحبه فقط)
create or replace function public.delete_game_asset(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  delete from public.game_assets where id = p_id and user_id = auth.uid();
  if not found then raise exception 'الملف غير موجود'; end if;
end $$;

-- 6) الحصة المستهلكة
create or replace function public.game_quota(p_project uuid default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  return json_build_object(
    'projects', (select count(*) from public.game_projects where user_id = uid), 'projects_max', 30,
    'bytes', (select coalesce(sum(size), 0) from public.game_assets where user_id = uid), 'bytes_max', 52428800,
    'files_in_project', case when p_project is null then 0 else (select count(*) from public.game_assets where project_id = p_project and user_id = uid) end,
    'files_max', 20, 'file_bytes_max', 1048576);
end $$;

-- 7) جلب ملف واحد لصاحبه (للمعاينة): يُرجع رابط data جاهزاً، أو يرفض إن لم يكن ملكه
create or replace function public.get_game_asset(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  select mime, data into a from public.game_assets where id = p_id and user_id = auth.uid();
  if not found then raise exception 'الملف غير موجود'; end if;
  return 'data:' || a.mime || ';base64,' || a.data;
end $$;

-- 8) أصول اللعبة المنشورة (للاعبين): من لقطة النشر نفسها، ومن أصول صاحب اللعبة فقط
create or replace function public.get_published_game_assets(p_slug text) returns json
language plpgsql security definer set search_path = public as $$
declare r record; res jsonb := '{}'::jsonb; s text; v text; a record;
begin
  select p.visibility, p.user_id, p.id as pid, ver.config into r
    from public.game_projects p join public.game_versions ver on ver.id = p.published_version
    where p.slug = p_slug and p.visibility in ('public', 'members');
  if not found then return null; end if;
  if r.visibility = 'members' and auth.uid() is null then return null; end if;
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

revoke all on function public.add_game_asset(uuid, text, text, text) from public, anon;
revoke all on function public.delete_game_asset(uuid) from public, anon;
revoke all on function public.game_quota(uuid) from public, anon;
revoke all on function public.get_game_asset(uuid) from public, anon;
revoke all on function public.get_published_game_assets(text) from public;
grant execute on function public.add_game_asset(uuid, text, text, text) to authenticated;
grant execute on function public.delete_game_asset(uuid) to authenticated;
grant execute on function public.game_quota(uuid) to authenticated;
grant execute on function public.get_game_asset(uuid) to authenticated;
grant execute on function public.get_published_game_assets(text) to anon, authenticated;
