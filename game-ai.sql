-- الدفعة 5أ: سجل واستهلاك توليد الألعاب بالذكاء الاصطناعي. شغّله مرة واحدة في Supabase SQL Editor.
-- لا يغيّر أي جدول قائم، ولا يشارك سجل app-ai (لكل ميزة حدها). للتراجع: game-ai-rollback.sql
create table if not exists public.game_ai_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  cost_usd numeric not null default 0
);
create index if not exists game_ai_log_user_time on public.game_ai_log (user_id, created_at desc);
alter table public.game_ai_log enable row level security;
revoke all on public.game_ai_log from anon, authenticated, public;

-- يحجز طلباً من الحد اليومي لكل مشترك (آخر 24 ساعة) ومن السقف العام للمنصة.
-- يُرجع json: {id, left}. left = المتبقي للمشترك، أو -1 إن انتهى حده، أو -2 إن بلغت المنصة سقفها اليومي.
create or replace function public.game_ai_take(p_user uuid, p_limit int, p_total int default 300) returns json
language plpgsql security definer set search_path = public as $$
declare n int; t int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('game_ai:all'));
  select count(*) into n from public.game_ai_log where user_id = p_user and created_at > now() - interval '24 hours';
  if n >= p_limit then return json_build_object('id', null, 'left', -1); end if;
  select count(*) into t from public.game_ai_log where created_at > now() - interval '24 hours';
  if t >= p_total then return json_build_object('id', null, 'left', -2); end if;
  insert into public.game_ai_log (user_id) values (p_user) returning id into new_id;
  return json_build_object('id', new_id, 'left', p_limit - n - 1);
end $$;

create or replace function public.game_ai_cost(p_id bigint, p_user uuid, p_cost numeric) returns void
language sql security definer set search_path = public as $$
  update public.game_ai_log set cost_usd = coalesce(p_cost, 0) where id = p_id and user_id = p_user;
$$;

create or replace function public.game_ai_refund(p_id bigint, p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.game_ai_log where id = p_id and user_id = p_user;
$$;

revoke all on function public.game_ai_take(uuid, int, int), public.game_ai_cost(bigint, uuid, numeric), public.game_ai_refund(bigint, uuid) from public, anon, authenticated;
grant execute on function public.game_ai_take(uuid, int, int), public.game_ai_cost(bigint, uuid, numeric), public.game_ai_refund(bigint, uuid) to service_role;
grant select, insert, update, delete on public.game_ai_log to service_role;
