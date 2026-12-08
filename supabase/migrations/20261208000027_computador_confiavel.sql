-- "Lembrar este computador por 30 dias" no 2FA do painel (D65).
-- Depois de digitar o código do autenticador, o navegador recebe um cookie próprio (httpOnly).
-- Nos próximos 30 dias, quem entrar com e-mail + SENHA certos nesse navegador não precisa do
-- código de novo. A senha continua sempre obrigatória. Só o hash do token fica no banco.
-- Trocar a senha ou desativar a pessoa invalida todos os computadores lembrados dela.

create table if not exists public.staff_trusted_devices (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references public.staff (id) on delete cascade,
  token_hash    text not null unique check (char_length(token_hash) = 64),
  ip            text,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '31 days')
);
create index if not exists staff_trusted_devices_staff_idx on public.staff_trusted_devices (staff_id);
alter table public.staff_trusted_devices enable row level security;
revoke all on public.staff_trusted_devices from anon, authenticated;
