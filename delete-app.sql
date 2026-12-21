-- شغّله مرة واحدة في Supabase SQL Editor لتفعيل زر حذف التطبيق.
create or replace function public.delete_app(p_app text) returns json
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from public.apps where id::text = p_app and user_id = auth.uid();
  if a.id is null then raise exception 'التطبيق غير موجود'; end if;
  if a.status = 'published' then raise exception 'ألغِ نشر التطبيق أولاً ثم احذفه'; end if;
  if a.status = 'transferred' or coalesce(a.export_purchased, false) then
    raise exception 'لا يمكن حذف تطبيق منقول لأنه مرتبط بإيصال';
  end if;
  delete from public.apps where id = a.id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.delete_app(text) from public, anon;
grant execute on function public.delete_app(text) to authenticated;
