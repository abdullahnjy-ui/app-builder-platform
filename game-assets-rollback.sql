-- تراجع الدفعة 4ب. يحذف جدول الأصول ودواله (وتُحذف الملفات المرفوعة)، ويعيد حد المشاريع إلى 50.
drop function if exists public.get_published_game_assets(text);
drop function if exists public.get_game_asset(uuid);
drop function if exists public.game_quota(uuid);
drop function if exists public.delete_game_asset(uuid);
drop function if exists public.add_game_asset(uuid, text, text, text);
drop table if exists public.game_assets;

create or replace function public.game_projects_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.game_projects where user_id = new.user_id) >= 50 then
      raise exception 'وصلت إلى الحد الأقصى لمشاريع الألعاب (50). احذف مشروعاً قديماً أولاً.';
    end if;
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
