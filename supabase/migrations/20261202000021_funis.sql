-- Funis automáticos no WhatsApp (D50/D51): passos ligados/desligados e cada envio feito (ou pulado).
-- O texto de cada passo fica no código (lib/domain/funis.ts) e vira modelo aprovado pela Meta.

create table if not exists public.wa_funnel_steps (
  key         text primary key,
  enabled     boolean not null default false,
  -- só entram no passo os pedidos cujo evento (pagou, contrato enviado...) aconteceu depois de ligar
  enabled_at  timestamptz,
  updated_by  uuid references public.staff (id),
  updated_at  timestamptz not null default now()
);

create table if not exists public.wa_funnel_sends (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  step_key         text not null,
  status           text not null check (status in ('enviada', 'pulada', 'falhou')),
  reason           text,
  template_name    text,
  message_id       uuid references public.wa_messages (id) on delete set null,
  -- link rastreado do botão (/f/<token>): só o hash fica guardado
  link_token_hash  text unique,
  clicks           int not null default 0 check (clicks >= 0),
  clicked_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (order_id, step_key)
);
create index if not exists wa_funnel_sends_step_idx on public.wa_funnel_sends (step_key, created_at desc);

-- Etiqueta na Conversas ("Funil · Pagamento confirmado")
alter table public.wa_messages add column if not exists funnel_step text;

-- Link do botão do WhatsApp abre o formulário do pedido (como o link do e-mail)
alter table public.order_access_tokens drop constraint if exists order_access_tokens_created_via_check;
alter table public.order_access_tokens
  add constraint order_access_tokens_created_via_check check (created_via in ('checkout', 'email', 'd4sign', 'whatsapp'));

alter table public.wa_funnel_steps enable row level security;
alter table public.wa_funnel_sends enable row level security;
revoke all on public.wa_funnel_steps, public.wa_funnel_sends from anon, authenticated;
