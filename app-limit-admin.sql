do $do$
declare v_oid oid; d text;
begin
  select p.oid into v_oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosrc like '%الحد الأقصى للباقة%' and pg_get_function_result(p.oid) = 'trigger' limit 1;
  if v_oid is null then raise exception 'NOFUNC'; end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc like '%الحد الأقصى للباقة%' and pg_get_function_result(p.oid) = 'trigger') <> 1 then raise exception 'MANY'; end if;
  d := pg_get_functiondef(v_oid);
  if position('game_ai_is_admin' in d) > 0 then raise exception 'ALREADY'; end if;
  if (length(lower(d)) - length(replace(lower(d), 'begin', ''))) / 5 <> 1 then raise exception 'SHAPE'; end if;
  if position('new.user_id' in d) = 0 then raise exception 'SHAPE'; end if;
  d := regexp_replace(d, 'begin', 'begin begin if public.game_ai_is_admin(new.user_id) then return new; end if; exception when others then null; end;', 'i');
  execute d;
end $do$;
