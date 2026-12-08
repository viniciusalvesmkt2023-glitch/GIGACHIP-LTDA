-- Inadimplência: "Dar baixa" (D62). Tira o cliente das listas de bloquear/bloqueadas/desbloquear
-- (cancelou, pagou por fora, número vendido para outro, cobrança que não é de linha...).
-- As cobranças em atraso dele ficam como 'baixado' (somem das listas, dos contadores e do funil de
-- cobrança no WhatsApp). Novas cobranças desse cliente também entram como 'baixado' até alguém
-- clicar em "Desfazer baixa". Nada é alterado no Asaas.

alter table public.overdue_payments drop constraint if exists overdue_payments_status_check;
alter table public.overdue_payments add constraint overdue_payments_status_check
  check (status in ('em_aberto', 'pago', 'sem_atraso', 'baixado'));

create table if not exists public.overdue_dismissals (
  provider_customer_id  text primary key,
  customer_name         text not null,
  reason                text not null check (reason in ('cancelou', 'pagou_por_fora', 'numero_vendido', 'nao_e_linha', 'outro')),
  note                  text check (char_length(note) <= 300),
  total_cents           int not null default 0 check (total_cents >= 0),
  dismissed_by          uuid not null references public.staff (id),
  dismissed_at          timestamptz not null default now()
);
alter table public.overdue_dismissals enable row level security;
revoke all on public.overdue_dismissals from anon, authenticated;
