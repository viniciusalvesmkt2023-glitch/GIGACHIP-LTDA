-- Central de atendimento (D49), como no HoraBoa:
--   silenciosa  só nós escrevemos, a pessoa nunca respondeu
--   nova        a pessoa escreveu e falta aceitar (aba "Não lidas")
--   aberta      em atendimento (aba "Abertos")
--   resolvida   resolvida (volta para "nova" se a pessoa escrever de novo)
alter table public.wa_conversations drop constraint if exists wa_conversations_status_check;
alter table public.wa_conversations add constraint wa_conversations_status_check
  check (status in ('silenciosa', 'nova', 'aberta', 'resolvida'));
alter table public.wa_conversations alter column status set default 'silenciosa';
alter table public.wa_conversations add column if not exists resolved_at timestamptz;
create index if not exists wa_conversations_status_idx on public.wa_conversations (status, last_message_at desc nulls last);
