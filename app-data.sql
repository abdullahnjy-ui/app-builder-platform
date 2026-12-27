create table if not exists public.app_data (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  app_id text not null,
  coll text not null check (coll ~ '^[A-Za-z0-9_-]{1,40}$'),
  val jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_data_lookup on public.app_data (user_id, app_id, coll, id);
create index if not exists app_data_app on public.app_data (app_id);
alter table public.app_data enable row level security;
revoke all on public.app_data from public, anon, authenticated;

create or replace function public.app_data_list(p_app text, p_coll text) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_coll is null or p_coll !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'اسم المجموعة غير صالح'; end if;
  if not exists (select 1 from public.apps where id::text = p_app and user_id = auth.uid()) then
    raise exception 'التطبيق غير موجود';
  end if;
  return coalesce((select json_agg(json_build_object('id', t.id, 'value', t.val, 'created_at', t.created_at) order by t.id)
    from (select id, val, created_at from public.app_data
          where user_id = auth.uid() and app_id = p_app and coll = p_coll order by id limit 200) t), '[]'::json);
end $$;

create or replace function public.app_data_save(p_app text, p_coll text, p_id bigint, p_value jsonb) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare nid bigint; a record;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_coll is null or p_coll !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'اسم المجموعة غير صالح'; end if;
  if p_value is null or length(p_value::text) > 8000 then raise exception 'البيانات كبيرة جداً'; end if;
  select * into a from public.apps where id::text = p_app and user_id = auth.uid();
  if a.id is null then raise exception 'التطبيق غير موجود'; end if;
  if a.status = 'transferred' or coalesce(a.export_purchased, false) then
    raise exception 'لا يمكن تغيير بيانات تطبيق منقول';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_app));
  if p_id is null then
    if (select count(*) from public.app_data where user_id = auth.uid() and app_id = p_app) >= 500 then
      raise exception 'وصل التطبيق إلى الحد الأقصى من السجلات';
    end if;
    insert into public.app_data (user_id, app_id, coll, val) values (auth.uid(), p_app, p_coll, p_value) returning id into nid;
  else
    update public.app_data set val = p_value, updated_at = now()
      where id = p_id and user_id = auth.uid() and app_id = p_app and coll = p_coll returning id into nid;
    if nid is null then raise exception 'السجل غير موجود'; end if;
  end if;
  return json_build_object('id', nid);
end $$;

create or replace function public.app_data_remove(p_app text, p_coll text, p_id bigint) returns json
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_coll is null or p_coll !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'اسم المجموعة غير صالح'; end if;
  delete from public.app_data where id = p_id and user_id = auth.uid() and app_id = p_app and coll = p_coll;
  return json_build_object('ok', true);
end $$;

create or replace function public.app_data_cleanup() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.app_data where app_id = old.id::text;
  return old;
end $$;
drop trigger if exists app_data_cleanup_trg on public.apps;
create trigger app_data_cleanup_trg after delete on public.apps for each row execute function public.app_data_cleanup();

revoke all on function public.app_data_list(text, text) from public, anon;
revoke all on function public.app_data_save(text, text, bigint, jsonb) from public, anon;
revoke all on function public.app_data_remove(text, text, bigint) from public, anon;
revoke all on function public.app_data_cleanup() from public, anon, authenticated;
grant execute on function public.app_data_list(text, text) to authenticated;
grant execute on function public.app_data_save(text, text, bigint, jsonb) to authenticated;
grant execute on function public.app_data_remove(text, text, bigint) to authenticated;
notify pgrst, 'reload schema';
