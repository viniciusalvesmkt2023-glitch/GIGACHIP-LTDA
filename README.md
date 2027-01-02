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
  painel para o widget abrir: `ativar`, `conversas`, `inadimplentes`, `vendas`, `teste_gratis`, `indicacoes`,
  `integracoes`).
- Também em `vendas`: `renovacoes` e `receita_renov_cents` (mensalidades depois da 1ª pagas hoje, D77). Em
  `metricas`: `teste_gratis_ligado`, `testes_pendentes`, `testes_espera_max_min`, `testes_vencidos`,
  `testes_pedidos_hoje` (teste grátis, D78/D95); `pix_indicacao_pedidos`, `pix_indicacao_cents`,
  `pix_indicacao_espera_max_min` (Pix de indicação esperando pagamento); `pagamentos_avisos_problema` (avisos com
  problema do Asaas + Mercado Pago nos últimos 7 dias, mesmo critério de Integrações) e `pagamentos_ultimo_aviso_min`
  (minutos desde o último aviso recebido). Esperas são `null` quando não há nada esperando. Cada grupo tem consulta
  própria: se ela falhar (ex.: migração ainda não aplicada), os campos dele não vêm e o resto da resposta segue.
- `?historico=1` (único parâmetro aceito na URL) acrescenta `serie_diaria`: os últimos 62 dias até hoje (horário de
  Brasília, do mais antigo ao mais novo, dia sem movimento = 0) com `dia`, `vendas`, `receita_cents` e `ativadas`,
  pelos mesmos critérios dos números de hoje. Sem o parâmetro, essas consultas nem rodam.

```bash
curl -H "Authorization: Bearer $METRICS_TOKEN" https://SEU-DOMINIO/api/metricas
curl -H "Authorization: Bearer $METRICS_TOKEN" "https://SEU-DOMINIO/api/metricas?historico=1"
```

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
