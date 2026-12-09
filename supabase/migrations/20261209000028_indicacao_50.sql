-- Indicação nova (D72): cada amigo que ativa a linha pelo link vale R$ 50 para quem indicou,
-- liberados 7 dias depois da ativação. O cliente escolhe usar como desconto na mensalidade ou
-- receber por Pix (o dono paga o Pix na mão e marca "Paguei"). O amigo paga o valor cheio.

-- Recompensas: agora em reais, com data em que ficam liberadas.
alter table public.referral_rewards add column if not exists amount_cents int check (amount_cents is null or amount_cents > 0);
alter table public.referral_rewards add column if not exists available_at timestamptz;
alter table public.referral_rewards add column if not exists released_at timestamptz;
alter table public.referral_rewards alter column percent drop not null;
alter table public.referral_rewards alter column percent drop default;
alter table public.referral_rewards drop constraint if exists referral_rewards_status_check;
alter table public.referral_rewards alter column status set default 'aguardando';
alter table public.referral_rewards add constraint referral_rewards_status_check check (
  status in ('aguardando', 'disponivel', 'cancelada', 'pendente', 'aplicado')
);
-- Recompensa nova tem valor e data de liberação; as antigas (20%) ficam como estavam
alter table public.referral_rewards drop constraint if exists referral_rewards_valor_check;
alter table public.referral_rewards add constraint referral_rewards_valor_check check (
  status in ('pendente', 'aplicado') or (amount_cents is not null and available_at is not null)
);
-- 20% que ainda não tinham entrado em fatura viram R$ 50 liberados (ninguém perde o que ganhou)
update public.referral_rewards
   set status = 'disponivel', amount_cents = 5000, available_at = now(), released_at = now()
 where status = 'pendente';
create index if not exists referral_rewards_aguardando_idx on public.referral_rewards (available_at) where status = 'aguardando';

-- Resgates: desconto na mensalidade ou Pix.
create table if not exists public.referral_redemptions (
  id                   uuid primary key default gen_random_uuid(),
  customer_id          uuid not null references public.customers (id) on delete cascade,
  kind                 text not null check (kind in ('desconto', 'pix')),
  amount_cents         int not null check (amount_cents > 0),
  -- pedido: esperando (fatura em aberto / Pix do dono) · aplicado: desconto na fatura · pago: Pix feito
  status               text not null default 'pedido' check (status in ('pedido', 'aplicado', 'pago', 'cancelado')),
  pix_key_type         text check (pix_key_type in ('cpf', 'celular', 'email', 'aleatoria')),
  pix_key_encrypted    bytea,
  provider_payment_id  text unique,
  original_cents       int check (original_cents > 0),
  discounted_cents     int check (discounted_cents > 0),
  done_by              uuid references public.staff (id),
  note                 text check (note is null or char_length(note) <= 300),
  created_at           timestamptz not null default now(),
  done_at              timestamptz,
  constraint referral_redemptions_pix_check check (kind <> 'pix' or (pix_key_type is not null and pix_key_encrypted is not null))
);
create index if not exists referral_redemptions_cliente_idx on public.referral_redemptions (customer_id, created_at desc);
create index if not exists referral_redemptions_abertos_idx on public.referral_redemptions (kind, created_at) where status = 'pedido';
alter table public.referral_redemptions enable row level security;
revoke all on public.referral_redemptions from anon, authenticated;

-- Saldo de indicação de um cliente: liberado menos o que já foi resgatado (ou está pedido).
create or replace function public.gc_referral_balance(p_customer uuid) returns int
language sql stable as $$
  select coalesce((select sum(amount_cents) from public.referral_rewards
                    where referrer_id = p_customer and status = 'disponivel'), 0)::int
       - coalesce((select sum(amount_cents) from public.referral_redemptions
                    where customer_id = p_customer and status <> 'cancelado'), 0)::int
$$;

-- Ninguém resgata mais do que tem (mesmo com dois pedidos ao mesmo tempo).
create or replace function public.gc_referral_redemption_guard() returns trigger
language plpgsql as $$
begin
  if new.status = 'cancelado' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('gc_resgate:' || new.customer_id::text));
  if tg_op = 'UPDATE' and old.status <> 'cancelado' then
    -- só pode diminuir o valor (ex.: a fatura era menor que o saldo)
    if new.amount_cents > old.amount_cents then
      raise exception 'resgate não pode aumentar' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if public.gc_referral_balance(new.customer_id) < new.amount_cents then
    raise exception 'saldo de indicação insuficiente' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists gc_referral_redemption_guard on public.referral_redemptions;
create trigger gc_referral_redemption_guard before insert or update on public.referral_redemptions
  for each row execute function public.gc_referral_redemption_guard();
