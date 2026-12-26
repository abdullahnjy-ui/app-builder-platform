-- تراجع الدفعة 5أ: يحذف سجل توليد الألعاب ودوالّه. لا يمس الألعاب.
drop function if exists public.game_ai_take(uuid, int, int);
drop function if exists public.game_ai_cost(bigint, uuid, numeric);
drop function if exists public.game_ai_refund(bigint, uuid);
drop table if exists public.game_ai_log;
