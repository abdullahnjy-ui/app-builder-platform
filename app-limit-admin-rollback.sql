do $do$
declare v_oid oid; d text;
begin
  select p.oid into v_oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosrc like '%الحد الأقصى للباقة%' and pg_get_function_result(p.oid) = 'trigger' limit 1;
  if v_oid is null then raise exception 'NOFUNC'; end if;
  d := pg_get_functiondef(v_oid);
  d := replace(d, 'begin begin if public.game_ai_is_admin(new.user_id) then return new; end if; exception when others then null; end;', 'begin');
  execute d;
end $do$;
