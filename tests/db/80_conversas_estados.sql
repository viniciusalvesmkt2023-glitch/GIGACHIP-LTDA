-- Central de atendimento (migração 0020): estados silenciosa/nova/aberta/resolvida.
\set ON_ERROR_STOP on
begin;

insert into public.wa_contacts (id, wa_id, name) values ('42000000-0000-0000-0000-000000000001', '5585900000001', 'Estados');
insert into public.wa_conversations (id, contact_id) values ('43000000-0000-0000-0000-000000000001', '42000000-0000-0000-0000-000000000001');

do $$
begin
  -- conversa nova começa silenciosa (ninguém escreveu ainda)
  if (select status from public.wa_conversations where id = '43000000-0000-0000-0000-000000000001') <> 'silenciosa' then
    raise exception 'conversa nova deveria começar silenciosa';
  end if;
  update public.wa_conversations set status = 'nova' where id = '43000000-0000-0000-0000-000000000001';
  update public.wa_conversations set status = 'aberta' where id = '43000000-0000-0000-0000-000000000001';
  update public.wa_conversations set status = 'resolvida', resolved_at = now() where id = '43000000-0000-0000-0000-000000000001';
  begin
    update public.wa_conversations set status = 'arquivada' where id = '43000000-0000-0000-0000-000000000001';
    raise exception 'deveria recusar estado desconhecido';
  exception when check_violation then null;
  end;
end $$;

rollback;
\echo 'OK: estados das conversas passaram'
