-- Teste pago que vira desconto (D96). A pessoa paga uma taxa pequena no Pix antes de o pedido chegar à equipe;
-- se contratar em até 7 dias depois do teste, a taxa sai da 1ª mensalidade.
-- Do CPF fica só o código (HMAC), para valer um teste por pessoa: o número vai para o Asaas e não é guardado aqui.
alter table public.free_trials drop constraint if exists free_trials_status_check;
alter table public.free_trials add constraint free_trials_status_check
  check (status in ('aguardando_pix', 'expirado', 'novo', 'em_teste', 'convertido', 'encerrado'));
alter table public.free_trials add column if not exists cpf_hash text;
alter table public.free_trials add column if not exists intencao text check (intencao in ('agora', 'mes', 'pesquisando'));
alter table public.free_trials add column if not exists fee_cents int check (fee_cents > 0);
-- vazio: teste sem taxa · devolver: a equipe não conseguiu liberar e o dono precisa estornar no Asaas
alter table public.free_trials add column if not exists fee_status text check (fee_status in ('pendente', 'pago', 'devolver', 'devolvido'));
alter table public.free_trials add column if not exists provider_payment_id text;
alter table public.free_trials add column if not exists invoice_url text;
alter table public.free_trials add column if not exists paid_at timestamptz;
-- a pessoa tocou no botão para chamar a equipe no WhatsApp depois de pagar
alter table public.free_trials add column if not exists called_at timestamptz;
-- pedido que recebeu o desconto da taxa
alter table public.free_trials add column if not exists credit_order_id uuid references public.orders (id) on delete set null;
alter table public.free_trials add column if not exists credit_applied_at timestamptz;
create unique index if not exists free_trials_payment_idx on public.free_trials (provider_payment_id) where provider_payment_id is not null;
create index if not exists free_trials_cpf_idx on public.free_trials (cpf_hash) where cpf_hash is not null;
create index if not exists free_trials_credit_idx on public.free_trials (credit_order_id) where credit_order_id is not null;
