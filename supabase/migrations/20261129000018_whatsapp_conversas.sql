-- WhatsApp pela API oficial da Meta (D47) — etapa 1: Caixa de conversas no painel.
-- Só o servidor acessa (RLS ligado, sem políticas; anon/authenticated sem permissão).

create table public.wa_contacts (
  id            uuid primary key default gen_random_uuid(),
  wa_id         text not null unique,          -- número no formato da Meta (só dígitos, com 55)
  name          text,                          -- nome do perfil do WhatsApp
  customer_id   uuid references public.customers (id) on delete set null,
  opted_out_at  timestamptz,                   -- pediu para não receber mais mensagens ("SAIR")
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger wa_contacts_updated_at before update on public.wa_contacts
  for each row execute function public.gc_set_updated_at();
create index wa_contacts_customer_idx on public.wa_contacts (customer_id);

create table public.wa_conversations (
  id                    uuid primary key default gen_random_uuid(),
  contact_id            uuid not null unique references public.wa_contacts (id) on delete cascade,
  status                text not null default 'aberta' check (status in ('aberta', 'resolvida')),
  last_message_at       timestamptz,
  last_inbound_at       timestamptz,
  window_expires_at     timestamptz,           -- janela de 24 h: até quando dá para escrever livre
  unread_count          int not null default 0 check (unread_count >= 0),
  last_message_preview  text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger wa_conversations_updated_at before update on public.wa_conversations
  for each row execute function public.gc_set_updated_at();
create index wa_conversations_recent_idx on public.wa_conversations (last_message_at desc nulls last);

create table public.wa_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.wa_conversations (id) on delete cascade,
  direction        text not null check (direction in ('entrada', 'saida')),
  wa_message_id    text unique,                -- id da Meta (idempotência dos avisos)
  type             text not null default 'text',
  text_body        text,
  template_name    text,
  media            jsonb not null default '{}'::jsonb,
  status           text not null default 'pendente'
                   check (status in ('pendente', 'enviada', 'entregue', 'lida', 'falhou', 'recebida')),
  error            text,
  sent_by          uuid references public.staff (id),
  dedupe_key       text unique,                -- evita envio duplicado (funis e cliques repetidos)
  wa_timestamp     timestamptz,
  created_at       timestamptz not null default now()
);
create index wa_messages_conversation_idx on public.wa_messages (conversation_id, created_at);

alter table public.wa_contacts      enable row level security;
alter table public.wa_conversations enable row level security;
alter table public.wa_messages      enable row level security;
revoke all on public.wa_contacts, public.wa_conversations, public.wa_messages from anon, authenticated;
