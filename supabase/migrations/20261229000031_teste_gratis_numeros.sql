-- Teste grátis (D92): guarda, cifrados na aplicação, os números lidos do print/foto (EID, IMEI e
-- ICCID), para a equipe copiar no painel em vez de digitar olhando a imagem. São apagados quando o
-- teste é encerrado. allow_retry: a foto veio errada e a equipe liberou um novo pedido.
alter table public.free_trials add column if not exists eid_encrypted bytea;
alter table public.free_trials add column if not exists imeis_encrypted bytea;
alter table public.free_trials add column if not exists iccid_encrypted bytea;
alter table public.free_trials add column if not exists allow_retry boolean not null default false;
