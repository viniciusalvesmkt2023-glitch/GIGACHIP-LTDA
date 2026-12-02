-- Funil 6 · Inadimplência (D55): avisos por FATURA vencida (a mesma pessoa pode atrasar vários meses).
create table if not exists public.wa_overdue_sends (
  -- cobrança vencida no Asaas (ou "block:<id>" no aviso de linha bloqueada)
  ref               text not null,
  step_key          text not null,
  customer_id       uuid references public.customers (id) on delete cascade,
  status            text not null check (status in ('enviada', 'pulada', 'falhou')),
  reason            text,
  message_id        uuid references public.wa_messages (id) on delete set null,
  link_token_hash   text unique,
  clicks            int not null default 0 check (clicks >= 0),
  clicked_at        timestamptz,
  -- desconto de 20% do último dia (aplicado no toque, vale até o fim do dia)
  discount_until    timestamptz,
  discount_applied_at timestamptz,
  original_cents    int check (original_cents > 0),
  discounted_cents  int check (discounted_cents > 0),
  discount_reverted_at timestamptz,
  created_at        timestamptz not null default now(),
  primary key (ref, step_key)
);
create index if not exists wa_overdue_sends_step_idx on public.wa_overdue_sends (step_key, created_at desc);
alter table public.wa_overdue_sends enable row level security;
revoke all on public.wa_overdue_sends from anon, authenticated;
