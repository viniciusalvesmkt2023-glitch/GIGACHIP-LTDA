-- Descontos dos funis (D53): cupom de 10% na 1ª mensalidade do PIX não pago (e, depois, indicação e
-- inadimplência). O desconto vai por LINK (sem código para digitar) e muda só a cobrança em aberto no Asaas.
create table if not exists public.order_discounts (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders (id) on delete cascade,
  kind              text not null check (kind in ('cupom_pix', 'cupom_refazer', 'indicacao', 'inadimplencia')),
  percent           int not null check (percent between 1 and 100),
  offered_at        timestamptz not null default now(),
  valid_until       timestamptz not null,
  -- aplicado quando o cliente tocou no botão (valor trocado no Asaas)
  applied_at        timestamptz,
  original_cents    int check (original_cents > 0),
  discounted_cents  int check (discounted_cents > 0),
  -- passou da validade sem pagar: o valor voltou ao normal
  reverted_at       timestamptz,
  unique (order_id, kind)
);
alter table public.order_discounts enable row level security;
revoke all on public.order_discounts from anon, authenticated;
