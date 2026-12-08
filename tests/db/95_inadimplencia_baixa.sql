-- Baixa da inadimplência (D62)
\set ON_ERROR_STOP on
begin;
do $$
declare s uuid;
begin
  insert into public.staff (email, name, role, password_hash) values ('baixa@teste.local', 'Baixa', 'owner', 'x') returning id into s;
  insert into public.overdue_payments (provider_payment_id, provider_customer_id, customer_name, value_cents, due_date, status)
  values ('pay_baixa_1', 'cus_baixa', 'Cliente Baixa', 14999, current_date - 10, 'baixado');
  insert into public.overdue_dismissals (provider_customer_id, customer_name, reason, dismissed_by) values ('cus_baixa', 'Cliente Baixa', 'cancelou', s);
  begin
    insert into public.overdue_dismissals (provider_customer_id, customer_name, reason, dismissed_by) values ('cus_x', 'X', 'qualquer', s);
    raise exception 'motivo inválido deveria falhar';
  exception when check_violation then null;
  end;
  begin
    update public.overdue_payments set status = 'outro' where provider_payment_id = 'pay_baixa_1';
    raise exception 'situação inválida deveria falhar';
  exception when check_violation then null;
  end;
  raise notice 'OK: baixa da inadimplência passou';
end $$;
rollback;
