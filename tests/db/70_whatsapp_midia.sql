-- WhatsApp (migração 0019): arquivo das mensagens e respostas rápidas.
\set ON_ERROR_STOP on
begin;

do $$
begin
  -- resposta rápida precisa de texto ou arquivo
  begin
    insert into public.wa_quick_replies (title, body) values ('Vazia', '   ');
    raise exception 'deveria recusar resposta sem texto e sem arquivo';
  exception when check_violation then null;
  end;
  -- arquivo pela metade (sem o tipo): recusado
  begin
    insert into public.wa_quick_replies (title, file_encrypted, file_size) values ('Meio arquivo', '\x01', 1);
    raise exception 'deveria recusar arquivo sem tipo';
  exception when check_violation then null;
  end;
  -- nome do botão grande demais: recusado
  begin
    insert into public.wa_quick_replies (title, body) values (repeat('x', 41), 'oi');
    raise exception 'deveria recusar nome com mais de 40 letras';
  exception when check_violation then null;
  end;
  insert into public.wa_quick_replies (title, body) values ('Boas-vindas', 'Olá {nome}!');
  insert into public.wa_quick_replies (title, file_mime, file_size, file_encrypted) values ('Tabela', 'application/pdf', 10, '\x01');
end $$;

rollback;
\echo 'OK: regras de arquivos e respostas rápidas passaram'
