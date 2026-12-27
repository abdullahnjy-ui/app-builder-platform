-- تنبيه فشل الذكاء الاصطناعي (غالباً الرصيد) للمدير داخل لوحة التنبيهات. شغّله مرة واحدة في Supabase SQL Editor بعد game-alerts.sql.
-- للتراجع: game-alerts-ai-rollback.sql. لا يمس أي تنبيه قائم ولا أي لعبة.

do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.game_alerts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%published%' loop
    execute format('alter table public.game_alerts drop constraint %I', c);
  end loop;
end $$;

alter table public.game_alerts add constraint game_alerts_kind_check
  check (kind in ('published', 'milestone', 'errors', 'ai_billing'));

create or replace function public.game_alert_ai_billing(p_status int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    insert into public.game_alerts (kind, project_id, title, detail, dedupe_key)
      values ('ai_billing', null, 'تعذّر الذكاء الاصطناعي: تحقق من رصيد Anthropic',
        'رفض Claude الطلب (الرمز ' || coalesce(p_status, 0) || '). غالباً الرصيد غير كافٍ، وقد يكون المفتاح غير صالح أو إعداد النموذج خاطئاً. افتح console.anthropic.com/settings/billing.',
        'aib:' || floor(extract(epoch from now()) / 3600)::bigint)
      on conflict (dedupe_key) do nothing;
  exception when others then null;
  end;
end $$;

revoke all on function public.game_alert_ai_billing(int) from public, anon, authenticated;
grant execute on function public.game_alert_ai_billing(int) to service_role;

notify pgrst, 'reload schema';
