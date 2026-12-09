-- Funis (migração 0021): cada pedido recebe cada passo 1 vez só; status conhecido.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'cliente-f@teste.local');
insert into public.customers (id, auth_user_id, full_name, cpf_encrypted, cpf_hash, cpf_last_digits, birth_date, email, phone_e164) values
  ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'Cliente F', '\x00', 'hash-f', '35', '1990-01-01', 'f@teste.local', '+5588999990009');
insert into public.orders (id, customer_id, plan_id, plan_snapshot, monthly_price_cents, sim_type, status)
select '20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', id, to_jsonb(p), monthly_price_cents, 'esim', 'aguardando_pagamento'
from public.plans p where slug = 'vivo-300gb';

do $$
declare oid uuid := '20000000-0000-0000-0000-0000000000f1';
begin
  insert into public.wa_funnel_sends (order_id, step_key, status) values (oid, 'pedido_pago', 'enviada');
  begin
    insert into public.wa_funnel_sends (order_id, step_key, status) values (oid, 'pedido_pago', 'enviada');
    raise exception 'deveria recusar o mesmo passo 2 vezes para o mesmo pedido';
  exception when unique_violation then null;
  end;
  begin
    insert into public.wa_funnel_sends (order_id, step_key, status) values (oid, 'ativacao_10min', 'talvez');
    raise exception 'deveria recusar status desconhecido';
  exception when check_violation then null;
  end;
  begin
    update public.wa_funnel_sends set clicks = -1 where order_id = oid;
    raise exception 'deveria recusar cliques negativos';
  exception when check_violation then null;
  end;
  -- QR code do eSIM (0022): só PNG/JPG, um por pedido
  insert into public.esim_qr_codes (order_id, file_encrypted, mime) values (oid, '\x01', 'image/png');
  begin
    insert into public.esim_qr_codes (order_id, file_encrypted, mime) values (oid, '\x01', 'image/png');
    raise exception 'deveria recusar 2 QR codes para o mesmo pedido';
  exception when unique_violation then null;
  end;
  begin
    update public.esim_qr_codes set mime = 'text/plain' where order_id = oid;
    raise exception 'deveria recusar QR que não é PDF nem imagem';
  exception when check_violation then null;
  end;
  -- Descontos (0023): um por tipo e pedido; percentual dentro do limite
  insert into public.order_discounts (order_id, kind, percent, valid_until) values (oid, 'cupom_pix', 10, now() + interval '24 hours');
  begin
    insert into public.order_discounts (order_id, kind, percent, valid_until) values (oid, 'cupom_pix', 10, now());
    raise exception 'deveria recusar 2 cupons iguais no mesmo pedido';
  exception when unique_violation then null;
  end;
  begin
    insert into public.order_discounts (order_id, kind, percent, valid_until) values (oid, 'cupom_refazer', 0, now());
    raise exception 'deveria recusar desconto de 0%%';
  exception when check_violation then null;
  end;
  -- Indicação (0024): ninguém indica a si mesmo; código só com letras minúsculas/números
  begin
    update public.orders set referred_by = customer_id where id = oid;
    raise exception 'deveria recusar a pessoa indicando ela mesma';
  exception when check_violation then null;
  end;
  begin
    insert into public.referral_codes (customer_id, code) values ('10000000-0000-0000-0000-0000000000f1', 'Ana 7');
    raise exception 'deveria recusar código fora do formato';
  exception when check_violation then null;
  end;
  insert into public.referral_codes (customer_id, code) values ('10000000-0000-0000-0000-0000000000f1', 'clientef1');
  insert into public.referral_rewards (referrer_id, referred_order_id, amount_cents, available_at) values ('10000000-0000-0000-0000-0000000000f1', oid, 5000, now());
  begin
    insert into public.referral_rewards (referrer_id, referred_order_id, amount_cents, available_at) values ('10000000-0000-0000-0000-0000000000f1', oid, 5000, now());
    raise exception 'deveria recusar 2 recompensas pela mesma indicação';
  exception when unique_violation then null;
  end;
  -- Inadimplência (0025): cada aviso 1 vez por fatura
  insert into public.wa_overdue_sends (ref, step_key, status) values ('pay_teste', 'inad_1d', 'enviada');
  begin
    insert into public.wa_overdue_sends (ref, step_key, status) values ('pay_teste', 'inad_1d', 'enviada');
    raise exception 'deveria recusar o mesmo aviso 2 vezes para a mesma fatura';
  exception when unique_violation then null;
  end;
  insert into public.wa_overdue_sends (ref, step_key, status) values ('pay_teste', 'inad_3d', 'pulada');
end $$;

insert into public.wa_funnel_steps (key, enabled, enabled_at) values ('pedido_pago', true, now());

rollback;
\echo 'OK: regras dos funis passaram'
