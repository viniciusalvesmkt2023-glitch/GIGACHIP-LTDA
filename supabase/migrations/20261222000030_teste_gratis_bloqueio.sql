-- Teste grátis: um por pessoa (D79). Além de WhatsApp e e-mail, guarda a "impressão digital"
-- (HMAC) do EID/IMEI do celular ou do ICCID do chip lidos da imagem — nunca o número em si —
-- para bloquear quem pede de novo com outro WhatsApp ou e-mail.
alter table public.free_trials add column if not exists eid_hash text;
alter table public.free_trials add column if not exists imei_hashes text[] not null default '{}';
alter table public.free_trials add column if not exists iccid_hash text;
create index if not exists free_trials_email_idx on public.free_trials (email);
create index if not exists free_trials_eid_idx on public.free_trials (eid_hash) where eid_hash is not null;
create index if not exists free_trials_iccid_idx on public.free_trials (iccid_hash) where iccid_hash is not null;
create index if not exists free_trials_imei_idx on public.free_trials using gin (imei_hashes);
create index if not exists free_trial_images_sha_idx on public.free_trial_images (sha256);
