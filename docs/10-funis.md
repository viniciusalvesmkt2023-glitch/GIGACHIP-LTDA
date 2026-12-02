# Funis automáticos no WhatsApp oficial — estrutura aprovada (02/12/2026)

Definido com os sócios antes de implementar (ver D50 em `07-decisoes.md`). Os textos abaixo são
os aprovados; `{nome}` etc. o sistema preenche. Cada texto vira um **modelo** que a Meta precisa
aprovar (categoria *utilidade* sempre que possível; *marketing* onde há oferta).

## Regras de todos os funis

- **Vigia, não metralhadora:** acontece um evento → espera o tempo do passo → **confere de novo** →
  só manda se o cliente ainda estiver parado naquela etapa. Cliente rápido recebe só o essencial
  (economia na API).
- Só para quem marcou o **aceite de WhatsApp** no cadastro (exceto avisos de cobrança de quem já é cliente).
- Cliente **respondeu** → o funil **pausa** e a conversa cai em **Não lidas**.
- **SAIR / "Parar mensagens"** → encerra tudo para o número.
- **Horário:** passos de 10 min (o cliente está comprando agora) saem a qualquer hora; os demais só
  das **8h às 22h** (fora disso, esperam). Ativação feita pelo dono das **9h à 0h**.
- Toque em botão / resposta do cliente abre a **janela de 24 h**: o que sai dentro dela não é cobrado
  (regra atual da Meta) — os funis aproveitam isso (ex.: "Instalei" → "linha ativa" de graça).
- Na Conversas, cada mensagem do funil aparece com etiqueta ("Funil PIX · Cupom").
- Botões de link passam por `gigachip.com.br/f/<token>` para contar o clique.
- **Nunca** CPF, IMEI, EID, ICCID ou documentos nas mensagens. E-mail só mascarado (`jo•••@gmail.com`).
- Os e-mails atuais continuam; o WhatsApp entra junto.
- **Painel → Funis:** liga/desliga cada passo, edita textos (envia para aprovação da Meta), mostra
  enviados / lidos / clicaram / **viraram venda**, custo, e quem está em cada funil (com pausar).

## Botões do WhatsApp no site (D50)

- **Número oficial (88) 99238-6878** (cai em Painel → Conversas): botão de **ativação** do formulário
  (e "preciso de ajuda" do formulário), dúvida no **pagamento** e ajuda na **Área do Cliente**.
- **Site / página de vendas** (dúvidas, topo, rodapé): continua no número de atendimento de antes.
- A mensagem de ativação **não leva mais IMEI/EID/ICCID** (o texto fica guardado no painel e o pedido
  já tem esses dados): leva pedido, nome, plano, tipo de chip, "dados enviados ✅", "contrato assinado ✅".

---

## Funil 1 · PIX gerado e não pago (venda + remarketing)

Pedido expira em 48 h (regra existente). **Cupom de 10% vale só na 1ª mensalidade**; é pessoal, uso
único, preso ao pedido, e vai **por link com o desconto já aplicado** (o sistema muda o valor da
cobrança aberta no Asaas). Sem campo de cupom no site.

| Passo | Quando | Tipo |
|---|---|---|
| 1.1 | 10 min sem pagar | utilidade |
| 1.2 | 1 h — cupom 10% (vale 24 h) | marketing |
| 1.3 | 20 h — cupom acaba em 4 h | marketing |
| 1.4 | 48 h — pedido expirou, cupom guardado | marketing |
| 1.5 | 3 dias — pesquisa "o que faltou?" | marketing |

**1.1** — Oi, {nome}! Seu PIX do *{plano}* está prontinho. 💙 / É só tocar no botão abaixo para pagar.
Assim que o pagamento cair, você já recebe aqui o próximo passo da ativação. / Ficou alguma dúvida?
Me responde aqui. — **[Pagar agora]**

**1.2** — 🎁 *{nome}, liberei um presente para você!* / Um *cupom exclusivo de 10% OFF* na 1ª
mensalidade do *{plano}*. De ~{valor}~ por *{valor_com_desconto}*. / Vale só por *24 horas*. Toque
abaixo, o desconto já vem aplicado. — **[Pagar com 10% OFF]**

**1.3** — ⏰ {nome}, seu cupom de *10% OFF* acaba em *4 horas*. / Depois disso o *{plano}* volta para
{valor}. — **[Usar meu cupom]**

**1.4** — {nome}, seu pedido *{pedido}* expirou porque o pagamento não foi feito. / Mas fica
tranquilo(a): *guardei o seu cupom de 10%* 🎁 / Toque abaixo e refaça seu pedido com os mesmos dados,
em 1 toque. — **[Refazer com 10% OFF]**

**1.5** — Oi, {nome}! Vi que você não finalizou sua linha Gigachip. / Posso te perguntar o que
faltou? Sua resposta me ajuda muito 🙏 — **[O preço] [Dúvida sobre a Vivo] [Vou comprar depois]**
(resposta cai em Não lidas)

## Funil 2 · Acompanhamento do pedido (pagou → dados de ativação)

| Passo | Quando |
|---|---|
| 2.1 | **na hora** que pagou (sempre) |
| 2.2 | 10 min sem dados (eSIM / chip físico) |
| 2.3 | 24 h sem dados (chip físico com "ainda não estou com o chip": "Já pegou seu chip?") |
| 2.4 | 3 dias sem dados — último + destaque no painel |

**2.1** — 🎉 *Pagamento confirmado, {nome}!* / Seja muito bem-vindo(a) à *Gigachip Ltda*. 💙 / Você
acabou de garantir o *{plano}* na rede da *Vivo*, a maior cobertura do Brasil: internet e ligações
para usar o *mês inteiro*, sem susto e sem complicação. 📶 / Agora só falta *1 passo rápido* da sua
parte: a *ativação*. Leva uns 2 minutinhos. / Pedido: *{pedido}* — **[Fazer minha ativação]**

**2.2 eSIM** — Oi, {nome}! Vi que sua ativação ainda não foi concluída. Precisa de uma ajudinha? 🙂 /
É simples: abra o *discador* do celular, digite **#06#* e tire um *print* da tela. Depois é só enviar
no botão abaixo. — **[Enviar meus dados] [Preciso de ajuda]**

**2.2 chip físico** — Oi, {nome}! Vi que sua ativação ainda não foi concluída. Precisa de uma
ajudinha? 🙂 / É simples: tire uma *foto do verso da embalagem do chip*, onde aparece o número que
começa com *89*, e envie no botão abaixo. — **[Enviar meus dados] [Ainda não estou com o chip]**

## Funil 3 · Contrato (dados enviados → assinatura)

O site já avisa na tela que o contrato foi para o e-mail; por isso **não** há mensagem imediata.

| Passo | Quando |
|---|---|
| 3.1 | 10 min depois do envio do contrato, só se não assinou |
| 3.2 · 3.3 | 2 h e 24 h: lembretes curtos (24 h → destaque no painel) |
| 3.4 | **na hora** que assinou (sempre) — versão dia (9h–0h) ou madrugada (0h–9h) |

**3.1** — 📄 {nome}, enviamos o seu *contrato* para o e-mail *{email_mascarado}*. / Ele é o *último
passo* para liberarmos a sua linha, e é rapidinho: você confirma com uma foto do documento e uma
selfie, direto pelo celular. / ✅ É apenas o registro da sua compra / ✅ *Sem fidelidade*: você é
livre para cancelar quando quiser / Não encontrou? Confira a caixa de *spam* ou *promoções*. —
**[Já assinei] [Não recebi o e-mail]** ("Não recebi" → Não lidas)

**3.4 dia · eSIM** — ✅ *Tudo certo, {nome}! Você concluiu todos os passos.* / Agora é com a gente:
seu pedido já foi enviado para ativação na *Vivo*. Em até *2 horas* você recebe aqui mesmo o *QR code
do seu eSIM* para instalar a linha. 📲 / Fique de olho nesta conversa! 💙

**3.4 dia · chip físico** — (igual) ... Em até *2 horas* liberamos a sua linha e avisamos aqui para
você *colocar o chip no celular*. 📲 / Fique de olho nesta conversa! 💙

**3.4 madrugada (0h–9h)** — ✅ *Tudo certo, {nome}! Você concluiu todos os passos.* / Seu pedido já
está na *fila de ativação da Vivo*. Nossa equipe começa às *9h* e até as *11h da manhã* você recebe
aqui mesmo o *QR code do seu eSIM* 📲 *(chip físico: "avisamos aqui para você colocar o chip no
celular")* / Pode descansar, a gente cuida do resto! 💙

## Funil 4 · Linha ativa (pós-venda)

- **eSIM:** no "Ativar linha" do painel, o dono sobe o **QR code** → sai a 4.1. O "Instalei" do
  cliente dispara a 4.2 (dentro da janela, de graça). Sem "Instalei" em 2 h → "Conseguiu instalar?".
- **Chip físico:** o "Ativar linha" dispara a 4.2 na hora.

**4.1 (com a imagem do QR)** — 📲 *{nome}, seu eSIM está pronto!* O QR code está acima. / *iPhone:*
Ajustes › Celular › Adicionar eSIM › Usar QR Code / *Android:* Configurações › Conexões › Gerenciador
de SIM › Adicionar eSIM / Depois de instalar, toque em *Instalei* que eu confirmo sua linha. ✅ —
**[Instalei] [Preciso de ajuda]**

**4.2** — 🚀 *Sua linha Gigachip está ativa, {nome}!* / Seu número: *{numero}* / Tudo pelo celular,
na *Área do Cliente*: 📄 ver seu plano e faturas · 💳 pagar com PIX ou cartão · 🔁 2ª via a qualquer
hora / 📢 Entre também na *Comunidade Gigachip*: é um grupo *fechado, só de avisos*. Ninguém manda
mensagem, só a Gigachip, quando tiver algo importante. — **[Área do Cliente] [Entrar na Comunidade]**
(link: https://chat.whatsapp.com/La05SV04hId4jwQw0D5fsN — editável no painel)

**4.3 (3 dias)** — Oi, {nome}! Já faz uns dias que sua linha está ativa. / Está tudo funcionando bem?
Sinal, internet e ligações? 📶 — **[Tudo ótimo 👍] [Tive um problema]** ("Tudo ótimo" → 5.1 na hora;
"Tive um problema" → Não lidas)

## Funil 5 · Indicação (captar clientes novos)

- Cada cliente com linha ativa ganha um **link pessoal** (`gigachip.com.br/i/<código>`), sem cupom.
  Quem abre o link fica marcado por **30 dias** (no mesmo aparelho) como indicado por ele.
- **O amigo paga o valor cheio** (sem desconto e sem faixa no site).
- **Quem indicou ganha 20% de desconto na fatura em aberto** (só nela), **quando a linha do amigo é
  ativada** (pagou, mandou dados, assinou e foi ativada). O sistema muda o valor no Asaas. Mais um
  amigo ativado → mais 20% na fatura seguinte.
- Plano B: o dono pode **vincular a indicação na mão** no pedido (amigo comprou em outro aparelho).
- Painel: quem indicou quem e descontos dados.

**5.1 (após "Tudo ótimo" ou no 7º dia)** — 💙 *{nome}, quer pagar menos na sua mensalidade?* /
Indique a Gigachip para amigos e família: a cada amigo que *ativar a linha*, você ganha *20% de
desconto* na sua mensalidade. 🎉 — **[Compartilhar meu link]** (abre o WhatsApp com: "Estou usando a
Gigachip, linha Vivo com ótimo preço e atendimento pelo WhatsApp. Contrata pelo meu link: {link}")

**5.2 (amigo ativou)** — 🎉 {nome}, seu amigo *{amigo}* ativou a linha com o seu link! / Você ganhou
*20% de desconto* na sua mensalidade. / Já são *{n} indicações*. Continue indicando! 💙 —
**[Compartilhar de novo]**

**5.3 (30 dias)** — Oi, {nome}! Lembrete rápido: cada amigo que ativar uma linha Gigachip com o seu
link vale *20% OFF* na sua mensalidade. 🎁 — **[Compartilhar meu link]**

## Funil 6 · Inadimplência (recuperar)

Segue a regra existente (D29): bloqueia no dia seguinte ao vencimento; 5 dias bloqueada já pode
cancelar. O Asaas continua mandando as faturas normais. Desconto de 20% **1 vez por cliente a cada 12 meses**.

**6.1 (1 dia de atraso)** — Oi, {nome}. Sua fatura da Gigachip de *{valor}*, com vencimento em
*{data}*, ainda está em aberto. / Para sua linha *não ser bloqueada*, pague hoje pelo botão abaixo. Se
já pagou, desconsidere. 💙 — **[Pagar fatura]**

**6.2 (dono clica "Bloqueei na Vivo")** — ⚠️ {nome}, sua linha *{numero}* foi *bloqueada* por falta
de pagamento da fatura de {valor}. / Assim que o pagamento cair, liberamos sua linha em até *24
horas*. — **[Pagar e liberar minha linha]**

**6.3 (3 dias)** — {nome}, sua linha *{numero}* continua bloqueada. / Pague pelo botão abaixo ou fale
com a gente se precisar de ajuda. — **[Pagar fatura] [Preciso negociar]**

**6.4 (5 dias — última chance)** — 🔥 *Última chance, {nome}.* / Liberamos *20% de desconto* na sua
fatura em atraso: de ~{valor}~ por *{valor_com_desconto}*, só *hoje*. / Depois disso a linha pode ser
*cancelada* e você perde o número *{numero}*. — **[Pagar com 20% OFF]**

**6.5 (pagou estando bloqueado)** — ✅ *Pagamento recebido, {nome}!* Obrigado. 💙 / Já pedimos a
liberação da sua linha na Vivo. Em até *24 horas* ela volta a funcionar.

---

## Ordem de implementação

1. Motor dos funis (agenda de passos, conferência antes de enviar, pausa/SAIR, horário, etiqueta na
   Conversas, links rastreados) + Painel → Funis + envio dos modelos para aprovação da Meta.
2. Funis 2 e 3 (toda venda passa por eles).
3. Funil 4 (QR code no "Ativar linha") e Comunidade.
4. Funil 1 (cupom por link, troca de valor no Asaas, refazer pedido).
5. Funil 5 (links de indicação, desconto na fatura).
6. Funil 6 (inadimplência + desconto).
