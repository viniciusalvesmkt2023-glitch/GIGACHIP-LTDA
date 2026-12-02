-- Funil 5 · Indicação (D54): link pessoal por cliente; quem indicou ganha 20% na fatura em aberto
-- quando a linha do amigo é ATIVADA. O amigo paga o valor cheio.
create table if not exists public.referral_codes (
  customer_id  uuid primary key references public.customers (id) on delete cascade,
  code         text not null unique check (code ~ '^[a-z0-9]{4,20}$'),
  created_at   timestamptz not null default now()
);

alter table public.orders add column if not exists referred_by uuid references public.customers (id);
alter table public.orders add column if not exists referred_via text check (referred_via in ('link', 'manual'));
alter table public.orders drop constraint if exists orders_indicacao_nao_propria;
alter table public.orders add constraint orders_indicacao_nao_propria check (referred_by is distinct from customer_id);

create table if not exists public.referral_rewards (
  id                   uuid primary key default gen_random_uuid(),
  referrer_id          uuid not null references public.customers (id) on delete cascade,
  referred_order_id    uuid not null unique references public.orders (id) on delete cascade,
  percent              int not null default 20 check (percent between 1 and 100),
  -- pendente: esperando uma fatura em aberto de quem indicou · aplicado: valor trocado no Asaas
  status               text not null default 'pendente' check (status in ('pendente', 'aplicado')),
  provider_payment_id  text unique,
  original_cents       int check (original_cents > 0),
  discounted_cents     int check (discounted_cents > 0),
  created_at           timestamptz not null default now(),
  applied_at           timestamptz
);
create index if not exists referral_rewards_pendentes_idx on public.referral_rewards (status, created_at) where status = 'pendente';

alter table public.referral_codes enable row level security;
alter table public.referral_rewards enable row level security;
revoke all on public.referral_codes, public.referral_rewards from anon, authenticated;
