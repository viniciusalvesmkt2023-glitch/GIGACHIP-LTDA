-- Teste grátis de 24 horas (D78): a pessoa pede pelo site (nome, WhatsApp, e-mail, eSIM ou chip
-- físico) e manda o print do *#06# (eSIM) ou a foto do verso do chip. A equipe libera a linha à mão
-- na Vivo, acompanha as 24 horas no painel e registra se virou cliente.

create table if not exists public.free_trials (
  id            uuid primary key default gen_random_uuid(),
  numero        bigint generated always as identity,
  full_name     text not null check (char_length(full_name) between 3 and 120),
  phone_e164    text not null check (phone_e164 ~ '^\+55[0-9]{10,11}$'),
  email         text not null check (char_length(email) between 5 and 200),
  sim_type      text not null check (sim_type in ('esim', 'physical')),
  plan_slug     text check (plan_slug is null or plan_slug ~ '^[a-z0-9-]{1,60}$'),
  -- novo: esperando a equipe · em_teste: linha liberada (24 h) · convertido: contratou · encerrado: não contratou
  status        text not null default 'novo' check (status in ('novo', 'em_teste', 'convertido', 'encerrado')),
  test_msisdn   text check (test_msisdn is null or test_msisdn ~ '^[0-9]{10,13}$'),
  started_at    timestamptz,
  ends_at       timestamptz,
  closed_at     timestamptz,
  note          text check (note is null or char_length(note) <= 500),
  handled_by    uuid references public.staff (id),
  ip_hash       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists free_trials_status_idx on public.free_trials (status, created_at desc);
create index if not exists free_trials_phone_idx on public.free_trials (phone_e164);
create index if not exists free_trials_ip_idx on public.free_trials (ip_hash, created_at);

-- Print do *#06# (mostra EID/IMEI) ou foto do verso do chip (ICCID): dado sensível, cifrado na aplicação
create table if not exists public.free_trial_images (
  trial_id           uuid primary key references public.free_trials (id) on delete cascade,
  mime_type          text not null,
  size_bytes         int not null check (size_bytes > 0),
  sha256             text not null,
  content_encrypted  bytea not null,
  delete_after       timestamptz not null default now() + interval '90 days',
  created_at         timestamptz not null default now()
);

drop trigger if exists free_trials_updated_at on public.free_trials;
create trigger free_trials_updated_at before update on public.free_trials
  for each row execute function public.gc_set_updated_at();

alter table public.free_trials enable row level security;
alter table public.free_trial_images enable row level security;
revoke all on public.free_trials, public.free_trial_images from anon, authenticated;
