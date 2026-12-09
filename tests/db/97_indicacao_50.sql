-- Indicação R$ 50 (D72): saldo e resgates
\set ON_ERROR_STOP on
begin;
insert into public.customers (id, full_name, cpf_encrypted, cpf_hash, cpf_last_digits, birth_date, email, phone_e164) values
  ('10000000-0000-0000-0000-0000000000a7', 'Amigo Indicado', '\x00', 'hash-a7', '11', '1991-01-01', 'a7@teste.local', '+5588999990077');
insert into public.orders (id, customer_id, plan_id, plan_snapshot, monthly_price_cents, sim_type, status)
select '20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7', id, to_jsonb(p), monthly_price_cents, 'esim', 'aguardando_pagamento'
from public.plans p where slug = 'vivo-300gb';
do $$
declare c uuid; amigo uuid; o uuid; r uuid;
begin
  insert into public.customers (full_name, email, phone_e164, birth_date, cpf_encrypted, cpf_hash, cpf_last_digits)
  values ('Quem Indica', 'indica@teste.local', '+5511999990001', '1990-01-01', '\x00', repeat('f', 64), '01') returning id into c;
  o := '20000000-0000-0000-0000-0000000000a7';
  -- recompensa nova precisa de valor e data
  begin
    insert into public.referral_rewards (referrer_id, referred_order_id, status) values (c, o, 'aguardando');
    raise exception 'recompensa sem valor deveria falhar';
  exception when check_violation then null;
  end;
  insert into public.referral_rewards (referrer_id, referred_order_id, status, amount_cents, available_at)
  values (c, o, 'aguardando', 5000, now() + interval '7 days') returning id into r;
  if public.gc_referral_balance(c) <> 0 then raise exception 'aguardando não conta no saldo'; end if;
  begin
    insert into public.referral_redemptions (customer_id, kind, amount_cents) values (c, 'desconto', 5000);
    raise exception 'resgate sem saldo deveria falhar';
  exception when check_violation then null;
  end;
  update public.referral_rewards set status = 'disponivel', released_at = now() where id = r;
  if public.gc_referral_balance(c) <> 5000 then raise exception 'saldo deveria ser 5000'; end if;
  begin
    insert into public.referral_redemptions (customer_id, kind, amount_cents) values (c, 'pix', 5000);
    raise exception 'pix sem chave deveria falhar';
  exception when check_violation then null;
  end;
  insert into public.referral_redemptions (customer_id, kind, amount_cents) values (c, 'desconto', 3000);
  if public.gc_referral_balance(c) <> 2000 then raise exception 'saldo deveria ser 2000'; end if;
  begin
    insert into public.referral_redemptions (customer_id, kind, amount_cents, pix_key_type, pix_key_encrypted)
    values (c, 'pix', 2500, 'email', '\x01');
    raise exception 'resgatar mais que o saldo deveria falhar';
  exception when check_violation then null;
  end;
  insert into public.referral_redemptions (customer_id, kind, amount_cents, pix_key_type, pix_key_encrypted)
  values (c, 'pix', 2000, 'email', '\x01');
  if public.gc_referral_balance(c) <> 0 then raise exception 'saldo deveria zerar'; end if;
  update public.referral_redemptions set status = 'cancelado' where customer_id = c and kind = 'pix';
  if public.gc_referral_balance(c) <> 2000 then raise exception 'cancelar devolve o saldo'; end if;
  raise notice 'OK: indicação R$ 50 passou';
end $$;
rollback;
