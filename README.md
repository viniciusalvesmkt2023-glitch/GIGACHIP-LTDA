# GIGACHIP — Plataforma de Vendas e Ativação de Linhas

Plataforma própria para vender planos de telefonia móvel (parceria comercial Vivo) pela internet,
automatizar cadastro, pagamento, validação de identidade, contrato eletrônico e coleta de dados do
aparelho, deixando para a equipe apenas a **ativação manual** no canal autorizado e o tratamento
de exceções.

> Status: **Fase 2 (site, contratação e pagamento)** implementada e testada localmente. Nada aqui deve ir para produção antes de resolver as
> perguntas bloqueantes em [`docs/00-perguntas-em-aberto.md`](docs/00-perguntas-em-aberto.md).

## Desenvolvimento

Requisitos: Node 22, Postgres 16 local (para os testes de banco).

```bash
npm install
cp .env.example .env.local   # preencha (para testes locais: banco local + Asaas falso)
npm run dev:asaas-mock       # Asaas falso em http://127.0.0.1:4010/v3 (opcional)
npm run dev                  # site em http://localhost:3000
npm test             # regras de negócio (validadores, estados, multa)
npm run db:check     # aplica as migrações num Postgres temporário e testa as regras do banco
npm run lint && npm run typecheck && npm run build
```

Estrutura:

| Pasta | Conteúdo |
|-------|----------|
| `app/` | Páginas (Next.js App Router) |
| `lib/domain/` | Regras de negócio puras e testadas |
| `supabase/migrations/` | Schema do banco (SQL versionado), RLS e regras automáticas |
| `supabase/seed.sql` | Planos iniciais |
| `tests/unit/`, `tests/db/` | Testes |
| `docs/` | Arquitetura, decisões e contrato |

Segredos: copie `.env.example` para `.env.local`. **Nunca** faça commit de chaves.

## Métricas para o widget (`/api/metricas`)

Números do dia para o widget de área de trabalho do dono (consultado a cada 1–2 minutos). Só
leitura, só números (nenhum nome, telefone, CPF ou id) e os mesmos critérios da Visão geral do painel.

- Configure `METRICS_TOKEN` na Vercel (24+ caracteres; gere com `openssl rand -hex 32`). Sem ele: `503 {"erro":"nao_configurado"}`.
- Token só no cabeçalho `Authorization: Bearer …` (nunca na URL). Errado ou ausente: `401 {"erro":"nao_autorizado"}`.
- Resposta (versão 1, `Cache-Control: no-store`): `dia` (horário de Brasília); `vendas` (novas vendas, receita,
  receita por hora de hoje e de ontem, receita de ontem até a mesma hora); `metricas` (pedidos para ativar e a
  maior espera, ativadas hoje, inadimplentes e valor em aberto, conversas sem resposta e os 5 mais antigos da
  fila de ativação, só com tempo de espera e situação; `conversas_espera_max_min` = minutos desde a última mensagem
  do cliente na conversa sem resposta mais antiga, `null` sem nenhuma); `links` (caminhos relativos das telas do
  painel para o widget abrir: `ativar`, `conversas`, `inadimplentes`, `vendas`).
- `?historico=1` (único parâmetro aceito na URL) acrescenta `serie_diaria`: os últimos 62 dias até hoje (horário de
  Brasília, do mais antigo ao mais novo, dia sem movimento = 0) com `dia`, `vendas`, `receita_cents` e `ativadas`,
  pelos mesmos critérios dos números de hoje. Sem o parâmetro, essas consultas nem rodam.

```bash
curl -H "Authorization: Bearer $METRICS_TOKEN" https://SEU-DOMINIO/api/metricas
curl -H "Authorization: Bearer $METRICS_TOKEN" "https://SEU-DOMINIO/api/metricas?historico=1"
```

## Central de avisos no celular e no relógio (ntfy)

A cada 2 minutos (Vercel Cron em `/api/cron/avisos`, separado das rotinas) o sistema lê os números do
GigaChip (direto no banco) e, se configurados, do HoraBoa e do Publizo (`GET <URL>/api/metricas`, mesmo
contrato acima), compara com a verificação anterior (`app_settings` → `avisos_estado`, sem migração) e
publica no [ntfy](https://ntfy.sh). Só números do negócio: nenhum nome, telefone, CPF ou id de cliente.

| Aviso | Quando | Prioridade |
|-------|--------|------------|
| 💰 Nova venda | a quantidade de vendas do dia subiu (`R$ <valor> · hoje R$ <total> em N vendas`) | normal |
| ⚠️ Linha esperando ativação | GigaChip, espera ≥ `AVISOS_ATIVACAO_MIN` (120 min) | alta |
| ⚠️ Conversa sem resposta | GigaChip ou HoraBoa, espera ≥ `AVISOS_CONVERSA_MIN` (30 min) | alta |
| ⚠️ Postagens falhando | Publizo, falhas hoje ≥ `AVISOS_POSTAGENS_FALHAS` (10) | alta |
| ⚠️ Não está respondendo / ✅ voltou | `AVISOS_FALHAS_SEGUIDAS` (3) verificações seguidas sem resposta / respondeu de novo | alta / normal |
| 🎯 Meta do dia batida | receita de hoje somando os negócios chega em `AVISOS_META_DIARIA_CENTS` (uma vez por dia) | normal |
| 📊 Resumo do dia | a partir das 23h (Brasília), uma vez por dia: receita e vendas de cada um e comparação com ontem | baixa |

Cada alerta avisa **uma vez**; só avisa de novo depois de normalizar e voltar a acontecer. Na primeira
verificação o sistema só guarda os números (não manda nada). Se o ntfy estiver fora, os avisos ficam
guardados e são tentados de novo por até 30 min.

**Como ligar**
1. Gere um nome de tópico longo e aleatório: `echo gc-$(openssl rand -hex 12)`. No ntfy.sh **qualquer
   pessoa que souber o nome lê os avisos**, por isso não use um nome fácil e não compartilhe.
2. Na Vercel, cadastre `NTFY_TOPIC` com esse nome (e, se quiser, `AVISOS_LINK`, `AVISOS_META_DIARIA_CENTS`
   e os limites — veja `.env.example`). Para os outros negócios: `HORABOA_METRICS_URL` +
   `HORABOA_METRICS_TOKEN` e `PUBLIZO_METRICS_URL` + `PUBLIZO_METRICS_TOKEN` (o `METRICS_TOKEN` de cada um).
   Servidor próprio do ntfy: `NTFY_SERVER` (e `NTFY_TOKEN`, se ele exigir login).
3. No celular (Android): instale o app **ntfy** (Play Store), toque em **+** e assine o mesmo tópico
   (servidor ntfy.sh). Nas configurações do app, deixe as notificações liberadas e, se quiser, desligue a
   otimização de bateria para o ntfy (os avisos chegam na hora).
4. No Galaxy Watch: app **Galaxy Wearable** no celular → **Notificações do relógio** → ative o **ntfy**. Os
   avisos do celular passam a aparecer no relógio.

Teste rápido: `curl -H "Authorization: Bearer $CRON_SECRET" https://SEU-DOMINIO/api/cron/avisos`
(responde o que foi lido e quantos avisos saíram; `{"ligado":false}` sem `NTFY_TOPIC`).

## Documentação

| # | Documento | Conteúdo |
|---|-----------|----------|
| 00 | [Perguntas em aberto](docs/00-perguntas-em-aberto.md) | O que precisa ser confirmado com Vivo, D4Sign, Asaas, advogado etc. antes de codar |
| 01 | [Análise estratégica](docs/01-analise-estrategica.md) | Problemas da ideia, melhorias, jornada do cliente, manual × automático, riscos |
| 02 | [Integrações](docs/02-integracoes.md) | Asaas, D4Sign, verificação de identidade, e-mail, WhatsApp, OCR — o que é confirmado e o que falta testar |
| 03 | [Arquitetura](docs/03-arquitetura.md) | Avaliação das ferramentas, stack recomendada, segurança e LGPD |
| 04 | [Modelo de dados](docs/04-modelo-de-dados.md) | Tabelas, relacionamentos e regras de acesso |
| 05 | [Estados do pedido](docs/05-estados-do-pedido.md) | Máquina de estados e regras de transição |
| 06 | [Plano do MVP](docs/06-plano-mvp.md) | Escopo do MVP, fases, testes e critérios para ir a produção |
| 07 | [Registro de decisões](docs/07-decisoes.md) | Decisões dos sócios — **prevalece sobre os demais documentos** |
| — | [Análise do contrato](docs/contrato/analise-contrato-atual.md) · [Modelo v2](docs/contrato/modelo-contrato-v2.md) | Contrato atual e proposta para o fluxo online |
