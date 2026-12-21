-- شغّله مرة واحدة في Supabase SQL Editor لتفعيل «تعديل التطبيق بالطلب».
create or replace function public.edit_app_html(p_app text, p_html text) returns json
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
  if p_html is null or length(p_html) < 50 or length(p_html) > 200000 then
    raise exception 'نص التطبيق غير صالح';
  end if;
  select * into a from public.apps where id::text = p_app and user_id = auth.uid();
  if a.id is null then raise exception 'التطبيق غير موجود'; end if;
  if a.status = 'transferred' or coalesce(a.export_purchased, false) then
    raise exception 'لا يمكن تعديل تطبيق منقول لأنه مرتبط بإيصال';
  end if;
  update public.apps set html = p_html where id = a.id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.edit_app_html(text, text) from public, anon;
grant execute on function public.edit_app_html(text, text) to authenticated;
