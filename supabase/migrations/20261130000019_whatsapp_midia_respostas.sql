-- WhatsApp oficial (D48): fotos, áudios, vídeos e documentos nas conversas + respostas rápidas.
-- Os arquivos ficam CIFRADOS no banco (como os prints do formulário). Só o servidor acessa.

-- Arquivo de uma mensagem (recebido do cliente ou enviado pela equipe)
create table public.wa_media (
  message_id         uuid primary key references public.wa_messages (id) on delete cascade,
  mime_type          text not null,
  size_bytes         int not null check (size_bytes > 0),
  filename           text,
  sha256             text not null,
  content_encrypted  bytea not null,
  created_at         timestamptz not null default now()
);

-- Mensagens recebidas com arquivo: o sistema baixa da Meta logo depois do aviso (os links da
-- Meta vencem). media->>'download' = pendente | ok | erro | grande
create index wa_messages_media_pendente_idx on public.wa_messages (created_at)
  where direction = 'entrada' and media->>'download' = 'pendente';

-- Respostas rápidas (ficam acima da caixa de escrever). Texto e/ou um arquivo.
create table public.wa_quick_replies (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (btrim(title) <> '' and char_length(title) <= 40),
  body               text check (body is null or char_length(body) <= 4096),
  file_mime          text,
  file_name          text,
  file_size          int,
  file_encrypted     bytea,
  sort_order         int not null default 0,
  created_by         uuid references public.staff (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint wa_quick_replies_tem_conteudo check (nullif(btrim(coalesce(body, '')), '') is not null or file_encrypted is not null),
  constraint wa_quick_replies_arquivo_coerente check ((file_encrypted is null) = (file_mime is null) and (file_encrypted is null) = (file_size is null))
);
create trigger wa_quick_replies_updated_at before update on public.wa_quick_replies
  for each row execute function public.gc_set_updated_at();
create index wa_quick_replies_ordem_idx on public.wa_quick_replies (sort_order, created_at);

alter table public.wa_media         enable row level security;
alter table public.wa_quick_replies enable row level security;
revoke all on public.wa_media, public.wa_quick_replies from anon, authenticated;
