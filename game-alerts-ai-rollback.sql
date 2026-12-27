-- تراجع game-alerts-ai.sql: يحذف تنبيهات الذكاء الاصطناعي ودالتها ويعيد القيد القديم.
drop function if exists public.game_alert_ai_billing(int);
delete from public.game_alerts where kind = 'ai_billing';
alter table public.game_alerts drop constraint if exists game_alerts_kind_check;
alter table public.game_alerts add constraint game_alerts_kind_check
  check (kind in ('published', 'milestone', 'errors'));
notify pgrst, 'reload schema';
