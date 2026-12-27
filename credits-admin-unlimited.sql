create or replace function public.reserve_credits(p_user uuid, p_amount integer, p_idem text, p_app text default null::text)
returns json language plpgsql security definer set search_path to 'public' as $function$
declare rid bigint; need int; b record; take int;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'كمية غير صالحة'; end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  select id into rid from public.credit_reservations where idempotency_key = p_idem;
  if rid is not null then return json_build_object('reservation_id', rid, 'duplicate', true); end if;
  if not public.game_ai_is_admin(p_user) and public.credit_balance(p_user) < p_amount then raise exception 'رصيد التوليد غير كافٍ'; end if;
  insert into public.credit_reservations (user_id, amount, idempotency_key, app_id) values (p_user, p_amount, p_idem, p_app) returning id into rid;
  need := p_amount;
  for b in select g.id, public.bucket_remaining(g.id) as rem from public.credit_ledger g where g.kind = 'grant' and g.user_id = p_user and (g.expires_at is null or g.expires_at > now()) order by g.expires_at nulls last, g.id loop
    exit when need <= 0;
    if b.rem > 0 then
      take := least(b.rem, need);
      insert into public.credit_ledger (user_id, kind, amount, bucket_id, reservation_id) values (p_user, 'reserve', -take, b.id, rid);
      need := need - take;
    end if;
  end loop;
  return json_build_object('reservation_id', rid);
end $function$;

notify pgrst, 'reload schema';
