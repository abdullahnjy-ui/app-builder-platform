-- شغّله مرة واحدة في Supabase SQL Editor (بعد تشغيل مراحل 1-8). لا يغيّر أي جدول قائم.
create table if not exists public.ai_answer_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  cost_usd numeric not null default 0
);
create index if not exists ai_answer_log_user_time on public.ai_answer_log (user_id, created_at desc);
alter table public.ai_answer_log enable row level security;
-- لا سياسات: لا يقرأها أو يكتبها إلا service_role

create or replace function public.ai_answer_take(p_user uuid, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('ai:' || p_user::text));
  select count(*) into n from public.ai_answer_log where user_id = p_user and created_at > now() - interval '24 hours';
  if n >= p_limit then return false; end if;
  insert into public.ai_answer_log (user_id) values (p_user);
  return true;
end $$;

create or replace function public.ai_answer_cost(p_user uuid, p_cost numeric) returns void
language sql security definer set search_path = public as $$
  update public.ai_answer_log set cost_usd = coalesce(p_cost,0)
   where id = (select max(id) from public.ai_answer_log where user_id = p_user);
$$;

create or replace function public.ai_answer_refund(p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.ai_answer_log
   where id = (select max(id) from public.ai_answer_log where user_id = p_user);
$$;

revoke all on function public.ai_answer_take(uuid,int), public.ai_answer_cost(uuid,numeric), public.ai_answer_refund(uuid) from public, anon, authenticated;
grant execute on function public.ai_answer_take(uuid,int), public.ai_answer_cost(uuid,numeric), public.ai_answer_refund(uuid) to service_role;
grant select, insert, update, delete on public.ai_answer_log to service_role;
