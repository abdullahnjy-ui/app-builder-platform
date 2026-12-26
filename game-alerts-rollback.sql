-- تراجع الدفعة 4د: يحذف التنبيهات ومشغّلاتها ودوالها. لا يمس الألعاب ولا الأحداث.
drop trigger if exists game_alert_publish on public.game_projects;
drop trigger if exists game_alert_error on public.game_events;
drop function if exists public.game_alert_on_publish();
drop function if exists public.game_alert_on_error();
drop function if exists public.game_alerts_list(boolean);
drop function if exists public.game_alerts_mark(bigint);
drop function if exists public.game_alert_settings_set(int, int);
drop function if exists public.is_game_admin();
drop table if exists public.game_alerts;
drop table if exists public.game_alert_settings;
