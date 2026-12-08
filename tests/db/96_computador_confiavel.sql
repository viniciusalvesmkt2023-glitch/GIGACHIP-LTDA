-- Computador lembrado no 2FA (D65)
\set ON_ERROR_STOP on
begin;
do $$
declare s uuid;
begin
  insert into public.staff (email, name, role, password_hash) values ('confiavel@teste.local', 'Conf', 'owner', 'x') returning id into s;
  insert into public.staff_trusted_devices (staff_id, token_hash, expires_at)
  values (s, repeat('a', 64), now() + interval '30 days');
  begin
    insert into public.staff_trusted_devices (staff_id, token_hash, expires_at)
    values (s, repeat('b', 64), now() + interval '90 days');
    raise exception 'mais de 30 dias deveria falhar';
  exception when check_violation then null;
  end;
  begin
    insert into public.staff_trusted_devices (staff_id, token_hash, expires_at)
    values (s, 'curto', now() + interval '1 day');
    raise exception 'hash inválido deveria falhar';
  exception when check_violation then null;
  end;
  raise notice 'OK: computador confiável passou';
end $$;
rollback;
