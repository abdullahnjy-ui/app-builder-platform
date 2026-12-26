-- 5ب: مكتبة قوالب الألعاب (قوالب المنصة + قوالبي). شغّله مرة واحدة في Supabase SQL Editor.
-- يعتمد على: is_game_admin() من ملف game-alerts.sql، وجدول profiles.
-- آمن: ينشئ جدولاً ودوالاً جديدة فقط ولا يغيّر أي جدول موجود. ويمكن تشغيله أكثر من مرة.

create table if not exists public.game_templates (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('platform', 'personal')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 200),
  tags text[] not null default '{}' check (cardinality(tags) <= 5),
  template text not null check (template ~ '^[a-z0-9_-]{1,30}$'),
  config jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 20000),
  version int not null default 1,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists game_templates_scope_idx on public.game_templates (scope, archived, updated_at desc);
create index if not exists game_templates_owner_idx on public.game_templates (owner_id, archived);

-- الجدول مغلق على العملاء: كل الوصول عبر الدوال أدناه فقط.
alter table public.game_templates enable row level security;
revoke all on public.game_templates from public, anon, authenticated;

-- قائمة القوالب: قوالب المنصة (غير المؤرشفة) + قوالبي.
create or replace function public.game_template_list() returns json
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean;
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  adm := public.is_game_admin();
  return coalesce((select json_agg(t order by t.scope desc, t.updated_at desc) from (
    select g.id, g.scope, g.name, g.description, g.tags, g.template, g.config, g.version, g.updated_at,
           (g.owner_id = uid) as is_mine,
           ((g.scope = 'personal' and g.owner_id = uid) or (g.scope = 'platform' and adm)) as can_edit
    from public.game_templates g
    where not g.archived and (g.scope = 'platform' or g.owner_id = uid)
    order by (g.scope = 'platform') desc, g.updated_at desc
    limit 100
  ) t), '[]'::json);
end $$;

-- حفظ قالب جديد (p_id فارغ) أو تحديث قالب موجود (يرفع رقم الإصدار).
create or replace function public.game_template_save(
  p_id uuid, p_name text, p_description text, p_tags text[], p_template text, p_config jsonb, p_scope text
) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean; nm text; ds text; tg text[]; cfg jsonb; r public.game_templates; n int; rid uuid;
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  adm := public.is_game_admin();
  if coalesce(cardinality(p_tags), 0) > 50 or octet_length(coalesce(p_config::text, '')) > 200000 then raise exception 'مدخلات كبيرة جداً'; end if;
  nm := left(btrim(coalesce(p_name, '')), 60);
  if nm = '' then raise exception 'اكتب اسماً للقالب'; end if;
  ds := left(btrim(coalesce(p_description, '')), 200);
  if p_template is null or p_template !~ '^[a-z0-9_-]{1,30}$' then raise exception 'قالب غير صالح'; end if;
  if p_config is null or jsonb_typeof(p_config) <> 'object' then raise exception 'إعدادات غير صالحة'; end if;
  cfg := p_config - 'assets';
  if octet_length(cfg::text) > 20000 then raise exception 'إعدادات القالب كبيرة جداً'; end if;
  select coalesce(array_agg(x order by o), '{}') into tg from (
    select x, min(o) as o from (
      select left(lower(btrim(t)), 20) as x, o from unnest(coalesce(p_tags, '{}')) with ordinality as u(t, o)
    ) s where x <> '' group by x order by min(o) limit 5
  ) d;
  if p_id is null then
    if p_scope = 'platform' then
      if not adm then raise exception 'قوالب المنصة للمدير فقط'; end if;
    elsif p_scope = 'personal' then
      perform pg_advisory_xact_lock(hashtext('gtpl:' || uid::text));
      select count(*) into n from public.game_templates where owner_id = uid and scope = 'personal' and not archived;
      if n >= 20 then raise exception 'وصلت إلى الحد الأقصى (20 قالباً شخصياً). احذف قالباً قديماً أولاً.'; end if;
    else raise exception 'نوع القالب غير صالح'; end if;
    insert into public.game_templates (scope, owner_id, name, description, tags, template, config)
      values (p_scope, uid, nm, ds, tg, p_template, cfg) returning * into r;
  else
    select * into r from public.game_templates where id = p_id for update;
    if not found or r.archived or not ((r.scope = 'personal' and r.owner_id = uid) or (r.scope = 'platform' and adm)) then
      raise exception 'لا يمكنك تعديل هذا القالب';
    end if;
    update public.game_templates set name = nm, description = ds, tags = tg, template = p_template, config = cfg,
      version = version + 1, updated_at = now() where id = p_id returning * into r;
  end if;
  return json_build_object('id', r.id, 'scope', r.scope, 'version', r.version);
end $$;

-- حذف: القالب الشخصي يُحذف نهائياً، وقالب المنصة يُؤرشف (يمكن للمالك استرجاعه من SQL).
create or replace function public.game_template_delete(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); adm boolean; r public.game_templates;
begin
  if uid is null then raise exception 'سجّل الدخول أولاً'; end if;
  adm := public.is_game_admin();
  select * into r from public.game_templates where id = p_id for update;
  if not found or r.archived or not ((r.scope = 'personal' and r.owner_id = uid) or (r.scope = 'platform' and adm)) then
    raise exception 'لا يمكنك حذف هذا القالب';
  end if;
  if r.scope = 'personal' then delete from public.game_templates where id = p_id;
  else update public.game_templates set archived = true, updated_at = now() where id = p_id; end if;
  return json_build_object('deleted', true, 'archived', r.scope = 'platform');
end $$;

revoke all on function public.game_template_list() from public, anon;
revoke all on function public.game_template_save(uuid, text, text, text[], text, jsonb, text) from public, anon;
revoke all on function public.game_template_delete(uuid) from public, anon;
grant execute on function public.game_template_list() to authenticated;
grant execute on function public.game_template_save(uuid, text, text, text[], text, jsonb, text) to authenticated;
grant execute on function public.game_template_delete(uuid) to authenticated;

select 'game_templates جاهز' as النتيجة;
