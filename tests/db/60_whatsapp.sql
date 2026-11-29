-- WhatsApp oficial (migração 0018): uma conversa por contato; ids da Meta e chaves de envio únicos.
\set ON_ERROR_STOP on
begin;

insert into public.wa_contacts (id, wa_id, name) values ('40000000-0000-0000-0000-000000000001', '5585981290832', 'Teste');
insert into public.wa_conversations (id, contact_id) values ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001');
insert into public.wa_messages (conversation_id, direction, wa_message_id, status) values ('41000000-0000-0000-0000-000000000001', 'entrada', 'wamid.A', 'recebida');

do $$
begin
  begin
    insert into public.wa_conversations (contact_id) values ('40000000-0000-0000-0000-000000000001');
    raise exception 'deveria recusar 2 conversas para o mesmo contato';
  exception when unique_violation then null;
  end;
  begin
    insert into public.wa_messages (conversation_id, direction, wa_message_id) values ('41000000-0000-0000-0000-000000000001', 'entrada', 'wamid.A');
    raise exception 'deveria recusar o mesmo id da Meta 2 vezes';
  exception when unique_violation then null;
  end;
  begin
    insert into public.wa_messages (conversation_id, direction) values ('41000000-0000-0000-0000-000000000001', 'lado');
    raise exception 'deveria recusar direção desconhecida';
  exception when check_violation then null;
  end;
  begin
    update public.wa_conversations set unread_count = -1 where id = '41000000-0000-0000-0000-000000000001';
    raise exception 'deveria recusar não lidas negativo';
  exception when check_violation then null;
  end;
end $$;

-- o navegador (anon) não lê nada
set local role anon;
do $$ begin
  if exists (select 1 from public.wa_messages) then raise exception 'anon não deveria ver mensagens'; end if;
exception when insufficient_privilege then null;
end $$;
reset role;

rollback;
\echo 'OK: regras do WhatsApp passaram'
