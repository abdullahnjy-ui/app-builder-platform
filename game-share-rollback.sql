-- تراجع الدفعة 4ج: يلغي المشاركة ويعيد سياستي game_projects للمالك وحده. لا يحذف أي لعبة.
drop trigger if exists game_projects_member_trg on public.game_projects;
drop policy if exists game_projects_select on public.game_projects;
drop policy if exists game_projects_update on public.game_projects;
create policy game_projects_select on public.game_projects for select to authenticated using (user_id = auth.uid());
create policy game_projects_update on public.game_projects for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop function if exists public.game_projects_member_guard();
drop function if exists public.game_member_add(uuid, text, text);
drop function if exists public.game_member_remove(uuid, uuid);
drop function if exists public.game_members_list(uuid);
drop function if exists public.game_shared_with_me();
drop function if exists public.game_invite_respond(uuid, boolean);
drop function if exists public.game_invites_list();
drop function if exists public.game_my_role(uuid);
drop function if exists public.game_member_role(uuid);
drop table if exists public.game_members;
