-- Funil 4 · Linha ativa (D52): QR code do eSIM enviado pelo painel e o "Instalei" do cliente.
create table if not exists public.esim_qr_codes (
  order_id        uuid primary key references public.orders (id) on delete cascade,
  -- PDF da Vivo com o QR (ou imagem), cifrado na aplicação; apagado 30 dias depois de entregue
  file_encrypted  bytea,
  mime            text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
  uploaded_by     uuid references public.staff (id),
  uploaded_at     timestamptz not null default now(),
  -- QR entregue no WhatsApp do cliente (fora da janela de 24 h espera ele tocar em "Receber QR code")
  delivered_at    timestamptz,
  -- cliente tocou em "Instalei" (dispara a mensagem de linha ativa)
  installed_at    timestamptz
);
alter table public.esim_qr_codes enable row level security;
revoke all on public.esim_qr_codes from anon, authenticated;
