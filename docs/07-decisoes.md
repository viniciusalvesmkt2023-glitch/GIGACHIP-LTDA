# 07 — Registro de decisões

Decisões tomadas pelos sócios. Quando uma decisão contradiz algo nos documentos 01–06, **vale
o que está aqui**.

## D1 — Pagamento logo após o cadastro básico (20/11/2026)

**Decisão:** o cliente escolhe o plano, preenche o formulário inicial e **paga em seguida**. Validação
de identidade, contrato e dados do aparelho vêm depois do pagamento.

**Motivo:** é o modelo que já funciona na operação atual.

**Consequência:** o reembolso de quem for recusado na validação vira uma exceção tratada no painel
(status `pendencia` → `cancelado_reembolso`). A política de reembolso deve estar escrita nos termos.

## D2 — Formulário inicial (antes do pagamento)

Campos: **nome completo, CPF, data de nascimento, e-mail, WhatsApp, tipo de ativação**.

Tipos de ativação:
- **eSIM**
- **Chip físico lacrado comprado pelo cliente numa loja** (não enviamos chip)

## D3 — Validação de identidade é obrigatória (política própria)

**Decisão:** sempre validar a identidade, mesmo que a Vivo não exija hoje.

**Motivo:** as linhas ficam vinculadas ao **CNPJ da empresa**; vender para a pessoa errada é risco
nosso (fraude, uso indevido da linha).

**Como (MVP):** documento (RG/CNH) + selfie, enviados por upload seguro na área do cliente
(bucket privado), aprovados pela equipe no painel, com exclusão automática dos arquivos após o prazo
definido. A etapa é uma interface trocável: depois pode virar um provedor automático, ou a
autenticação por selfie/documento da própria plataforma de assinatura (ver D5).

## D4 — Dados do aparelho/chip por tipo de ativação

| Tipo | Dados pedidos | Validação automática |
|------|---------------|---------------------|
| eSIM | IMEI + **EID** | IMEI: 15 dígitos + Luhn · EID: 32 dígitos + dígitos verificadores (mod 97) |
| Chip físico lacrado | IMEI + **ICCID** (número impresso no cartão do chip) | ICCID: 19–20 dígitos, começa com `89`, último dígito Luhn |

*(Validar as regras com chips e aparelhos reais antes de bloquear o envio; até lá, avisar sem bloquear.)*

## D5 — Plataforma de assinatura: provedor trocável, PDF gerado pelo sistema

**Decisão:** o sistema preenche o modelo de contrato e gera o PDF (exatamente o que é feito à mão
hoje), e envia pela API do provedor de assinatura. Assim o provedor pode ser trocado sem mexer no
resto.

**Provedor:** a escolher após teste em sandbox. Candidatos, por custo para o nosso volume:

| Provedor | Modelo de preço (fontes públicas, confirmar) | Observação |
|----------|------------------------------------------|-----------|
| **Autentique** | Por uso: ~R$ 0,06 por documento + ~R$ 0,013 por envio por e-mail; plano gratuito com limite mensal pequeno; plano Profissional R$ 99/mês | Provavelmente o mais barato para o nosso caso; tem sandbox |
| **ZapSign** | Planos de API em dólar: ~US$ 39/mês (80 docs), ~US$ 94/mês (200 docs) | Oferece autenticação por selfie + documento (confirmar no plano de API) |
| **D4Sign** (atual) | Planos mensais; API depende do plano; limite padrão de 10 req/h | Já em uso; exige pedir aumento de limite |
| **Clicksign** | Sob consulta | Robusta, geralmente mais cara |

Pontos a confirmar em cada uma antes de decidir: webhooks de assinatura, download do PDF assinado
com trilha de auditoria, limite de requisições, preço real no volume esperado, e se a autenticação
por selfie/documento pode substituir a nossa etapa de identidade (D3).

## D6 — Usar a D4Sign que já é paga (20/11/2026)

**Decisão:** usar a conta D4Sign atual — **Plano Advanced, R$ 99/mês: 50 envios/mês, 50 envios por
WhatsApp, 400 créditos D4Sign AI**. Os outros provedores ficam como plano B (a arquitetura de D5
permite trocar).

**Por que faz sentido:** já está pago e o modelo de contrato já existe. No volume previsto (até 50
contratos/mês), o limite padrão da API (10 requisições/hora, ~4 por contrato) é suficiente, desde
que os envios passem pela fila com controle de taxa.

**A confirmar:**
- [x] O plano Advanced libera a API — confirmado: menu **Dev (API)** ativo, chaves geradas pelo sócio (guardadas fora do repositório). A conta também tem menu **Webhooks**.
- [ ] Sandbox: não encontrado no painel. Plano: testar em produção com poucos envios reais (volume atual ~20/mês, sobra cota), usando o e-mail dos próprios sócios como signatário
- [ ] Se dá para enviar o link de assinatura por WhatsApp pela API, e se isso consome os 50 envios de WhatsApp
- [ ] O que acontece acima de 50 envios/mês (preço do excedente ou bloqueio)

**Alerta no painel:** mostrar quantos envios do mês já foram usados, para não estourar o limite sem perceber.

## D7 — A Gigachip cobra a mensalidade todo mês (20/11/2026)

**Origem:** contrato atual (cláusula 1) — a linha fica no CNPJ da Gigachip e o cliente paga a
mensalidade à Gigachip.

**Consequências no sistema:**
- **Assinatura no Asaas** criada na contratação; a 1ª mensalidade é paga no checkout (PIX) e as
  seguintes são geradas todo mês pelo Asaas.
- Nova entidade **`lines`** (linha fornecida): número, ativação e ciclo de vida
  `ativa → suspensa → cancelada`. Substitui a tabela `activations` do doc 04.
- Painel ganha a fila de **inadimplentes** e a tarefa manual de **suspender/reativar** a linha na Vivo.
- A cobrança recorrente entra no MVP.

**Decidido em D9–D12.** Ainda a decidir: regra de reajuste.

## D8 — Planos iniciais (20/11/2026)

| Plano | Franquia | Total | Mensalidade |
|-------|----------|-------|-------------|
| Plano 200GB | 100GB + 100GB bônus | 200GB | R$ 124,99 |
| Plano 300GB | 200GB + 100GB bônus | 300GB | R$ 149,99 |
| Plano 400GB | 300GB + 100GB bônus | 400GB | R$ 179,99 |

Cadastrados em `supabase/seed.sql`. Ver D11 para ligações e bônus. A confirmar: nomes comerciais definitivos.

## D9 — Vencimento no mesmo dia da compra (20/11/2026)

Compra em 20/11 → a 1ª mensalidade é paga na hora e cobre 30 dias; as próximas vencem todo dia 20.
Compras nos dias 29–31: em meses sem esse dia, vence no último dia do mês e volta ao dia original
no mês seguinte. Implementado em `lib/domain/billing.ts`.

## D10 — Sem fidelidade; atraso BLOQUEIA a linha até pagar (20/11/2026, revisado)

- Linhas **sem fidelidade e sem multa** de cancelamento.
- Lembretes automáticos 3 dias antes e no dia do vencimento.
- Mensalidade não paga até o fim do dia do vencimento → **no dia seguinte a linha é bloqueada**
  (não cancelada) até o cliente pagar. Prazo configurável (`suspendAfterDays`, padrão 1).
- Bloquear e desbloquear são feitos à mão na Vivo, então o painel tem duas filas:

  | Situação | Status da linha | Fila no painel |
  |----------|-----------------|----------------|
  | Venceu e não pagou | `suspensao_pendente` | **"Bloquear na Vivo"** |
  | Equipe bloqueou | `suspensa` | — |
  | Cliente pagou a mensalidade atrasada | `reativacao_pendente` | **"Desbloquear na Vivo"** + aviso ao cliente |
  | Equipe desbloqueou | `ativa` | — |

- Se o cliente pagar **antes** de a equipe bloquear, a linha volta a `ativa` sozinha e sai da fila.
- **Cancelamento definitivo:** depois de **5 dias bloqueada** sem pagar (vencimento dia 20 →
  bloqueio dia 21 → cancelamento dia 26). Decidido em 20/11/2026 (D19).
- Implementado em `lib/domain/billing.ts` e na migração `20261120000002_bloqueio_por_atraso.sql`.

## D11 — Planos: ligações ilimitadas, bônus permanente (20/11/2026)

Todos os planos têm ligações ilimitadas. O bônus de 100GB é parte do plano e renova todo mês
enquanto o plano estiver ativo.

## D12 — PIX e cartão de crédito pelo Asaas (20/11/2026)

**Decisão:** manter tudo no Asaas, com **PIX** e **cartão de crédito**, sem Stripe.

**Motivo:** o Asaas já é usado, faz assinatura mensal com PIX e com cartão, e ter um só provedor de
pagamento simplifica conciliação, webhooks, painel e financeiro. O Stripe só faria sentido se o
Asaas recusar cartão para a conta.

**Como:** o cliente escolhe PIX ou cartão no checkout. Os dados do cartão são digitados na página de
pagamento do Asaas (nunca passam pelo nosso servidor).

**A confirmar no sandbox / com o Asaas:**
- [ ] Cartão de crédito habilitado na conta (pode exigir análise do Asaas) e taxas
- [ ] Em assinatura com cartão, as mensalidades seguintes são cobradas sozinhas no cartão salvo
- [ ] Assinatura com PIX: o Asaas gera a cobrança PIX de cada mês e avisa o cliente
- [ ] Se a conta tem **Pix Automático** (débito recorrente via PIX), que evitaria o cliente ter de pagar manualmente todo mês
- [ ] Como o Asaas trata vencimento em dia 29–31 nas assinaturas (o sistema já calcula pela regra D9)

## D13 — Acesso ao banco direto pelo servidor; visual provisório (20/11/2026)

- O site acessa o Postgres do Supabase **direto do servidor** (driver `postgres`, URL do
  *Transaction pooler*), nunca do navegador. O Supabase continua sendo usado para banco, Auth
  (Fase 3) e Storage. Vantagem: as mesmas consultas rodam no Postgres local dos testes.
- Visual **provisório e neutro** (azul petróleo), definido só em variáveis de `app/globals.css`,
  até a Gigachip ter logo e cores. O roxo da Vivo foi evitado de propósito.

## D14 — Fluxo de pagamento implementado (Fase 2)

- Na contratação, o sistema cria no Asaas o cliente e uma **assinatura mensal** com a 1ª
  mensalidade vencendo no dia (PIX ou cartão). Se algo falhar depois de criar a assinatura, ela é
  apagada para não ficar cobrando.
- O pedido só vira "pago" pelo webhook **depois de consultar a cobrança na API do Asaas**
  (testado: webhook dizendo "pago" com a API ainda "pendente" não confirma nada).
- CPF já cadastrado com e-mail ou nascimento diferentes **não sobrescreve** o cadastro: o cliente é
  orientado a falar no WhatsApp (evita que alguém troque o e-mail de outra pessoa).
- Pedido não pago expira em 48 h (a rotina que expira e cancela a assinatura no Asaas fica para a
  Fase 3, junto com as demais rotinas agendadas).

## D15 — Acesso do cliente sem senha (Fase 3)

- A "Minha área" não usa senha. Na compra, o navegador recebe um **cookie seguro** (httpOnly) com
  um token aleatório; de outro aparelho, o cliente entra pelo **link enviado por e-mail**
  (`/acesso/<token>`, válido por 30 dias). Só o hash do token é guardado
  (`order_access_tokens`, migração 0003).
- Dados do aparelho: IMEI sempre; EID para eSIM; ICCID para chip lacrado. IMEI errado bloqueia;
  EID/ICCID com dígito verificador estranho pede confirmação do cliente e fica registrado
  (`device_info.checksum_warnings`) para a equipe conferir.
- Visual: o layout atual é provisório. Depois que tudo funcionar, cada página será lapidada com a
  identidade visual da Gigachip (logo, cores e referências que os sócios escolherem).

## D16 — Login próprio da equipe com 2FA obrigatório (Fase 3)

- O painel (`/painel`) usa **login próprio**: e-mail + senha (scrypt) + **2FA obrigatório** por
  aplicativo autenticador (TOTP, RFC 6238 — testado com os vetores oficiais). Não usa o Supabase
  Auth: menos peças, e tudo roda e é testado no Postgres local.
- Sessões de 12 h em cookie httpOnly/SameSite=Strict; só o hash do token fica no banco.
- Bloqueio de 15 min após 5 senhas erradas para o mesmo e-mail.
- Primeiro acesso: `/painel/configurar`, só com o código `ADMIN_SETUP_TOKEN` e só enquanto não
  existir ninguém na equipe. Depois, o dono adiciona pessoas em `/painel/equipe`.
- Funções: dono, administrador, ativador (veem documentos e dados completos), atendente e
  financeiro (veem só dados mascarados). Ver documento e revelar CPF/IMEI/EID/ICCID ficam na auditoria.

## D17 — Fotos de identidade cifradas no próprio banco (Fase 3)

- Documento (frente/verso) e selfie são reduzidos no celular do cliente, conferidos pelo tipo
  real do arquivo, **cifrados (AES-256-GCM)** e guardados em `identity_file_blobs`, separados dos
  metadados. Não usamos bucket de arquivos: uma integração a menos e nada fica em link público.
- Até 3 tentativas; a equipe aprova ou pede novas fotos com um motivo que o cliente vê. Na 3ª recusa
  o pedido vai para **pendência**.
- Guarda provisória de **90 dias** (`delete_after`), a confirmar com o advogado; a rotina que apaga
  entra junto com as demais rotinas agendadas.

## D18 — Identidade visual: logo e cores da Gigachip (20/11/2026)

- Logo em `public/brand/` (PNG 512 e 192 px) e embutida no contrato (`lib/contract/logo.ts`).
- Cores (amostradas da logo): **ciano `#01BAFE` → verde-água `#34FBA6` → verde-limão `#D8FD0D`**,
  sobre fundo quase preto `#000105`.
- Já aplicadas no **contrato em PDF**: faixa escura com a logo no topo, linha em degradê da marca,
  marcadores nos títulos e rodapé com CNPJ e numeração. O site recebe a identidade na fase de
  lapidação visual.

## D19 — Condições finais do contrato (20/11/2026)

- **Desbloqueio:** até 24 horas depois da confirmação do pagamento.
- **Cancelamento por atraso:** após 5 dias com a linha bloqueada (`DEFAULT_CANCEL_AFTER_DAYS = 6`
  contados do vencimento).
- **Reajuste:** como o preço depende do custo cobrado pela operadora, o contrato prevê reajuste
  (a) a cada 12 meses pelo IPCA ou (b) a qualquer tempo quando a operadora aumentar o custo,
  limitado a esse aumento — sempre com aviso de 30 dias e direito de cancelar sem multa.
- **Dados pessoais (LGPD) e atendimento:** suporte@gigachip.com.br (o e-mail precisa ser criado
  quando o domínio for configurado).
- **WhatsApp:** ainda não existe. Quando a variável `NEXT_PUBLIC_WHATSAPP_NUMBER` for cadastrada, o
  número aparece no site e nos contratos novos automaticamente.
- **Quem assina:** só o cliente.

## D20 — Integração com a D4Sign (20/11/2026)

- Endpoints conferidos no **conector oficial da D4Sign** (`@d4sign/n8n-nodes-d4sign` 1.0.11), já que
  o site da documentação não abre a partir do ambiente de desenvolvimento.
- Fluxo (ver D21): pagamento confirmado → PDF gerado → `uploadbinary` no cofre → `createlist` (cliente, "assinar",
  aviso por e-mail) → `webhooks` (URL com senha) → `sendtosigner`. A D4Sign manda o e-mail ao
  cliente (não depende do nosso domínio).
- O aviso de assinatura é só um "toque": o sistema consulta `GET /documents/{uuid}` e, se
  finalizado, baixa o PDF assinado e guarda **cifrado** (`contract_files`).
- Respeita o limite de **10 chamadas/hora** (`api_call_log`); acima disso o contrato espera na fila.
- Rotina diária (Vercel Cron, plano gratuito) reenvia o que ficou na fila e confere assinaturas.
- **A confirmar no 1º teste real:** códigos de status do documento (4 = finalizado, 6 = cancelado).

## D21 — Contrato enviado assim que o cliente paga (20/11/2026)

**Decisão:** o contrato vai para assinatura **automaticamente quando o pagamento é confirmado**, sem
aprovação manual antes. A validação de identidade acontece **em paralelo** e continua obrigatória
para **ativar a linha** (o pedido só fica "pronto para ativação" com pagamento, identidade
aprovada, contrato assinado e dados do aparelho).

**Consequências:**
- O contrato usa os dados do cadastro inicial (nome, CPF, nascimento, e-mail, celular).
- Se a identidade for reprovada depois da assinatura, vale a cláusula 6.2: a ativação é recusada
  com reembolso integral.
- Cada pedido pago gasta 1 envio da D4Sign, mesmo que a identidade venha a ser recusada.
- Substitui a regra 3 do doc 05 ("contrato só após identidade aprovada").

## D22 — Formulário de ativação por link no e-mail, com leitura do print (20/11/2026)

**Decisão:** o cliente não precisa "entrar numa área". Depois do pagamento ele recebe um **link
para o Formulário de ativação** (`/acesso/<token>` → `/ativacao`), uma página única com:
1. **Dados do celular:** botão "Abrir o discador com *#06#" (Android; o iPhone não permite), o
   cliente tira o **print** e envia; o site **lê os números do print no próprio celular** (OCR,
   tesseract.js) e preenche IMEI/EID (ou ICCID). O cliente confere e envia. O print é guardado
   cifrado (`device_screenshots`, 90 dias provisórios) e a equipe vê no painel.
2. **Documento e selfie.**
3. **Contrato:** aviso de que chegou pela D4Sign.

**Limite técnico importante:** nenhum site consegue ler o IMEI/EID direto do celular (Android e
iOS bloqueiam). Por isso o caminho é o print + leitura automática.

**Onde o link chega:**
- botão na tela de pagamento confirmado;
- **mensagem do contrato na D4Sign** (já funciona, sem domínio próprio);
- **e-mail "Pagamento confirmado"** (Resend) — fica na fila e é enviado quando `RESEND_API_KEY` e
  `EMAIL_FROM` forem configurados (depende do domínio gigachip.com.br).

Os arquivos do leitor (motor + idioma, ~15 MB) são servidos pelo próprio site (`public/ocr`,
copiados de `node_modules` antes do build), sem depender de CDN externo.

## D23 — Corrigir e-mail digitado errado (20/11/2026)

No painel (detalhe do pedido → "Corrigir e-mail do cliente"), dono/administrador/ativador corrige
o e-mail. O sistema:
- atualiza o cadastro e o cliente no Asaas;
- invalida os links de acesso enviados ao e-mail errado (o do navegador da compra continua valendo);
- como o e-mail está escrito dentro do contrato, **cancela o contrato antigo na D4Sign e envia um
  novo** para o e-mail certo (gasta 1 envio a mais) — se ainda não tiver sido assinado;
- reenvia o e-mail do formulário de ativação;
- registra na auditoria (e-mails mascarados).

Antes de trocar, a equipe deve confirmar com o cliente pelo celular cadastrado (evita golpe de
alguém pedindo para trocar o e-mail de outra pessoa).

## D24 — Lições do 1º teste real com a D4Sign (20/11/2026)

- **Funcionou de verdade:** pagamento confirmado → contrato enviado à D4Sign em ~10 s; correção de
  e-mail cancelou o antigo e enviou um novo.
- **Limite de 10 chamadas/hora da D4Sign é fácil de atingir em testes.** Agora o cancelamento do
  contrato antigo entra na fila (`contracts.docs_to_cancel`, migração 0007) e respeita o limite; se
  estiver no limite, o painel avisa e o envio acontece quando liberar.
- **Rotina a cada 10 minutos** pelo Supabase (pg_cron + pg_net, `scripts/supabase/agendar-rotinas.sql`)
  processa a fila de contratos, confere assinaturas e envia e-mails — a rotina da Vercel no plano
  gratuito só roda 1 vez por dia.
- Ações do painel que falam com a D4Sign respondem na hora e fazem o trabalho logo depois (`after`).

## D25 — Identidade validada automaticamente pela D4Sign na assinatura (20/11/2026)

**Decisão:** os sócios não querem aprovar identidade à mão. A conta D4Sign oferece, na assinatura,
**"Exigir documento com foto + selfie com reconhecimento facial"** (campo `docauthandselfie` da API,
confirmado no conector oficial). O sistema passa a cadastrar o signatário com essa exigência e,
quando o contrato é assinado, marca a identidade como **aprovada (provedor d4sign)**.

**Fluxo final:** pagou → contrato da D4Sign (assinatura com documento + selfie) + formulário só com o
print do *#06# → contrato assinado + aparelho informado → **pronto para ativação**. A equipe só ativa.

- Configuração `IDENTITY_MODE` (padrão `d4sign`); `manual` volta ao envio de fotos + aprovação no painel.
- As imagens e o resultado do reconhecimento facial ficam no relatório do documento na D4Sign
  (nada de selfie/documento guardado no nosso banco neste modo — menos dado sensível conosco).
- **A confirmar no 1º teste real:** custo por uso (se consome créditos do plano) e se a D4Sign
  bloqueia a assinatura quando o rosto não confere ou só registra o resultado no relatório.
- Alternativa futura, se precisar de checagem contra base oficial: validador externo (ver pesquisa
  de preços: Validra, Serpro Datavalid, ZapSign ID, unico/CAF/idwall).

## D26 — Estoque de linhas no painel substitui a planilha (20/11/2026)

- Os números da conta Vivo Gestão entram como **"disponível"** (login, número, plano PJ) — colando
  direto da planilha em Painel → Linhas.
- **Ativação** (pedido "pronto para ativação" → "Ativar linha"): o dono escolhe o número disponível e
  digita **só o ICCID** (no chip físico já vem o ICCID informado pelo cliente). O sistema preenche
  os campos da venda: cliente, Smart-Dados ("Franquia de X+YGB"), data de ativação (hoje), venda
  final (preço do pedido), valor do gestor e próximo vencimento. **Login, número, plano PJ e forma
  de pagamento já cadastrados nunca são alterados.**
- **Valor do gestor** (padrão R$ 30) é configurável em Painel → Configurações; cada linha guarda o
  valor da época da ativação.
- Pedido vira **"ativado"** e o cliente recebe o e-mail "Sua linha está ativa" (fila de e-mails).
- Painel → Linhas mostra a "planilha" com filtros e busca, e **Baixar planilha (Excel)** exporta no
  mesmo formato (CSV com ; e acentos para o Excel, protegido contra fórmulas).
- A planilha antiga tem dados pessoais de clientes: compartilhar só com quem precisa. Importar os
  clientes antigos (com `legacy_customer_name`) fica para quando os sócios enviarem o arquivo.

## D27 — Teste real do contrato confirmado; identidade só aprova com selfie exigida (20/11/2026)

- **Confirmado com a D4Sign real:** contrato enviado sozinho após o pagamento, assinado pelo
  cliente, aviso (webhook) recebido e pedido atualizado para "Assinado" automaticamente.
- Ajuste: o contrato agora registra como o signatário foi autenticado (`contracts.signer_auth`,
  migração 0009). A identidade só é aprovada sozinha se o contrato exigiu **documento + selfie**
  (`doc_selfie`). Contratos assinados sem essa exigência (ex.: enviados antes de D25) ficam
  "em análise" para a equipe aprovar no painel.

## D28 — FLUXO OFICIAL DO CLIENTE (definido pelos sócios em 20/11/2026) ⭐

Esta é a referência para qualquer mudança futura. Substitui D21 (contrato no pagamento).

1. **Compra:** o cliente escolhe o plano no site, preenche o cadastro e paga (PIX/cartão — Asaas).
2. **ID do celular:** na tela de parabéns, o botão leva ao **Formulário de ativação**; o cliente
   manda o print do `*#06#` (o site lê IMEI/EID ou ICCID) e confirma. *(O link do formulário também
   vai por e-mail.)*
3. **Contrato:** só **depois do ID do celular** o contrato é enviado pela D4Sign para o e-mail do
   cliente, exigindo **foto do documento + selfie com reconhecimento facial** (validação de
   identidade automática). O formulário mostra o aviso e se atualiza sozinho.
4. **WhatsApp:** com o contrato assinado, o formulário libera o botão **"Enviar dados e pedir
   ativação no WhatsApp"**, com mensagem pronta: pedido, nome, plano, tipo (eSIM/chip), IMEI,
   EID/ICCID e "contrato assinado". **Sem CPF e sem documentos.**
5. **Ativação — MANUAL, feita pelo dono:** ativa a linha no portal da Vivo, fala com o cliente e
   registra no painel em **"Ativar linha"** (escolhe o número disponível, digita o ICCID; o sistema
   preenche as colunas da planilha em Painel → Linhas).

Automático: cobrança, formulário, leitura do print, envio do contrato, validação de identidade
(D4Sign), acompanhamento da assinatura, liberação do WhatsApp, e-mails e lembretes.
Manual: ativar na Vivo, escolher o número/ICCID no painel, conversar com o cliente.

## D29 — Inadimplência no painel (21/11/2026)

Antes: no dia seguinte ao vencimento, o dono olhava no Asaas quem não pagou, procurava o nome na
planilha, pintava de vermelho e bloqueava na Vivo.

Agora (Painel → **Inadimplência**):
- O sistema **puxa do Asaas** as cobranças vencidas (status OVERDUE, que o Asaas marca no dia
  seguinte ao vencimento) — de **todos** os clientes da conta, inclusive os antigos da planilha.
  Atualiza sozinho a cada hora (rotina) e na hora pelos avisos (webhook) do Asaas; há também o
  botão "Atualizar agora".
- Lista **"Bloquear linha — sem pagamento"**: nome, valor, vencimento, dias de atraso, link da
  cobrança e o número da linha (quando o sistema sabe). O dono bloqueia **na Vivo, à mão**, e clica
  **"Bloqueei na Vivo"**. Para clientes da planilha, pode escolher qual é o número (o sistema
  sugere pelo nome) — a ligação fica salva para os próximos meses.
- Pagou estando bloqueado → lista **"Desbloquear — pagou"** → desbloqueia na Vivo (até 24 h, pelo
  contrato) e clica **"Desbloqueei na Vivo"**. A linha volta a "Ativa" na tela Linhas.
- Lista **"Bloqueadas — aguardando pagamento"** mostra há quantos dias; passando de 5 dias fica em
  vermelho (pelo contrato já pode cancelar). **Nada é cancelado sozinho.**
- Pagamento fora do Asaas (ex.: dinheiro): marcar "recebido em dinheiro" no Asaas — o painel segue.
- Tudo fica registrado (quem bloqueou/desbloqueou e quando) no histórico e no audit_log.
- Pedido do site que **não foi pago em 48 h** expira sozinho e a assinatura é **apagada no Asaas**
  (senão o Asaas continuaria gerando cobrança todo mês para quem desistiu). A 1ª mensalidade não
  paga nunca entra na lista de bloqueio (não existe linha).

## D30 — A planilha do gestor (Google Planilhas) continua oficial; o sistema lê e escreve nela (21/11/2026)

O gestor usa a planilha, então ela **não** é substituída (revisa D26). O sistema acessa por um
"usuário robô" (conta de serviço do Google) com quem a planilha é compartilhada como Editor.
- **Lê** (de hora em hora e no botão "Ler planilha agora"): números com "Disponível" (ou vazio) na
  coluna Cliente → disponíveis para
  "Ativar linha"; linhas com cliente → clientes antigos (aparecem em Linhas e na Inadimplência).
  O gestor é quem coloca números novos quando o estoque acaba.
- **Escreve**: na ativação, Cliente, ICCID, Smart-Dados, Ativação, Venda final, Valor e Vencimento;
  no bloqueio, nome em vermelho; no desbloqueio, nome em preto. Login Vivo, Número, Plano PJ e
  Forma de pagamento são do gestor e nunca são alterados.
- Colunas achadas pelo **nome do cabeçalho** (a ordem pode mudar). Linhas achadas pelo **número**.
- Segurança: se o número já tiver outro cliente na planilha, ou aparecer mais de uma vez, não
  escreve nada (aviso no painel).
  Falha do Google → escrita pendente, a rotina tenta de novo.
- Passo a passo de configuração: `docs/guia-planilha-google.md`.
- **Regra do disponível (pedido do dono):** só é disponível o número com **"Disponível" na coluna
  Cliente E com ICCID Atual, Smart-Dados, Ativação, Venda Final, Valor e Vencimento vazios**. Se
  tiver "Disponível" com algum desses preenchido, ou Cliente vazio, o número sai da lista de
  disponíveis, aparece no "Testar planilha" com a linha e o motivo, e o sistema não escreve nele
  até a planilha ser arrumada.
- **Posição na planilha:** a tela Linhas mostra a coluna **"#"** com o número da linha na planilha
  (o mesmo 1, 2, 3 da lateral do Google Planilhas), na mesma ordem da planilha; clicar abre a
  planilha naquela linha. Botão "Abrir planilha" no topo. Atualizado a cada leitura.
- **Mesmo estilo das outras linhas:** ao preencher a venda, o robô copia a formatação (fonte,
  negrito, cor, alinhamento, bordas, formato de data e R$) da linha de cliente mais próxima, e no
  Smart-Dados pinta o trecho numérico (ex.: "100+100") com a mesma cor do modelo.
- **Painel atualiza sozinho:** pedido "Em andamento" confere a cada 15 s (o "Ativar linha" aparece
  quando fica pronto); depois de ativar, confere a cada 3 s até a planilha ser preenchida. Com o
  pedido pronto para ativar, não atualiza (para não atrapalhar quem está digitando).

## D31 — E-mail de contato: contato@gigachip.com.br (21/11/2026)

Substitui o suporte@ (D19): atendimento e privacidade/LGPD passam a ser **contato@gigachip.com.br**
(contrato v4 e rodapé do site). Os e-mails do site saem por esse endereço via Resend
(`EMAIL_FROM="Gigachip <contato@gigachip.com.br>"`); respostas do cliente chegam na caixa normal.

## D32 — "Esqueci minha senha" no painel (21/11/2026)

Na tela de entrar, "Esqueci minha senha" manda um link para o e-mail cadastrado da pessoa da
equipe (pelo Resend). O link vale 30 minutos e uma vez só; até 3 pedidos por hora. A resposta é
sempre a mesma (não revela quem é da equipe). Ao trocar a senha, todas as sessões abertas são
encerradas e o 2FA continua sendo pedido. Migração 0013.

## D33 — Editar linha no painel (21/11/2026)

Painel → Linhas → **Editar**: corrige Cliente (só clientes antigos), ICCID, Smart-Dados, Ativação,
Venda final, Valor do gestor, Vencimento (só clientes antigos) e Observações (só no painel). Com a
planilha ligada, a correção é escrita na planilha do gestor (passando por cima, no mesmo estilo) e
não é desfeita pela leitura seguinte. Login, Número, Plano PJ e Forma de pagamento continuam sendo
do gestor (mudar na planilha). Nome e vencimento dos clientes do site vêm do cadastro/assinatura.
O histórico registra só quais campos mudaram (sem valores). Migração 0014.

## D34 — Regras da planilha editáveis no painel (coluna Gestor) (22/11/2026)

Pedido do dono: os números disponíveis vêm com **"Falta Bloquear Gestor"** ou **"Gestor Bloqueio"**
na coluna **Gestor**; ao ativar, ela passa para **"Gestor Ativo"**. E o dono quer mudar essas regras
sozinho (ex.: o gestor pedir só "Ativo"), sem programador.
- **Painel → Configurações → Regras da planilha** (só o dono). Cada regra: **quando** (ao ativar,
  ao bloquear, ao desbloquear), **coluna** (nome do cabeçalho; maiúsculas e acentos não importam),
  **o que fazer** (escrever um texto, cor do texto, cor do fundo — 8 cores fixas) e, opcional,
  **"só se estiver escrito"** (um ou mais valores separados por ";"). Cada regra mostra a frase do
  que vai fazer, para conferir antes de salvar. "Voltar ao padrão" restaura as de fábrica.
- **De fábrica:** ao ativar, Gestor → "Gestor Ativo" e nome (Cliente) em preto; ao bloquear, nome
  em vermelho; ao desbloquear, nome em preto (o que o sistema já fazia — D30 — virou regra).
- A coluna **Número** não pode ter regra (é ela que liga a planilha ao sistema). Texto nunca vira
  fórmula. Aba sem a coluna da regra: a regra é ignorada ali e o "Testar planilha" avisa.
- "Editar linha" (D33) não aplica os textos das regras, só as cores da ativação. As regras valem
  da próxima escrita em diante (não mudam o que já está na planilha).
- Guardado em `app_settings` (`planilha_regras`), sem migração; quem mudou fica no histórico.

## D35 — Nomes das colunas da planilha editáveis no painel (22/11/2026)

Pedido do dono: se o gestor mudar o nome de uma coluna (ex.: **ICCID** virar **CD**), a planilha
tem que continuar funcionando sem programador.
- **Painel → Configurações → Nomes das colunas da planilha** (só o dono): para cada campo (Cliente,
  Login Vivo, Número, ICCID, Smart-Dados, Plano PJ, Ativação, Venda final, Valor, Vencimento, Forma
  de pagamento), o nome do cabeçalho na planilha. Em branco = reconhece sozinho pelos nomes de
  sempre. Vários nomes separados por ";" (abas com nomes diferentes). Maiúsculas e acentos não
  importam. O mesmo nome não pode estar em dois campos.
- O sistema procura primeiro o nome escolhido; se não achar, usa os nomes de sempre. Coluna
  escolhida para um campo não é usada por outro.
- Sem a coluna Número o sistema não reconhece a aba: o painel avisa para ajustar o nome.
  "Testar planilha" mostra qual coluna foi achada para cada campo.
- As regras (D34) usam o nome da coluna escrito na própria regra (ex.: Gestor): se o gestor
  renomear essa coluna, muda-se a regra.
- Guardado em `app_settings` (`planilha_colunas`), sem migração; quem mudou fica no histórico.

## D36 — O que escrever em cada coluna da planilha, editável no painel (22/11/2026)

Pedido do dono: poder mudar **o que** o sistema escreve em cada coluna na ativação.
- **Painel → Configurações → O que escrever em cada coluna** (só o dono): para Cliente, ICCID,
  Smart-Dados, Ativação, Venda final, Valor e Vencimento, um **modelo** com texto livre e
  **etiquetas** (botões): [Nome do cliente], [Primeiro nome], [Número do pedido], [Plano do site],
  [ICCID], [Smart-Dados], [Data de ativação], [Venda final], [Valor do gestor], [Vencimento],
  [Dia do vencimento]. Ex.: "[Nome do cliente] - pedido [Número do pedido]" → "Beatriz Rocha -
  pedido 8". Prévia com um exemplo embaixo de cada campo; "padrão" por campo e "Voltar tudo ao padrão".
- De fábrica, cada coluna com o seu dado (igual a antes). Etiqueta sozinha de data/R$/ICCID sai no
  formato próprio (data de verdade, moeda, ICCID como texto); misturada com texto, vira texto.
- **Em branco = não escreve** naquela coluna. **Cliente é obrigatório e precisa ter o nome**
  ([Nome do cliente] ou [Primeiro nome]): é por ele que o sistema confere de quem é a linha antes
  de escrever (a conferência aceita o nome puro ou o texto do modelo). Etiqueta desconhecida é
  recusada ao salvar. Texto nunca vira fórmula.
- As regras (D34) também aceitam as etiquetas no "Escrever".
- Vale da próxima escrita em diante. Guardado em `app_settings` (`planilha_modelos`), sem migração;
  quem mudou fica no histórico (só os nomes dos campos).

## D37 — Contrato aprovado pelo advogado e WhatsApp de atendimento (22/11/2026)

- O advogado aprovou o contrato: modelo **v5-2026-11**, **sem** a marca d'água "VERSÃO DE TESTE".
- A cláusula **7. Dados pessoais (LGPD)** foi retirada a pedido dos sócios (junto com as páginas e a
  caixinha de Termos/Privacidade); as cláusulas seguintes foram renumeradas (Atendimento = 7,
  Assinatura eletrônica = 8).
- **WhatsApp de atendimento: (85) 8129-0832** (`WHATSAPP_DEFAULT` em `lib/site.ts`). Aparece no
  contrato, no botão do site e no último passo da ativação. Se a variável
  `NEXT_PUBLIC_WHATSAPP_NUMBER` existir na Vercel, ela vale por cima — deixar igual ou apagar.
- Contratos já gerados antes desta mudança continuam com a versão da época (cada contrato grava a sua).

## D38 — Contratação, pagamento e ativação novos (desenho do Lovable) (22/11/2026)

- **Contratação em 3 etapas** (Seus dados · Sua linha · Pagamento), com máscaras, data de nascimento
  digitada com "/" automática e resumo azul só na 1ª etapa. **Sem a caixinha de aceitar
  Termos/Privacidade** (pedido dos sócios): o servidor não exige mais; só registra o "sim" opcional
  aos avisos pelo WhatsApp.
- **Pagamento**: PIX com QR Code, copia e cola e passo a passo; cartão pela página segura do Asaas;
  tela "Pagamento confirmado" com os próximos passos. A confirmação continua vindo só do webhook.
- **Ativação**:
  - **eSIM** → passo a passo animado do *#06# (iPhone/Android, um passo por vez, botão de copiar o
    código) e envio do **print do registro do eSIM** (IMEI + EID lidos da imagem no próprio celular);
  - **chip físico** → **foto do verso da embalagem lacrada** e o número do chip (ICCID). O IMEI
    deixou de ser pedido no chip físico (migração **0015**). Opção "Ainda não estou com o chip —
    envio depois" (o cliente volta pelo mesmo link do e-mail).
  - Depois: contrato no e-mail (D4Sign) → botão do WhatsApp (D28 continua igual).
- As telas de contratação, pagamento, ativação e área do cliente usam o topo simples (logo +
  "Ambiente seguro"), sem menu, para o cliente não sair no meio do caminho.

## D39 — Inadimplência só com cobranças de linha (valor mínimo) (22/11/2026)

O Asaas usado é o do sócio e também cobra **outros produtos**. As cobranças de linha são sempre de
**R$ 100,00 ou mais**; as menores são de outros produtos e não podem aparecer na Inadimplência.
- Painel → **Configurações → Inadimplência: valor mínimo da cobrança** (só o dono). De fábrica:
  **R$ 100,00**. Use 0,00 para considerar todas.
- A regra vale para a lista (bloquear, desbloquear, bloqueadas), os totais, o contador do menu e
  para as confirmações "Bloqueei/Desbloqueei na Vivo" (uma cobrança pequena de outro produto não
  impede desbloquear a linha).
- O sistema continua puxando todas as cobranças vencidas do Asaas; o filtro é só na exibição, então
  mudar o valor vale na hora, sem precisar puxar de novo. Guardado em `app_settings`
  (`inadimplencia_valor_minimo_cents`), sem migração.

## D40 — A planilha do gestor também manda nas linhas vendidas pelo site (23/11/2026)

Pedido do dono: se ele ou o gestor mexerem na planilha, o painel acompanha.
- A planilha é lida **a cada 10 minutos** (antes, 1 vez por hora) e no botão "Ler planilha agora".
- Linha vendida pelo site, com cliente na planilha: o painel passa a usar o **ICCID/EID, Smart-Dados,
  Ativação, Venda final e Valor** que estiverem na planilha (só o que veio preenchido). Nome e
  vencimento continuam vindo do cadastro e da assinatura do cliente.
- Linha vendida pelo site que **voltou para "Disponível"** na planilha: o número volta para o estoque
  e o pedido volta para **"Pronto para ativar"** (aparece de novo na fila), com o motivo no histórico
  e no audit_log.
- Logo depois de uma ativação ou correção feita no painel (escrita na planilha ainda pendente), a
  leitura não mexe naquela linha, para não desfazer o que a equipe acabou de fazer.

## D41 — Topo ocupando a tela e rodapé com endereço e selos (23/11/2026)

- Página inicial no computador: o topo vai até a borda de baixo da tela, com a faixa azul dos
  benefícios encostada embaixo (nada da parte escura aparece ao abrir). Em telas maiores o conteúdo
  do topo cresce (efeito parecido com o zoom de 125%), limitado pela altura da tela. O desfoque do pé
  da tela só aparece depois que a pessoa começa a rolar.
- Rodapé: endereço do CNPJ (Rua Santana Soares, 102 — Jardim Gonzaga, Juazeiro do Norte – CE,
  CEP 63046-530) e selos: Reclame Aqui, "Pagamentos processados por Asaas", "Site seguro —
  Certificado SSL" e "Compra 100% segura". Não usamos selos de terceiros que exigem verificação
  (ex.: "Site seguro Google") nem promessas que o contrato não faz.

## D42 — Área do Cliente: entrar com código, ver o plano e pagar as faturas (23/11/2026)

- **Entrar:** além do link pessoal do e-mail, o cliente digita o e-mail da compra e recebe um
  **código de 6 números** (vale 10 minutos). O código não é guardado (fica só assinado num cookie);
  limites no audit_log: 5 envios por e-mail/hora, 20 por IP/hora, 5 tentativas erradas por código. A
  tela responde igual para quem não é cliente.
- **Meu plano:** nome, GB, mensalidade, número da linha e situação (ativa/bloqueada), próximo
  vencimento, forma de pagamento e tipo de chip. Antes da ativação, mostra o andamento e "Continuar a
  ativação".
- **Minhas faturas:** mensalidades do pedido (do banco, atualizadas pelo aviso do Asaas): paga, em
  aberto, vencida. Fatura em aberto: **Pagar com PIX** (QR Code + copia e cola, gerado na hora só para
  a cobrança do próprio pedido) e "Outras formas de pagar" (página do Asaas, com boleto). Cartão:
  botão para a página segura do Asaas. Aviso no topo quando há fatura vencida.
- Cliente com mais de uma linha: lista "Suas outras linhas" para trocar de pedido.

## D43 — Rotina a cada minuto: assinatura e planilha atualizam sozinhas (23/11/2026)

Depois da 1ª venda real: a assinatura da D4Sign só andava com o botão "Conferir assinatura" e
mudanças na planilha demoravam ou não apareciam.
- **Rotina a cada minuto** (Vercel Cron, plano Pro; `vercel.json`). Cada etapa mantém o seu próprio
  intervalo (inadimplência 1 vez por hora, etc.).
- **D4Sign:** o aviso de assinatura chega um instante antes de a D4Sign terminar o PDF. Agora o aviso
  marca o contrato e a rotina confere **a cada minuto** (por até 1 hora) até ficar assinado; sem aviso,
  confere de hora em hora. O botão continua como reserva.
- **Planilha:** lida **a cada minuto**. Número que voltou para "Disponível" é liberado em qualquer
  situação (ativa, bloqueada, cancelando). Escrita travada (com erro ou há mais de 10 min) não
  impede mais a planilha de mandar.
- **Ativar linha:** além dos números disponíveis, aparecem primeiro as linhas que já estão na
  planilha com o nome do cliente (ex.: ativou na Vivo e preencheu à mão). Ao confirmar, o pedido é
  ligado a essa linha.

## D44 — Watch TV junto com a linha (24/11/2026)

A Gigachip é revendedora oficial da Watch TV (canais ao vivo, filmes e séries; IPTV legalizado; até
4 TVs ao mesmo tempo). Preço: **R$ 50/mês**, o mesmo vendida sozinha — por isso o site **não** usa
"de R$ 100 por R$ 50" (seria preço de referência falso, CDC art. 37).
- **Onde aparece:** caixinha "Adicionar Watch TV" nos cartões de plano do site e "Leve junto" no
  passo de Pagamento. **Sempre começa desmarcada** (marcada de fábrica seria venda casada). Marcando
  no cartão, a mensalidade soma na hora e o formulário abre com a TV marcada (`?tv=1`); dá para
  desmarcar no pagamento.
- **Cobrança:** uma só. A assinatura do Asaas leva linha + TV (ex.: R$ 149,99 + R$ 50 = R$ 199,99).
  `orders.monthly_price_cents` continua sendo só a linha (planilha e "Valor de venda");
  `orders.watch_tv_cents` guarda o preço da TV.
- **Liberação MANUAL:** o dono gera o acesso no sistema da Watch com o e-mail do cliente e marca
  "Já liberei a Watch TV" no pedido. Pedidos pagos com TV para liberar aparecem no topo de Pedidos e
  contam no número do menu.
- **Cancelar só a TV** (dono/administrador, no pedido): a assinatura passa a cobrar só a linha,
  inclusive as cobranças já geradas e ainda não pagas. Depois, cancelar o acesso no sistema da Watch.
- **Contrato:** quem leva a TV recebe o item 2.1.1 (serviço opcional, valor, total, cancelamento
  separado sem multa). ⚠️ Mostrar ao advogado.
- Migração `20261124000016_watch_tv.sql` (rodar no Supabase **antes** de publicar).

## D45 — Contratos pela Clicksign no lugar da D4Sign (25/11/2026)

Os sócios trocaram a D4Sign pela Clicksign (plano Plus: 50 documentos por mês, API, biometria ou
selfie). Limite da API: **50 chamadas a cada 10 segundos** (a D4Sign era 10 por hora).
- **Só os contratos novos** vão pela Clicksign (quando `CLICKSIGN_ACCESS_TOKEN` existe). Os que já
  foram enviados pela D4Sign terminam por lá (conferência e download continuam). Contrato na fila que
  ainda não foi criado em nenhuma plataforma vai para a Clicksign.
- **API v3:** envelope → documento (PDF em base64) → signatário (nome, e-mail, CPF e nascimento, sem
  poder recusar) → requisitos (assinar como parte + código no e-mail + identificação) → ativar →
  e-mail de assinatura com o link de volta para o formulário. Cada etapa é gravada; uma falha continua
  dali, sem duplicar (os requisitos já criados são conferidos antes).
- **Identificação** (Configurações, só o dono): **biometria facial** (padrão; R$ 1,50 por assinatura;
  contrato assinado = identidade aprovada sozinha) ou **selfie + foto do documento** (sem custo; a
  equipe confere e aprova no pedido).
- **Aviso de assinatura (webhook):** `/api/webhooks/clicksign`, conferido pelo `Content-Hmac`
  (HMAC SHA256 do corpo com `CLICKSIGN_WEBHOOK_SECRET`). O aviso só "cutuca": o status é conferido na
  API e o PDF assinado é baixado e guardado cifrado. Sem aviso, a rotina confere de 12 em 12 horas (a
  Clicksign não permite consultas frequentes); o botão "Conferir assinatura" continua no pedido.
- E-mail do cliente corrigido: o documento antigo é cancelado na Clicksign e um novo é enviado.
- Contrato modelo **v6**: cláusula 8.1 cita a plataforma usada (Clicksign; D4Sign nos antigos) e o
  item 2.1.1 da Watch TV (D44). ⚠️ Mostrar ao advogado.
- Migração `20261125000017_contratos_clicksign.sql` (rodar no Supabase **antes** de publicar).

## D46 — "Assinou fora do sistema? Avançar etapa" (28/11/2026)

Uma cliente não conseguiu concluir a identificação na Clicksign; o contrato foi mandado à mão pela
D4Sign e ela assinou lá. No pedido (só **dono e administrador**), com pagamento confirmado e contrato
ainda não assinado: escrever o **motivo**, anexar o **PDF assinado** (opcional, guardado cifrado) e
marcar "Conferi o contrato, o documento e o rosto". O sistema marca contrato **assinado** e identidade
**aprovada** (registro "manual_fora_do_sistema"), cancela o envio pendente na Clicksign (para os
lembretes) e o pedido vai para "Pronto para ativar" se o registro do chip já foi feito. Tudo fica no
histórico do pedido e na auditoria com o nome de quem fez.

## D47 — WhatsApp oficial (API da Meta): Caixa de conversas no painel (29/11/2026)

Número novo da Gigachip (+55 88 9238-6878) na conta Meta do sócio (portfólio BM1). Etapa 1:
- **Conversas** (menu do painel, com contador de não lidas): lista, busca, "não lidas", mensagens com
  tiques (enviada / entregue / lida / falhou) e o **pedido do cliente** ao lado (ligado pelo celular do
  cadastro, com e sem o 9). Atualiza a cada 8 s.
- **Responder:** texto livre só dentro de **24 h** da última mensagem do cliente (regra da Meta). Fora
  disso, só **modelo aprovado** (lidos da conta WABA, com as variáveis e a prévia). No pedido, botão
  "Conversar no WhatsApp" abre (ou cria) a conversa do cliente.
- **SAIR / PARAR / STOP** marca o contato como "não quer receber" (os funis da etapa 2 vão respeitar).
- **Aviso (webhook)** `/api/webhooks/whatsapp`: GET confere o "token de verificação"; POST só aceita
  com `X-Hub-Signature-256` certo (App Secret). Idempotente pelo id da Meta; o conteúdo das mensagens não
  vai para o registro de avisos.
- Reaproveitado do EngajaHub (mesmo dono, só leitura): modelos (parse/variáveis/components), conferência
  do HMAC, ordem dos tiques, janela de 24 h. **Não** copiado: o funil (lá é manual) e o código de debug.
- Variáveis na Vercel: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`,
  `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`. Migração `20261129000018_whatsapp_conversas.sql`.
- Etapa 2 (próxima): funis automáticos (PIX não pago, registro do chip, contrato não assinado,
  boas-vindas), só para quem aceitou avisos pelo WhatsApp na compra.

## D48 — Conversas: fotos, PDFs, áudios (ouvir e gravar) e respostas rápidas (30/11/2026)

Trazido do EngajaHub (mesmo dono) o que a equipe usava no atendimento:
- **Receber:** foto, áudio (inclusive mensagem de voz), vídeo, documento e figurinha aparecem na
  conversa (foto em miniatura, áudio/vídeo com player, documento para baixar). O sistema baixa o arquivo
  da Meta logo depois do aviso (o link da Meta vence) e, de reserva, na rotina de cada minuto. Guarda
  **cifrado** no banco até 15 MB; maior que isso aparece "arquivo grande: abra no celular".
- **Enviar:** clipe para anexar foto (JPG/PNG), PDF, Word/Excel, áudio ou vídeo MP4, com legenda;
  microfone para **gravar áudio** no navegador. A gravação do Chrome (WebM/Opus) vira Ogg/Opus e sai como
  **mensagem de voz** do WhatsApp; a do Safari (MP4) é corrigida antes de enviar — conversores puros do
  EngajaHub, com os testes deles. Limite de envio pelo painel: **3,5 MB** por arquivo (limite do
  servidor da Vercel). Só com a janela de 24 h aberta (regra da Meta).
- **Respostas rápidas:** botões acima da caixa de escrever (Conversas → "Editar respostas"). Texto entra
  na caixa para conferir ({nome} = primeiro nome do cliente); resposta com arquivo envia o arquivo com o
  texto de legenda. Ordem ajustável (subir/descer).
- Arquivos servidos só para a equipe logada, em `/painel/conversas/midia/[id]`; o que não é foto,
  áudio, vídeo ou PDF sempre baixa (nunca abre na tela). Migração `20261130000019_whatsapp_midia_respostas.sql`.
- ⚠️ Os arquivos ocupam espaço no banco: com muito volume, passar o Supabase para o plano Pro.

## D49 — Conversas como central de atendimento (visual e fluxo do HoraBoa) (01/12/2026)

A tela de Conversas ganhou o visual e o fluxo da central de atendimento do HoraBoa (mesmo dono):
- **Abas Abertos / Não lidas / Resolvidas.** Quem escreve pela primeira vez (ou volta depois de
  resolvida) cai em **Não lidas** e alguém toca em **Aceitar conversa**; aí ela vai para **Abertos**.
  **Resolver** (no topo da conversa) manda para **Resolvidas**, de onde dá para **Reabrir**. Se o cliente
  escrever de novo numa resolvida, ela volta para Não lidas. Migração 0020: estados
  `silenciosa` (ninguém escreveu ainda), `nova`, `aberta`, `resolvida` e `resolved_at`.
- **Fechar respondidas:** ícone ✓✓ ao lado da busca fecha de uma vez as abertas em que a Gigachip mandou
  a última mensagem (as que esperam resposta continuam abertas).
- **Situação do cliente** ao lado do nome (pedido mais recente + linha): Aguardando pagamento, Em
  ativação, Linha ativa, Linha bloqueada/Pendência, Cancelado/Não pagou, Sem pedido — com filtros.
  A busca procura em todas as abas.
- **Visual WhatsApp:** fundo de papel de parede, bolhas verdes/brancas, separador Hoje/Ontem/data,
  ✓/✓✓ (azul quando lida), "Você:" na lista quando a última foi nossa, contador "Responder por Xh"
  da janela de 24 h, ficha do cliente no ícone de pessoa (pedidos, linha, mensalidade, Watch TV,
  aceite do WhatsApp, SAIR). No celular o chat abre em tela cheia e a ficha sobe por baixo.
- Modelos aprovados da Meta continuam: com a janela aberta pelo botão "Modelo aprovado"; fechada,
  é a única opção. A tela se atualiza sozinha a cada 8 s, mas não enquanto você escreve ou grava.

## D50 — Funis automáticos no WhatsApp: estrutura aprovada e botões no número oficial (02/12/2026)

- Estrutura completa dos 6 funis (PIX não pago com cupom de 10% na 1ª mensalidade, acompanhamento do
  pedido, contrato, linha ativa, indicação e inadimplência), regras e textos aprovados em
  **`docs/10-funis.md`**. Implementação nessa ordem: motor + painel, funis 2/3, 4, 1, 5, 6.
- Indicação **por link pessoal** (sem cupom): o amigo paga o valor cheio; quem indicou ganha **20% na
  fatura em aberto** quando a linha do amigo é **ativada**.
- Botões do WhatsApp de **ativação, pagamento e Área do Cliente** passam para o **número oficial**
  (88) 99238-6878 (cai em Painel → Conversas; variável opcional `NEXT_PUBLIC_WHATSAPP_OFICIAL`). O
  site/página de vendas continua no número de atendimento de antes. A mensagem de ativação deixa de
  levar IMEI/EID/ICCID (o texto fica guardado no painel; o pedido já tem esses dados).

## D51 — Funis automáticos: motor + Painel → Funis + funis do pedido e do contrato (02/12/2026)

- **Motor** (rotina de cada minuto, `lib/server/funis.ts`): para cada passo **ligado**, pega os
  pedidos que chegaram na hora (evento + atraso), **confere a etapa de novo** e só manda se o cliente
  ainda estiver parado. Cada pedido recebe cada passo **1 vez só** (`wa_funnel_sends`: enviada /
  pulada com o motivo / falhou). Regras: só com aceite de WhatsApp (vem marcado na compra), nunca
  para quem mandou SAIR, lembretes param se o cliente respondeu (vai para Não lidas), lembretes
  longos só das 8h às 22h, passo atrasado demais (rotina parada) é pulado.
- **Ao ligar um passo**, só entram os eventos **daquele momento em diante** (nunca pedidos antigos).
  Passos começam **desligados**.
- **Modelos da Meta**: os textos ficam em `lib/domain/funis.ts` (nomes `funil_*`, que não aparecem na
  lista de modelos da Conversas). Painel → Funis → **"Criar modelos na Meta"** envia os que faltam
  para análise. Sem modelo aprovado, a mensagem só sai se a janela de 24 h estiver aberta (texto livre).
- **Botão com link rastreado** (`/f/<token>`, só o hash fica guardado): conta o clique e abre o
  formulário de ativação do pedido (acesso novo criado na hora, como o link do e-mail).
- **Painel → Funis** (dono e administrador): liga/desliga cada passo, mostra a situação de cada modelo
  na Meta, o texto, enviadas / lidas / cliques / avançaram, e **"Precisam de ajuda"** (já receberam o
  último lembrete e continuam parados).
- **Conversas**: mensagens dos funis aparecem como "Automático · 🤖 Funil · <passo>"; as bolhas agora
  mostram *negrito*, _itálico_ e ~riscado~ como no WhatsApp.
- Funis desta etapa: **2 · Acompanhamento do pedido** (2.1 pagamento confirmado, 2.2 ajuda em 10 min
  eSIM/chip, 2.3 lembrete 24 h, 2.4 último 3 dias) e **3 · Contrato** (3.1 contrato no e-mail em 10 min,
  3.2 lembrete 2 h, 3.3 último 24 h, 3.4 contrato assinado — versão dia ou madrugada). Migração **0021**.
- Próximos: funil 4 (QR code no "Ativar linha" + linha ativa + Comunidade), 1 (PIX + cupom), 5
  (indicação), 6 (inadimplência).

## D52 — Funil 4 · Linha ativa: QR code do eSIM pelo painel, "Instalei" e pós-venda (02/12/2026)

- O QR code **continua sendo gerado à mão no sistema da Vivo**. No pedido ativado (eSIM) há o card
  **"📲 QR code do eSIM"**: o dono sobe o **PDF que a Vivo gera** (ou uma imagem) e o sistema manda pelo WhatsApp oficial com o passo a
  passo (iPhone/Android) e os botões **"Instalei"** e **"Preciso de ajuda"** (mensagem com imagem e
  botões com o PDF anexado, dentro da janela de 24 h). Conversa fechada → sai o modelo **"eSIM pronto"** com o botão
  **"Receber QR code"**; o QR vai quando o cliente tocar. O arquivo fica cifrado (`esim_qr_codes`) e é
  apagada 30 dias depois de entregue. Migração **0022**.
- **4.1** "Conseguiu instalar?" 2 h depois do QR, se não tocou em "Instalei".
- **4.2** "Sua linha está ativa": chip físico ao clicar "Ativar linha"; eSIM quando o cliente toca em
  "Instalei". Botões **Área do Cliente** (link rastreado que já entra na área do pedido) e **Entrar na
  Comunidade** (grupo só de avisos; o botão aponta para gigachip.com.br/comunidade, que redireciona — a Meta não aceita link do WhatsApp em botão).
- **4.3** "Tudo funcionando?" 3 dias depois de ativar (8h–22h). "Tudo ótimo" → resposta automática e
  a conversa vai para Resolvidas (o convite de indicação entra aqui no funil 5); "Tive um problema" →
  Não lidas.
- Os botões são reconhecidos **pelo celular** (não por um cliente só): a mesma pessoa pode ter
  comprado linhas para a família.

## D53 — Funil 1 · PIX não pago com cupom de 10% por link (02/12/2026)

- Passos (Painel → Funis, seção "PIX não pago"): **1.1** "Seu PIX está pronto" (10 min, utilidade);
  **1.2** cupom de **10% OFF só na 1ª mensalidade** (1 h, vale 24 h, marketing); **1.3** "cupom acaba
  em 4 horas"; **1.4** pedido expirou (48 h) com o cupom **guardado por 3 dias**; **1.5** "O que
  faltou?" com botões O preço / Dúvida sobre a Vivo / Vou comprar depois (a resposta cai em Não lidas).
- **Sem código de cupom**: o botão "Pagar com 10% OFF" aplica o desconto na hora do toque — o sistema
  troca o valor **só da 1ª cobrança** no Asaas (a assinatura dos meses seguintes continua cheia) e em
  `payments.amount_cents` (o aviso do Asaas confere o valor pago). O desconto é sobre o **plano** (a
  Watch TV continua cheia). A página de pagamento mostra "🎁 Cupom de 10% OFF aplicado". Cupom vencido
  sem pagamento → o valor volta ao normal sozinho.
- **"Refazer com 10% OFF"** (pedido expirado): cria um pedido novo com os **mesmos dados** (plano, tipo
  de chip, Watch TV, PIX/cartão), já com o cupom, e abre o pagamento. Tocar de novo abre o mesmo pedido.
- Para de mandar se o cliente pagou, fez outro pedido ou respondeu. Tabela `order_discounts`
  (migração **0023**), que também vai servir para a indicação e a inadimplência.

## D54 — Funil 5 · Indicação por link pessoal (02/12/2026)

- Cada cliente com linha ativa tem um **link pessoal** (`gigachip.com.br/i/<código>`, ex.: `ana7k2`),
  na **Área do Cliente** (card "Indique e ganhe 20%": copiar e mandar no WhatsApp, amigos e desconto
  ganho) e nas mensagens. Quem abre o link fica marcado por **30 dias** naquele aparelho; na compra, o
  pedido guarda quem indicou (`orders.referred_by`). **Sem cupom: o amigo paga o valor cheio.**
- Quando a linha do amigo é **ativada**, quem indicou ganha **20% na fatura em aberto** (a próxima
  mensalidade pendente no Asaas; uma fatura por indicação). Sem fatura em aberto ainda, o desconto
  fica guardado e entra na próxima. Sai sozinho o aviso **"Seu amigo ativou! Você ganhou 20%"**.
- Mensagens: **5.1** "Indique e ganhe" 7 dias depois de ativar — ou **na hora**, de graça, como resposta
  ao "Tudo ótimo" do "Tudo funcionando?"; **5.3** lembrete aos 30 dias. Botão "Compartilhar meu link"
  abre o WhatsApp do cliente com a mensagem pronta.
- Painel → pedido: card **"🤝 Indicação"** mostra quem indicou e se os 20% já entraram; dono/admin
  pode **vincular na mão** (código do link ou celular de quem indicou) quando o amigo comprou em outro
  aparelho. Ninguém indica a si mesmo. Migração **0024**.

## D55 — Funil 6 · Inadimplência: avisos por fatura vencida e 20% no último dia (02/12/2026)

- Por **fatura vencida** da tela Inadimplência (só cobranças de linha, com o valor mínimo configurado),
  para **clientes que compraram pelo site** (celular e aceite de WhatsApp do cadastro). Clientes antigos
  da planilha ficam de fora por enquanto (dá para incluir depois com o celular do Asaas).
- **6.1** fatura vencida (1 dia: "pague hoje para não bloquear"), **6.2** linha bloqueada (quando o dono
  clica "Bloqueei na Vivo"), **6.3** 3 dias (com botão "Preciso negociar"), **6.4** última chance com
  **20% OFF só hoje** (5 dias; **1 vez a cada 12 meses** por cliente), **6.5** "Pagamento recebido, já
  pedimos a liberação" (só para quem pagou estando bloqueado). Botões abrem a fatura no Asaas.
- Cada aviso sai **no seu dia de atraso** (ou no seguinte, se o horário não deixou): ligar o funil não
  dispara avisos de faturas antigas. Avisos das 8h às 22h; o cliente respondeu → param.
- O 20% é aplicado **no toque** (muda o valor da fatura no Asaas e no sistema); fim do dia sem pagar →
  volta ao valor normal. Registro por fatura em `wa_overdue_sends` (migração **0025**).

## D56 — Tela Pedidos mais limpa: "Em aberto" por padrão e arquivo separado (07/12/2026)

- Ao abrir **Pedidos**, aparece **"Em aberto"**: prontos para ativar, pendência, em ativação, cliente
  concluindo, aguardando pagamento **só nas primeiras 24 h** e ativados **nos últimos 7 dias** — nessa
  ordem (o que precisa do dono vem primeiro).
- **Arquivo (expirados e cancelados)**: expirados, cancelados, rascunhos e aguardando pagamento há mais
  de 24 h. Nada é apagado, só sai da frente.
- Filtros continuam (Prontos para ativar, Cliente concluindo, Aguardando pagamento (24 h), Pendência,
  Ativados — todos). A **busca** (número, nome ou e-mail) procura em **todos** os pedidos.

## D57 — Visão geral nova (07/12/2026)

- Abre em **Hoje**. Topo com saudação pela hora, data e quantas coisas esperam; período (Hoje, 7 dias,
  30 dias, Personalizado) vale para a tela toda.
- **4 cartões**: Faturamento (em destaque, colorido), Vendas novas — os dois com mini gráfico e "↑/↓ %
  vs período anterior" (comparação justa: hoje até agora × ontem até a mesma hora) —, Receita mensal
  recorrente (só as linhas vendidas pelo painel: mensalidade do pedido + Watch TV ativa; as da planilha ficam de fora) e Linhas ativas.
- **Gráfico de receita** em área com linha suave: "Hoje" acumulado hora a hora × ontem (tracejado);
  períodos maiores dia a dia × período anterior. Detalhe ao passar o mouse/tocar; tabela para leitores
  de tela.
- **Para fazer agora** (só o que está pendente, inclui conversas não lidas), **Últimas vendas** e
  **Resumo** (em atraso, linhas bloqueadas, números disponíveis com aviso de repor, recebido desde o
  início). Funil de vendas, "o que mais vende" e WhatsApp/funis ficaram de fora a pedido (mais simples).

## D58 — Pedidos e detalhe do pedido no visual novo (08/12/2026)

- **Lista**: cada pedido em uma linha-cartão com a inicial do cliente, nome, número, plano, eSIM/chip e
  valor por mês; etapas como selos com nome (eSIM/Chip, Contrato, Identidade — verde feito, amarelo
  aguardando, vermelho problema) só depois do pagamento; situação e "há quanto tempo". "Prontos para
  ativar" ficam destacados em azul.
- **Detalhe**: cabeçalho com o cliente, número, plano, valor/mês e botão "Conversar no WhatsApp";
  faixa **Próximo passo** (o que falta para o pedido andar); etapas com ícones e datas; duas colunas —
  à esquerda o que fazer (Ativar linha, QR code, Contrato, Identidade, Watch TV, Histórico), à direita
  fixos Cliente, Plano e pagamento, Aparelho/chip e Indicação. Ações e permissões continuam as mesmas.

## D59 — Menu "⋮" do pedido (cancelar, reembolsar, avançar) e detalhe reorganizado (08/12/2026)

- Na lista e no detalhe, o **⋮** abre: Abrir pedido; **Avançar etapa** conforme a situação (Ativar linha
  · "Assinou fora? Avançar etapa" · Resolver pendência); **Marcar como cancelado** (cliente cancelou o
  plano) e **Marcar como reembolsado** — só dono e administrador, com **motivo obrigatório** (fica no
  histórico e na auditoria) e confirmação.
- Cancelar/reembolsar: **apaga a assinatura no Asaas** (para de cobrar), cancela cobranças pendentes e
  a Watch TV, e a linha ativa vai para **"Cancelar na Vivo"** (tela Linhas). **A devolução do dinheiro
  é feita pelo dono no Asaas** (o sistema não mexe em dinheiro). Agora um pedido **ativado** também pode
  ser cancelado/reembolsado pela equipe (regra em `lib/domain/order-status.ts`).
- Detalhe: cartões com ícone e selo de situação; dados em lista "rótulo → valor" com botão de copiar
  (e-mail, celular); Contrato antes de Identidade; **Histórico fechado** (abre ao tocar).
- Ativar linha (D60) em passos (número → chip → valores) e números do aparelho (IMEI, EID, ICCID) já abertos no detalhe para dono, administrador e ativador, com botão de copiar (cada abertura fica na auditoria como "ver_dados_aparelho").
- QR code do eSIM (D60): andamento em 3 passos (enviado → entregue → instalou) e área para arrastar o PDF da Vivo, que recolhe depois do envio.
- Corrigido: "vincular indicação na mão" gravava a auditoria numa coluna que não existe (dava erro).

## D61 — Linhas: menu ⋮ e "Liberar para venda" (dez/2026)

- Cada linha tem um menu ⋮: Editar linha, Abrir pedido, Ver na planilha e **Liberar para venda**
  (só dono e administrador, com motivo).
- Liberar para venda: para revender o número de um cliente que parou de pagar (ou cancelou). A linha
  volta a **Disponível** (some cliente, ICCID, Smart-Dados, ativação, venda, valor e vencimento) e já
  aparece no "Ativar linha". Se o número estava num pedido em aberto, o pedido é **cancelado antes**
  (mesmo caminho do ⋮ dos pedidos: a assinatura do Asaas para de cobrar).
- Na planilha do gestor: Cliente = "Disponível", colunas da venda em branco e a formatação copiada do
  número disponível mais próximo (sai o vermelho do bloqueio). Login, Número, Plano PJ e Forma de
  pagamento não mudam. Novo momento nas regras de Configurações: **"Ao liberar o número para venda"**
  (ex.: coluna Gestor → "Falta Ativar").
- Auditoria `liberar_linha` com o motivo e o pedido (sem nome do cliente nem dados do chip).
- Busca de Linhas também acha o número digitado com máscara ("(87) 98106-4314").
- Pedido: CPF completo já aberto para dono/administrador/ativador, com auditoria (`revelar_cpf`).

## D62 — Inadimplência: "Dar baixa" (dez/2026)

- Botão **Dar baixa** em cada cliente (Bloquear e Bloqueadas), para dono, administrador e financeiro,
  com motivo: cancelou, pagou por fora, número vendido para outro, cobrança que não é de linha, outro.
- O cliente sai das listas, dos contadores (menu, Visão geral) e do funil de cobrança no WhatsApp; as
  cobranças dele ficam como `baixado` (migração 0026). Cobranças novas desse cliente também entram como
  `baixado` até alguém clicar em **Desfazer** na seção "Baixados". Nada é alterado no Asaas (lembrete
  na tela para cancelar a assinatura lá quando o cliente cancelou).
- Opcional (dono/administrador): **liberar o número para venda** na mesma hora (mesmo caminho do D61).
- Auditoria `inadimplencia_baixa` / `inadimplencia_baixa_desfeita`.

## D63 — Painel sem a tela "Não conseguimos carregar" no meio do atendimento (dez/2026)

- Conversas não recarrega mais a tela toda a cada 8 s: a cada 5 s pergunta ao servidor se algo mudou
  (uma consulta pequena) e só então atualiza. Se o banco demorar, ignora e tenta na próxima volta.
- O texto que está sendo escrito na resposta fica guardado no navegador (por conversa) e volta se a
  tela recarregar ou der erro; some quando a mensagem é enviada.
- Erro no painel: tenta de novo sozinho (0,8 s, 2 s, 4 s, 8 s) mostrando só "Reconectando…"; a tela
  de erro com botão só aparece se continuar falhando.
- Banco: leitura que falha por conexão caída ou recusada pelo pooler também é repetida numa conexão nova.
- Integrações: resumo no topo (quantos serviços configurados e se o banco está atualizado), cartões
  compactos e as instruções técnicas recolhidas em "Como configurar".

## D64 — Menu lateral do painel (dez/2026)

- Itens em seções: **Dia a dia** (Visão geral, Pedidos, Conversas, Linhas, Inadimplência),
  **Vendas** (Funis de WhatsApp) e **Gestão** (Equipe, Integrações, Configurações).
- Página atual com fundo azul claro e barrinha à esquerda; contadores vermelhos (Conversas em verde).
- "Recolher menu" (só no computador) deixa apenas os ícones; a escolha fica guardada no navegador.
  Recolhido, um pontinho no ícone avisa que há pendência.
- Atalho "Abrir o site" no rodapé do menu.
- O contador de Inadimplência no menu não conta mais clientes que receberam baixa (D62).

## D65 — "Lembrar este computador por 30 dias" no 2FA (dez/2026)

- Na tela do código do 2FA há a caixa "Lembrar este computador por 30 dias" (vem marcada). Marcada,
  o navegador recebe um cookie próprio (httpOnly, só do painel) e, por 30 dias, entrar com e-mail +
  **senha** certos nesse navegador não pede o código. A senha continua sempre obrigatória e a sessão
  continua durando 12 h.
- No banco fica só o hash do token (`staff_trusted_devices`, migração 0027). Cada entrada sem código
  fica no registro de auditoria (`staff_login_computador_lembrado`).
- Trocar a senha (link "esqueci a senha") faz todos os computadores lembrados pedirem o código de
  novo. Em Equipe, o dono vê quantos computadores cada pessoa tem lembrados e pode clicar em "Esquecer".
- Não marcar em computador público ou de outra pessoa.

## D66 — Modo escuro do painel (dez/2026)

- Botão no menu lateral: Tema claro → Tema escuro → Tema automático (segue o computador/celular).
  A escolha fica no navegador. A tela de entrar/2FA e o site continuam claros.
- O arquivo `app/painel/tema-escuro.css` é GERADO por `npm run tema:escuro` a partir dos .css do
  painel (fundos claros viram escuros, textos escuros viram claros, as cores da marca ficam). Mexeu
  em algum .css do painel? Rode o comando; o teste `tema-escuro` acusa se esquecer.
- O tema é aplicado antes de a tela aparecer (sem piscar branco).
- Escuro "azul-marinho" (escolhido pelo dono entre suave, grafite e marinho): fundo azul bem escuro (não quase preto), texto sem branco puro e cores fortes um
  pouco mais calmas — cansa menos a vista em horas de atendimento.

## D67 — Ativou no número errado: "Trocar número" e "Desfazer cancelamento" (dez/2026)

Caso real: o dono ativou um cliente no número errado e usou "Liberar para venda" nesse número. O
Liberar cancelou o pedido (ainda ativo) e apagou a assinatura do Asaas — o pedido sumiu da lista.

- **Liberar para venda** num número ligado a pedido ativo agora mostra um aviso vermelho, aponta
  para "Trocar número" e só continua se a pessoa marcar "o cliente cancelou de verdade". Sem a
  caixa, o servidor recusa (o pedido não é cancelado).
- **Trocar número** (pedido ativado → cartão "Linha ativada"; dono, administrador e ativador): a
  venda (pedido, ICCID, valores, datas) passa para o número escolhido e o errado volta para
  Disponível, no painel e na planilha. O pedido e a cobrança não mudam. Opcional: e-mail para o
  cliente com o número certo. Aceita número do estoque ou número já preenchido na planilha com o
  nome do cliente.
- **Desfazer cancelamento** (pedido → ⋮; dono e administrador): pedido cancelado há até 30 dias e
  já pago volta para onde estava (ativado volta para "Pronto para ativar", para usar "Ativar linha"
  com o número certo). Se a assinatura do Asaas foi apagada junto, a caixa "Refazer a cobrança
  mensal" (marcada) cria uma nova assinatura com o mesmo valor e dia de vencimento — só quando o
  dono confirma. No cartão, o cliente recebe o link da fatura e cadastra o cartão de novo.
- O e-mail "Sua linha está ativa" é por número ligado ao pedido: ao ativar de novo (ou trocar), o
  cliente recebe o número certo.
- Tudo fica no registro de auditoria (`pedido_reaberto`, `trocar_numero`).

## D68 — Equipe envia os dados do aparelho pelo cliente (2026-12-08)

Quando o cliente não consegue anexar o print do *#06# (eSIM) ou a foto da embalagem do chip e manda
pelo WhatsApp, o dono/admin/ativador abre o pedido → cartão do aparelho → "Cliente mandou pelo
WhatsApp? Enviar por ele". Anexa a imagem (os números são lidos no navegador e conferidos), e o
sistema segue o mesmo caminho do formulário do cliente: grava cifrado, marca o aparelho como
confirmado e, com o pagamento confirmado, o contrato vai para o e-mail do cliente. O fluxo D28 não
muda. Só vale para pedidos em andamento/pendência ainda sem os dados. Registro em `audit_log`
(`aparelho_enviado_pela_equipe`) sem os números.

## D69 — Pedidos: aba "Esperando o cliente (+5 dias)" e "Aguardando pagamento" depois de 24 h (2026-12-09)

Substitui a divisão de abas do D56. Regra em `lib/domain/order-views.ts` (mesma regra em SQL em
`lib/server/admin.ts`).

- **Em aberto** (padrão): pronto para ativar e cliente concluindo **há até 5 dias**, em ativação,
  pendência, Pix gerado **nas primeiras 24 h** e ativados nos últimos 7 dias.
- **Esperando o cliente (+5 dias)**: pronto para ativar há mais de 5 dias (conta de quando ficou
  pronto) ou cliente concluindo há mais de 5 dias (conta do pagamento) — o cliente ainda não mandou o
  que falta. Quando o pedido anda, volta sozinho para a aba certa. Não entram no contador do menu nem
  no "Prontos para ativar" da Visão geral.
- **Aguardando pagamento**: Pix gerado há mais de 24 h e ainda não pago. Em 48 h expira sozinho
  (já existia) e vai para o **Arquivo**.
- **Arquivo**: expirados, cancelados e rascunhos.
- Só **5 abas**: Em aberto, Esperando o cliente (+5 dias), Aguardando pagamento, Ativados e Arquivo.
  "Prontos para ativar", "Cliente concluindo" e "Pendência" saíram (o "Em aberto" já vem nessa
  ordem); os atalhos da Visão geral ainda abrem a lista filtrada, com "ver todos em aberto". A busca
  continua procurando em todos os pedidos. O tempo mostrado em cada pedido conta desde que entrou na
  etapa (pronto, pago ou ativado).

## D70 — Foto do chip/print que o celular não abre (HEIC) (2026-12-09)

Clientes no Android não conseguiam enviar a foto ("Não conseguimos processar a imagem"): a câmera
de muitos celulares salva em HEIC, que o navegador do Android não abre para reduzir. Agora:
- O celular tenta abrir a foto de dois jeitos; se não conseguir, envia a **foto original** (até 3,8 MB).
- O servidor aceita HEIC/HEIF **só** na foto do aparelho/chip (documentos e selfie continuam PNG,
  JPG ou WEBP). No painel, a foto HEIC é baixada para abrir no computador.
- Se nem assim der, a mensagem orienta: abrir a foto na galeria, tirar um print da tela e enviar o
  print. A leitura automática dos números não quebra a tela; o cliente digita olhando a foto.

## D71 — Painel mais rápido (2026-12-09)

Medido numa versão de produção local, cada tela aberta disparava em segundo plano o
pré-carregamento de todas as telas do menu e dos pedidos da lista — umas **40 consultas extras ao
banco por tela**, que disputavam o banco (plano gratuito) com o clique de verdade.
- Links do painel **sem pré-carregamento** (`app/painel/link.tsx`). O clique mostra a tela de espera
  na hora e os dados chegam em seguida: **1 pedido ao servidor por clique**.
- Contadores do menu não seguram mais a tela: chegam logo depois.
- Detalhe do pedido: as ~10 consultas rodam **ao mesmo tempo** (antes, uma depois da outra).
- **Integrações → Velocidade do banco**: mostra onde roda o servidor, onde está o banco e quanto
  demora cada consulta e uma conexão nova — para achar demora de distância entre os dois.
- Consulta que passar de 1 s vai para o log da Vercel (só o começo do texto, sem valores).

## D73 — Site só com PIX (2026-12-09)

A pedido do dono, compras novas só aceitam **PIX**: a opção de cartão saiu do formulário (o PIX
já vem escolhido) e o servidor recusa cartão mesmo num envio forjado. Textos do site (planos,
passo a passo e dúvidas) agora falam só em PIX. **Quem já paga no cartão continua igual** (fatura,
Área do Cliente e painel seguem tratando cartão).

## D74 — Depoimentos em vídeo na página inicial (2026-12-11)

- O dono sobe o vídeo no **YouTube** (Shorts ou "Não listado") e cola o link em **Painel →
  Configurações → Depoimentos em vídeo**, com o nome do cliente e uma frase opcional. Dá para
  mudar a ordem e tirar vídeos; salvar grava auditoria. Sem migração (fica em `app_settings`).
- No site, a seção "Quem já é Gigachip" aparece logo depois dos planos, com cartões em pé (9:16)
  numa faixa que arrasta para o lado. Só a capa carrega com a página; o vídeo do YouTube
  (youtube-nocookie) entra quando o visitante toca. Lista vazia = seção some.
- Aceita links youtube.com/shorts, youtu.be, watch?v=, embed e live. Até 30 vídeos.
- **O nome do cliente não aparece no site** (pedido do dono): o campo vira "Identificação (só no
  painel)", opcional. O cartão mostra o selo "Cliente Gigachip" e a frase, se houver.
- Visual (refeito a pedido do dono, seção mais baixa): faixa azul da marca; no computador,
  textos e botão "Quero contratar" à esquerda e vídeos à direita; no celular, um embaixo do outro
  com o botão depois dos vídeos. Setas e pontinhos aparecem só quando os vídeos não cabem.
- Os vídeos **passam sozinhos a cada 4 s** (o pontinho ativo enche como barrinha) e voltam ao
  primeiro depois do último. Só quando a seção está na tela e os vídeos não cabem; pausa com o
  mouse em cima, por 8 s depois de a pessoa tocar/arrastar/clicar, de vez quando um vídeo começa
  a tocar, e não roda para quem pediu "menos movimento" no aparelho.

## D72 — Indique e ganhe R$ 50 (2026-12-09)

Substitui os 20% de desconto por indicação. Pedido do dono:
- Cada amigo que **ativa a linha** pelo link de quem indicou vale **R$ 50**, liberados **7 dias depois
  da ativação** (se o pedido for cancelado/estornado nesse prazo, a recompensa é cancelada).
- Só indica quem tem **linha ativa**. O amigo indicado paga o **valor cheio**.
- Na **Área do Cliente**: link pessoal (`/i/<código>`, cookie de 30 dias), botão de WhatsApp, lista
  dos amigos indicados com a situação, saldo e "a liberar".
- O cliente escolhe usar o saldo como **desconto na próxima mensalidade** (aplicado na cobrança do
  Asaas; a fatura nunca fica abaixo de R$ 5 — a sobra continua no saldo) ou **receber por Pix**.
- **Pix é pago à mão pelo dono**: aparece em Painel → Indicações → "Pix para pagar"; o dono faz o
  Pix pelo banco e marca "Paguei". O sistema nunca move dinheiro sozinho. A chave Pix é cifrada;
  abrir a lista grava auditoria.
- O banco impede resgatar mais do que o saldo (gatilho com trava).
- Recompensas antigas de 20% ainda pendentes viraram R$ 50 disponíveis.
- Página pública **/indique** explica o programa; link no menu do site.
- Avisos de WhatsApp com modelos novos (`_50`), que precisam ser aprovados pela Meta em Funis.
- **Página inicial** (pedido do dono, para atrair quem quer contratar para indicar): bloco azul
  "Indicou, ativou, ganhou." depois de "Por que a Gigachip", com um **simulador** (1 a 10 amigos →
  quanto ganharia, escrito "Simulação"), botões "Quero ser cliente e indicar" e "Como funciona"; e o
  selo "INDIQUE E GANHE R$ 50" na faixa de benefícios do topo. A página **/indique** usa o mesmo
  visual: topo azul com o simulador, linha do tempo dos 4 passos, "desconto ou Pix" e regras.

## D75 — Área do Cliente com visual de painel (2026-12-19)

- Mais larga no computador: o cartão do plano e **Minhas faturas** lado a lado; embaixo, o
  **Indique e ganhe** em azul (mesmo estilo da página inicial), na largura toda.
- Faturas: a fatura em aberto/vencida aparece em **destaque** (valor grande, vencimento e botão
  de pagar); sem nada em aberto aparece "Tudo em dia!" com o próximo vencimento; as pagas ficam
  num **histórico** compacto. O aviso de fatura vencida no topo tem o botão "Pagar agora".
- Indique e ganhe: link com "Copiar", botão "Mandar meu link no WhatsApp", contadores (indicados
  e ativaram), cartão do **saldo** com desconto/Pix e as listas de indicações e do que já usou.
- Página **/indique**: no topo, no lugar do simulador, uma **animação** de celular (você manda o
  link → amigo responde → ativa → "+ R$ 50 no seu saldo"), só CSS, parada para quem pede menos
  movimento.

## D76 — Documentos pelo WhatsApp e avisos por e-mail (2026-12-19)

- **Anexar documentos e avançar**: a opção do pedido (antes "Assinou fora do sistema?", D46) virou
  "Cliente mandou os documentos pelo WhatsApp ou assinou fora? Anexar e avançar". Além do motivo e
  do PDF opcional do contrato, aceita **fotos do documento (frente e verso) e selfie**. As fotos
  são reduzidas no navegador, guardadas **cifradas** como as do cliente (identity_files, 90 dias) e
  aparecem no cartão "Identidade" do pedido (abrir fica na auditoria). Só dono/admin; auditoria
  `contrato_assinado_fora_do_sistema` registra quais fotos foram anexadas (sem conteúdo). O fluxo
  D28 continua o mesmo para o cliente; isto é a saída manual quando a assinatura online falha.
- **Avisos por e-mail para o dono**: Configurações → "Avisos por e-mail" (endereço guardado em
  app_settings, com botão de teste). Primeiro aviso: **cliente pediu o Pix da indicação** (nome,
  valor e link do painel — sem chave Pix nem dados sensíveis). Depende do envio de e-mails (Resend)
  configurado na Vercel.

## D77 — Renovações separadas das vendas novas (2026-12-20)

Na 1ª renovação, o gráfico da Visão geral subiu sem dizer o que era e pareceu erro. Agora:
- **Faturamento** mostra "R$ X em vendas novas · R$ Y em renovações" (quando houver renovação).
- **Gráfico "Receita"**: o subtítulo diz "N vendas novas · N renovações" e o detalhe ao passar o
  mouse mostra a renovação separada (linha roxa).
- **"Últimos pagamentos"** (antes "Últimas vendas") lista vendas novas e renovações, com a etiqueta
  "Venda nova" ou "Renovação · 2ª mensalidade".
- **Pedido → Plano e pagamento**: lista "Mensalidades" (1ª = venda nova; seguintes = renovação),
  com vencimento, data do pagamento e situação; o selo do cartão mostra "N renovações".
Renovação = pagamento confirmado que não é a 1ª mensalidade (`payments.is_first_payment = false`).

## D78 — Teste grátis de 24 horas (2026-12-22)

Pedido do dono, para quem quer testar antes de contratar. Ativação **manual** na Vivo (até 2 h).
- **Site**: página **/teste-gratis** (o que é, 4 passos, eSIM × chip físico, dúvidas), faixa "Ainda em
  dúvida? Teste grátis por 24 horas" na página inicial, selo na faixa de benefícios e link no menu.
  Aviso claro: no **chip físico**, se a pessoa não contratar, o chip fica **inutilizável**.
- **Pedido** em **/teste-gratis/pedir** (3 etapas): nome, WhatsApp, e-mail, eSIM ou chip físico,
  plano de interesse (opcional) e caixinha "entendi" → no eSIM, o guia animado do *#06# e o print;
  no chip físico, a foto do verso → "Pedido recebido: ativação manual em até 2 horas, chamamos no
  WhatsApp". Dá para enviar sem a imagem e mandar depois pelo WhatsApp.
- Proteções: campo anti-robô, até 5 pedidos por conexão por dia, um pedido aberto por WhatsApp
  (repetido não duplica), imagem **cifrada** (free_trial_images, 90 dias), abrir a imagem fica na
  auditoria; só dono/admin/ativador veem a imagem.
- **Painel → Teste grátis** (menu com contador: novos + testes que passaram das 24 h): abas Novos,
  Testando e Finalizados; "Chamar no WhatsApp" com mensagem pronta, "Liberei o teste" (começa as
  24 h, número da linha opcional), "Virou cliente" ou "Não contratou" (motivo); avisos de pedido
  esperando mais de 2 h, de teste que acabou e de WhatsApp que já pediu teste antes; conversão
  dos últimos 30 dias.
- Aviso por **e-mail** ao dono (Configurações → Avisos por e-mail) a cada pedido novo, sem
  telefone, e-mail ou imagem.
- Migração **0029** (`free_trials`, `free_trial_images`).
- A página /teste-gratis mostra o **passo a passo da ativação**: o celular animado do *#06# (passa
  sozinho pelos 4 passos, iPhone/Android) e o verso do chip com os 3 passos. A faixa da página
  inicial ficou **escura** (fundo azul-noite, destaques em verde-limão), com os **cartões do eSIM
  (QR code) e do chip físico** flutuando, o selo "24h grátis" e "Liberado em até 2h" (escolhido
  pelo dono entre 3 opções; o celular animado foi descartado). O fundo é o mesmo da seção "Por que
  a Gigachip" (escuro de ponta a ponta, sem cartão arredondado).

## D79 — Teste grátis: um por pessoa (2026-12-22)

Para ninguém pedir teste várias vezes (principalmente no eSIM), o site bloqueia novo pedido se já
houve um teste antes — em qualquer situação e época — com:
- o mesmo **WhatsApp** ou o mesmo **e-mail** (conferido já na 1ª etapa, antes de preencher o resto);
- o mesmo **aparelho** (EID/IMEI) ou o mesmo **chip** (ICCID): os números são lidos do print/foto no
  navegador (o mesmo OCR da ativação) e o servidor guarda só uma "impressão digital" (HMAC) — nunca
  o número; quem ativa continua vendo o número na imagem;
- a mesma **imagem** enviada de novo.
Pedido ainda aberto mostra "Já estamos com o seu pedido". Quem já testou vê "Você já fez o seu teste
grátis", com "Ver os planos" e "Falar no WhatsApp". Limite por conexão caiu para 3 pedidos por dia.
No painel, o pedido mostra "aparelho/chip identificado" quando os números foram lidos. Migração 0030.

## D80 — Logo nova "GIGACHIP LTDA" (2026-12-22)

A pedido do dono, a logo do site e do painel passou a ser a versão com "LTDA" (enviada com fundo
preto; o fundo foi tirado preservando o brilho das bordas → PNG transparente em
`public/logo-gigachip.png`). Como é mais comprida, os tamanhos foram ajustados: no topo do site fica
um pouco menor entre 1024 e 1279 px de largura e, no painel, a logo do menu ficou com 22 px de altura.

## D81 — Passagem entre os blocos da página inicial (2026-12-22)

Para a troca de cor entre um bloco e outro não ficar "seca", o dono escolheu (entre 6 opções) o
**recorte arredondado com seta**: no meio da borda de cima do bloco, a cor do bloco anterior desce
num arco e mostra uma seta para baixo ("continue rolando"), na cor do próprio bloco. Usado nas
passagens planos → teste grátis → depoimentos, "Por que a Gigachip" → indicação, e dúvidas →
chamada final (depoimentos → "Por que a Gigachip" ficou reto, a pedido do dono). O **rodapé** fica reto, sem recorte (pedido do dono). Depois do topo também não há
recorte: a faixa de benefícios já faz a passagem. Classe `.gc-onda` em
`app/(site)/site.css`; o recorte não mexe no espaçamento do conteúdo e não estica em telas largas.

## D82 — "Teste grátis 24H" mais chamativo no menu do site (2026-12-24)

O dono escolheu (entre 3 opções) o **contorno em degradê** (verde → ciano → azul) com um **reloginho
girando** e o selo "24H" escuro com letra verde-limão. Só no menu do computador (`.tg-nav` em
`app/(site)/site.css`, link em `components/site/header.tsx`); no celular o item continua como era.
Quem pede menos movimento no aparelho vê o relógio parado.

## D83 — "Indique e ganhe" com selo verde "R$ 50" no menu do site (2026-12-24)

O dono escolheu (entre 3 opções) o **selo verde "R$ 50"** ao lado do "Indique e ganhe" (`.ig-nav` em
`app/(site)/site.css`). Para o menu do computador continuar cabendo com os selos novos (D82 e D83):
espaço entre os itens menor em telas médias, a logo não encolhe mais, "Como funciona" aparece só a
partir de 1536 px e "Dúvidas" a partir de 1280 px (as duas continuam na página inicial e no menu do celular).

## D85 — Conferência automática do pagamento no Asaas (2026-12-26)

Um cliente pagou e o pedido continuou "aguardando pagamento": o painel só sabia do pagamento pelo aviso
(webhook) do Asaas. Agora, além do aviso:

- a rotina confere **a cada 5 minutos**, na API do Asaas, os pedidos que esperam pagamento;
- o pedido tem o botão **"Conferir pagamento no Asaas"** (dono, administrador, ativador e financeiro);
- cobrança paga com valor diferente do pedido **não** é confirmada: a mensagem diz os dois valores. Pago em
  atraso com juros/multa sobre o valor certo é aceito (`originalValue` do Asaas);
- **o site nunca mais responde erro 500 a um aviso já gravado**: o Asaas entrega em fila, e um aviso com
  erro segurava todos os seguintes ("Penalização aplicada" nos logs do Asaas, 26/12). Agora a rotina repete
  sozinha os que falharam, e o problema aparece em Integrações, com a hora do último aviso recebido.

Continua valendo: o pagamento nunca é confirmado pelo navegador nem à mão; a resposta vem da API do Asaas.

## D86 — Aceitar pagamento com valor diferente (2026-12-26)

Um cliente pagou R$ 147,00 num pedido de R$ 149,99 (o valor mudou no Asaas, não no sistema). O sistema
continua **sem confirmar sozinho** um valor diferente. Agora, ao conferir o pagamento, dono e administrador
veem o botão **"Aceitar R$ X e confirmar o pagamento"**: o sistema consulta o Asaas de novo, só confirma se
foi pago exatamente aquele valor, e a troca fica na auditoria e no histórico. A mensalidade do plano não muda.

## D87 — Auditoria: quem usa a linha sem pagar (2026-12-27)

Pedido do dono: cruzar a planilha com o Asaas e tirar um relatório de quem pode estar em atraso e usando o
chip. A Inadimplência parte das cobranças vencidas; a auditoria parte de **cada linha em uso da
planilha** (vendas do site e as antigas, feitas à mão) e procura quem paga por ela. Quem só está no Asaas
(cobranças velhas não apagadas) não aparece. Painel → **Inadimplência → Auditoria** (dono, administrador e financeiro), com download em CSV:

- **Em atraso e usando**; **sem pagamento há mais de 45 dias** (ou estornado); **não achada no Asaas**;
  **pagou a última, mas tem cobrança antiga aberta**; e **mais linhas do que cobranças** no mês.
- Ligação linha ↔ cliente: a já registrada; senão, pelo nome. Nome parecido ou repetido sai com aviso para conferir.
- Nome em **vermelho na planilha** vai para uma lista separada (o gestor marca assim as bloqueadas).
- Só lê: não bloqueia, não cobra, não escreve. Se o Asaas não responder tudo, não mostra relatório incompleto.
- Vale o valor mínimo da D39. Fica na auditoria quem rodou e os totais (sem nomes). Sem migração.

## D88 — Página inicial com visual novo (2026-12-28)

Pedido do dono: site mais bonito e profissional, com claro, escuro e azul. Principais escolhas dele:

- **Topo**: "Use sem medo." de ponta a ponta e, no centro, um **chip 3D azul com a marca da Vivo** (a Gigachip é
  parceira, não operadora, por isso o chip não leva a logo dela). A cada frase ("do filme.", "da live."...) a luz sai
  do contato e acende o app correspondente. **Sem preço no topo**: primeiro o valor, depois o plano.
- Botão principal: **"Conhecer os planos"**; o teste grátis fica em segundo.
- Blocos separados pelo divisor em degrau; planos em formato de chip; mural de apps no rodapé; rolagem suave.
- Fora por escolha dele: tarja nos títulos, blocos que grudam na rolagem, efeito do mouse no topo e pulso atrás do chip.
- Tudo respeita a opção "reduzir movimento" do aparelho.

## D89 — Teste grátis passa de 24 para 3 horas (2026-12-28)

Pedido do dono. O tempo do teste (D78) agora é de **3 horas**, contadas de quando a equipe clica em "Liberei
o teste" no painel. O prazo para liberar (até 2 horas) e a regra de um teste por pessoa (D79) não mudam.

- O número fica só em `lib/domain/teste-gratis-prazo.ts`; site, formulário, painel, e-mail interno e mensagem
  do WhatsApp puxam de lá. Sem migração.
- Teste já liberado antes da mudança continua com o fim que tinha (24 horas).

## D90 — Site proporcional em monitor grande (2026-12-28)

No monitor de 27" (2560 px) o conteúdo parava de crescer e sobrava espaço em branco. Agora a página cresce por
degraus, conforme a largura **e** a altura da janela, até 4K: `--u` no topo (`topo-home.css`) e `--pg` no resto
(`site.css`). Vale para o site e para as telas de compra. Celular, tablet e notebook continuam com o tamanho que tinham.

## D91 — Contrato: queda da conexão com o banco no meio do envio (2026-12-28)

O pedido #66 ficou "Na fila" com `CONNECTION_DESTROYED`: a conexão com o Supabase caiu entre duas etapas do envio.
O envio continua de onde parou (não cria outro contrato), mas só depois de 15 minutos. Agora:

- a gravação de cada etapa da Clicksign é **repetida na hora**, até 3 vezes, se a conexão cair — inclusive a que marca
  o contrato como enviado, para não repetir o e-mail ao cliente;
- se ainda assim falhar, continua em **1 minuto** e **não gasta** uma das 6 tentativas; o painel explica em português.

## D92 — Teste grátis: conferência da foto, números para copiar e passo a passo (2026-12-29)

Pedidos do dono, depois de receber fotos sem EID (celular sem eSIM) e até um print do nosso passo a passo:

- **Sem EID não passa** no eSIM: a imagem é lida na hora e a pessoa vê "Não encontramos o EID do seu aparelho", com o
  caminho para o chip físico. Se o celular mostra o EID e a leitura falhou, ela pode digitar. No eSIM saiu a opção de mandar
  a imagem depois. O servidor confere de novo.
- **Print do passo a passo** é recusado: os números de exemplo ficam em `lib/domain/numeros-exemplo.ts` (o desenho usa os
  mesmos), e a tela do guia ganhou a etiqueta "Exemplo". O IMEI de exemplo também é recusado na ativação paga.
- **"Copiar para a equipe"** no painel: nome, EID e IMEI (eSIM) ou nome e número do chip (físico), num texto só. (Dono, administrador e ativador; fica na auditoria). Ficam cifrados e são apagados quando o
  teste é encerrado. Pedido antigo: os números são lidos da foto na hora. Migração **0031**.
- **Foto errada**: encerra o pedido, abre o WhatsApp pedindo outra foto e libera a pessoa para pedir de novo.
- **WhatsApp**: um botão só, que abre a conversa já com o passo a passo do eSIM (iPhone e Android) ou do chip físico.

## D93 — Painel travando: conexões com o banco (2026-12-29)

O dono reclamou de o painel travar "em alguns momentos". As telas abrem em ~0,05 s no teste; a trava vinha da conexão, e as
duas causas foram reproduzidas com um simulador entre o painel e o banco:

1. **Consultas emendadas.** O pooler do Supabase (Supavisor antes da 2.10, porta 6543) não responde a consultas emendadas na
   mesma conexão (aviso no README do postgres.js). Toda tela que faz mais consultas do que conexões abertas podia travar 6 s.
   Agora `max_pipeline: 1`. Dentro de uma transação isso não vale: **nunca usar `Promise.all` com o `tx`**.
2. **Conexão morta.** A Vercel congela o servidor entre os acessos e a conexão morre sem aviso. A 1ª consulta do clique (sessão)
   era uma gravação: esperava 15 s e dava erro. Agora, sem uso há mais de 12 s, abre conexões novas; a sessão é só leitura
   (repete sozinha), e a espera antes de repetir uma leitura caiu de 6 s para 3 s.

Também: contadores do menu numa ida só, e o "tem novidade?" das Conversas saiu da fila dos cliques
(`/painel/conversas/novidade`). A lista de modelos da Meta aparece da memória e é atualizada por trás. Isso não troca o plano gratuito do Supabase, que tem processador compartilhado: se ainda houver
lentidão, conferir **Integrações → Velocidade do banco** e os avisos `[db]` no log da Vercel.

## D94 — Cartão de crédito com cobrança mensal pelo Mercado Pago (29/12/2026)

O dono quer vender no cartão, com recorrência e dinheiro liberado em até 15 dias. O Asaas não tem antecipação nesta conta;
o Mercado Pago ele já usa. **O Pix continua no Asaas; só o cartão vai para o Mercado Pago (Assinaturas).**

- **Preço:** o cartão custa mais (padrão 5%, arredondado para ,99: R$ 131,99 / 157,99 / 188,99) para cobrir a taxa. Os dois preços
  aparecem antes da compra (Lei 13.455/2017). O servidor calcula o valor; o pedido guarda o preço do cartão, que vai no contrato.
  Liga/desliga e percentual em Painel → Configurações; **nasce desligado** e só liga com as três chaves na Vercel.
- **Cartão digitado no nosso site**, em campos do próprio Mercado Pago (iframes): só recebemos um token de uso único. A página
  deles recusa quem tem conta com e-mail diferente do da compra.
- **Confirmação** só por consulta à API (o aviso assinado diz apenas qual id olhar). Aviso perdido: a rotina confere a cada
  5 minutos. Valor ou moeda diferente não confirma e aparece em Integrações.
- **Sem migração:** usa `subscriptions`/`payments` com provider `mercadopago`. `provider_subscription_id` guarda o estado do cartão
  (vazio, `mp-criando:`, `mp-recusado:` ou o id real); a cobrança é `mp:<fatura>`. Código em `lib/server/cartao.ts`.
- **1ª cobrança recusada:** a assinatura é cancelada lá e o cliente tenta outro cartão. **Mensalidade recusada:** entra na
  Inadimplência; o Mercado Pago tenta de novo e o cliente troca o cartão na Área do Cliente. Se a assinatura for cancelada com a
  linha ativa, o dono recebe um e-mail.
- **Contra teste de cartão roubado:** 6 tentativas por pedido em 24 h e 15 por endereço de internet por hora.
- **Fica só no Pix:** cupom, desconto da indicação na fatura e os 20% da inadimplência (trocam o valor de uma fatura do Asaas).
- **Prazo e taxa** são os da conta do dono no Mercado Pago; o painel mostra o valor líquido e a data de liberação do último pagamento.

Testado com um Mercado Pago simulado (`npm run dev:mercadopago-mock`). **Falta uma compra real de teste** antes de divulgar.

**Motivo da recusa (30/12/2026):** Integrações → Mercado Pago lista os cartões que não passaram em 7 dias, com o motivo e o código
do Mercado Pago (`cartao_recusado` na auditoria). O cliente vê só a mensagem genérica. Chave trocada deixou de aparecer como "cartão recusado".
Para `CC_VAL_433` o painel busca o motivo real na cobrança de validação do Mercado Pago (`/v1/payments/search` pelo número do pedido).
A identificação do aparelho (antifraude) vai nos dois cabeçalhos da documentação, com o `security.js` deles como reserva.

## D95 — Teste grátis escondido, com liga/desliga (30/12/2026)

O dono tirou o teste grátis do site, mas quer poder voltar atrás. Painel → Configurações → **Teste grátis no site** (só o dono;
chave `teste_gratis_site` em `app_settings`, **nasce desligado**, sem migração).

- Desligado: some do menu, do topo, da faixa de benefícios, da seção da página inicial e do rodapé; `/teste-gratis` e
  `/teste-gratis/pedir` levam aos planos; o servidor recusa pedido novo. No topo entra "Sem fidelidade" no lugar.
- Os pedidos que já chegaram seguem no painel. Quem a equipe chamou para mandar outra foto ainda consegue refazer
  (o link do painel leva `?refazer=1` e o servidor confere se a pessoa foi liberada).

## D96 — Teste pago que vira desconto (02/01/2027)

Nenhum teste grátis virou venda: quem pedia sumia no WhatsApp ou só queria usar de graça (muitos menores de idade). O teste passa a
custar **R$ 9,90 no Pix** (valor editável; 0 = grátis) e **o valor sai da 1ª mensalidade** de quem contratar.

- **Filtros:** CPF válido e um teste por CPF; 18 anos ou mais; pergunta "quando quer contratar?"; o pedido só chega à equipe e ao
  e-mail do dono **depois do Pix confirmado** (aviso do Asaas + consulta à API, ou a rotina de 5 em 5 minutos).
- **Depois de pagar**, a pessoa manda a primeira mensagem no WhatsApp. O painel mostra quem já tocou no botão.
- **Não pagou em 24 h:** a cobrança é apagada no Asaas e a foto e os números do aparelho são apagados aqui.
- **Desconto:** mesmo CPF, só no Pix, até 7 dias depois do teste, uma vez. Se aquele pedido expirar sem pagar, vale no próximo.
- **Foto errada:** refaz sem pagar de novo. **Não deu para liberar:** o painel anota a devolução; o estorno é feito pelo dono no Asaas
  (o sistema não movimenta dinheiro).
- **CPF:** guardamos só o código (HMAC); o número vai para o Asaas. Essas cobranças têm referência `teste:<id>` e ficam fora da
  Inadimplência e da Auditoria.
- **Endereços:** `/teste` e `/teste/pedir`; os antigos `/teste-gratis` redirecionam. Com taxa, o site nunca diz "grátis".
- Migração `20270102000032_teste_pago.sql`. Continua **desligado** até o dono marcar em Configurações.
- **Duração:** o teste passa de 3 para **6 horas** (pedido do dono). Quem já está testando mantém o horário marcado quando foi liberado.
- **Mensagem do WhatsApp:** o botão abre o WhatsApp de **atendimento** (não o da API oficial) e já leva o **IMEI e o EID** (eSIM) ou o
  **número do chip** (físico). É uma exceção, pedida pelo dono, à regra de não pôr esses números em links: quem envia é a própria pessoa, com o
  número dela. O CPF continua fora, e a página deixa de mostrar os números depois que o teste é liberado.
