/**
 * Funis automáticos no WhatsApp oficial (D50/D51) — regras PURAS (sem banco nem rede), testadas.
 * Estrutura e textos aprovados pelos sócios: docs/10-funis.md.
 *
 * "Vigia, não metralhadora": cada passo tem um EVENTO (pagou, contrato enviado...) e um ATRASO.
 * Na hora, o sistema confere se o cliente ainda está parado naquela etapa; se avançou, não manda.
 */


export type FunnelKey = "pix" | "pedido" | "contrato" | "linha" | "indicacao" | "inadimplencia";
/** pagou · contrato enviado/assinado · QR do eSIM entregue · linha pronta (chip ativado ou eSIM instalado) · linha ativada no painel */
export type BaseEvent = "pedido_criado" | "pedido_expirou" | "pagou" | "contrato_enviado" | "contrato_assinado" | "qr_entregue" | "linha_pronta" | "ativada" | "atraso";
/** ativacao: formulário · area: Área do Cliente · pagar: página de pagamento · cupom: aplica o desconto e paga · refazer: novo pedido com desconto · compartilhar: WhatsApp com o link de indicação · fatura: fatura do Asaas (com ou sem o desconto do último dia) */
export type LinkTarget = "ativacao" | "area" | "pagar" | "cupom" | "refazer" | "compartilhar" | "fatura" | "fatura_desconto";
export type SimType = "esim" | "physical";

/** Variáveis que o sistema preenche (na ordem {{1}}, {{2}}... de cada texto). */
export const VARS = {
  nome: "primeiro nome do cliente",
  plano: "nome do plano",
  pedido: "número do pedido",
  email: "e-mail mascarado (jo•••@gmail.com)",
  numero: "número da linha",
  valor: "valor da 1ª mensalidade (R$)",
  valor_desconto: "valor com o desconto (R$)",
  amigo: "primeiro nome do amigo indicado",
  indicacoes: "quantas indicações já ativaram",
  vencimento: "data de vencimento da fatura",
} as const;
export type VarName = keyof typeof VARS;

export type FunnelMessage = {
  /** Nome do modelo na Meta (prefixo funil_: não aparece na lista de modelos da Conversas). */
  name: string;
  label: string;
  /** Quando o passo tem mais de um texto (ex.: "eSIM", "Chip físico · madrugada"). */
  variant?: string;
  category: "UTILITY" | "MARKETING";
  /** Texto com {nome}, {plano}... (vira {{1}}, {{2}} na Meta). */
  body: string;
  /** Botão de link (passa por /f/<token> para contar o clique). Sempre o 1º botão. */
  link?: { text: string; target: LinkTarget };
  /** Botões de link fixos no site (caminho, ex.: "/comunidade"), depois do botão de link rastreado. A Meta não aceita link direto do WhatsApp. */
  staticLinks?: { text: string; url: string }[];
  /** Botões de resposta rápida (a resposta cai em Não lidas). */
  quick?: string[];
};

export type FunnelStep = {
  key: string;
  funnel: FunnelKey;
  /** Número no documento (2.1, 2.2...). */
  code: string;
  label: string;
  when: string;
  base: BaseEvent;
  delayMin: number;
  /** Lembrete: pausa se o cliente respondeu e respeita o horário (8h–22h), exceto os de 10 min. */
  reminder: boolean;
  /** Só das 8h às 22h mesmo não sendo lembrete (ex.: "Tudo funcionando?"). */
  quiet?: boolean;
  /** Passou disso depois da hora certa (ex.: rotina parada), não manda mais. */
  maxLateMin: number;
  /** Qual mensagem mandar para este cliente. */
  pick: (ctx: { simType: SimType; hour: number }) => FunnelMessage;
};

const PRONTO = "Fique de olho nesta conversa! 💙";

/** Botões que o sistema reconhece quando o cliente toca (funil 4). */
export const BTN = {
  receberQr: "Receber QR code",
  instalei: "Instalei",
  ajuda: "Preciso de ajuda",
  tudoOtimo: "Tudo ótimo",
  problema: "Tive um problema",
} as const;

export const MESSAGES = {
  pago: {
    name: "funil_pagamento_confirmado",
    label: "Pagamento confirmado",
    category: "UTILITY",
    body:
      "🎉 *Pagamento confirmado, {nome}!*\n\nSeja muito bem-vindo(a) à *Gigachip Ltda*. 💙\n\n" +
      "Você acabou de garantir o *{plano}* na rede da *Vivo*, a maior cobertura do Brasil: internet e ligações para usar o *mês inteiro*, sem susto e sem complicação. 📶\n\n" +
      "Pedido: *{pedido}*\n\n" +
      "Agora só falta *1 passo rápido* da sua parte: a *ativação*. Leva uns 2 minutinhos.",
    link: { text: "Fazer minha ativação", target: "ativacao" },
  },
  ajudaEsim: {
    name: "funil_ativacao_ajuda_esim",
    label: "Precisa de ajuda? (eSIM)",
    variant: "eSIM",
    category: "UTILITY",
    body:
      "Oi, {nome}! Vi que sua ativação ainda não foi concluída. Precisa de uma ajudinha? 🙂\n\n" +
      "É simples: abra o *discador* do celular, digite **#06#* e tire um *print* da tela. Depois é só enviar no botão abaixo.",
    link: { text: "Enviar meus dados", target: "ativacao" },
    quick: ["Preciso de ajuda"],
  },
  ajudaChip: {
    name: "funil_ativacao_ajuda_chip",
    label: "Precisa de ajuda? (chip físico)",
    variant: "Chip físico",
    category: "UTILITY",
    body:
      "Oi, {nome}! Vi que sua ativação ainda não foi concluída. Precisa de uma ajudinha? 🙂\n\n" +
      "É simples: tire uma *foto do verso da embalagem do chip*, onde aparece o número que começa com *89*, e envie no botão abaixo.",
    link: { text: "Enviar meus dados", target: "ativacao" },
    quick: ["Ainda estou sem o chip"],
  },
  ativacaoLembrete: {
    name: "funil_ativacao_lembrete",
    label: "Lembrete da ativação",
    category: "UTILITY",
    body:
      "Oi, {nome}! Passando para lembrar: falta só enviar os *dados de ativação* para liberarmos a sua linha do *{plano}*. 📲\n\n" +
      "Leva uns 2 minutinhos. Se tiver qualquer dúvida, é só me responder aqui.",
    link: { text: "Enviar meus dados", target: "ativacao" },
  },
  ativacaoUltimo: {
    name: "funil_ativacao_ultimo",
    label: "Último lembrete da ativação",
    category: "UTILITY",
    body:
      "Oi, {nome}! Sua linha do *{plano}* está esperando por você! 💙\n\n" +
      "Ainda falta enviar os dados de ativação. Se tiver alguma dificuldade, me responde aqui que a nossa equipe te ajuda pessoalmente.",
    link: { text: "Enviar meus dados", target: "ativacao" },
    quick: ["Preciso de ajuda"],
  },
  contratoEnviado: {
    name: "funil_contrato_enviado",
    label: "Contrato no e-mail",
    category: "UTILITY",
    body:
      "📄 {nome}, enviamos o seu *contrato* para o e-mail *{email}*.\n\n" +
      "Ele é o *último passo* para liberarmos a sua linha, e é rapidinho: você confirma com uma foto do documento e uma selfie, direto pelo celular.\n\n" +
      "✅ É apenas o registro da sua compra\n✅ *Sem fidelidade*: você é livre para cancelar quando quiser\n\n" +
      "Não encontrou? Confira a caixa de *spam* ou *promoções*.",
    quick: ["Já assinei", "Não recebi o e-mail"],
  },
  contratoLembrete: {
    name: "funil_contrato_lembrete",
    label: "Lembrete do contrato",
    category: "UTILITY",
    body:
      "Oi, {nome}! Seu contrato ainda está esperando a assinatura. ✍️\n\n" +
      "Assim que você assinar, já enviamos a sua linha para ativação na *Vivo*. Procure o e-mail do contrato da Gigachip (veja também o *spam*).",
    quick: ["Já assinei", "Não recebi o e-mail"],
  },
  assinadoEsim: {
    name: "funil_contrato_assinado_esim",
    label: "Contrato assinado (eSIM)",
    variant: "eSIM · dia",
    category: "UTILITY",
    body:
      "✅ *Tudo certo, {nome}! Você concluiu todos os passos.*\n\n" +
      "Agora é com a gente: seu pedido já foi enviado para ativação na *Vivo*. Em até *2 horas* você recebe aqui mesmo o *QR code do seu eSIM* para instalar a linha. 📲\n\n" +
      PRONTO,
  },
  assinadoChip: {
    name: "funil_contrato_assinado_chip",
    label: "Contrato assinado (chip físico)",
    variant: "Chip físico · dia",
    category: "UTILITY",
    body:
      "✅ *Tudo certo, {nome}! Você concluiu todos os passos.*\n\n" +
      "Agora é com a gente: seu pedido já foi enviado para ativação na *Vivo*. Em até *2 horas* liberamos a sua linha e avisamos aqui para você *colocar o chip no celular*. 📲\n\n" +
      PRONTO,
  },
  assinadoNoiteEsim: {
    name: "funil_contrato_assinado_noite_esim",
    label: "Contrato assinado de madrugada (eSIM)",
    variant: "eSIM · madrugada",
    category: "UTILITY",
    body:
      "✅ *Tudo certo, {nome}! Você concluiu todos os passos.*\n\n" +
      "Seu pedido já está na *fila de ativação da Vivo*. Nossa equipe começa às *9h* e até as *11h da manhã* você recebe aqui mesmo o *QR code do seu eSIM*. 📲\n\n" +
      "Pode descansar, a gente cuida do resto! 💙",
  },
  assinadoNoiteChip: {
    name: "funil_contrato_assinado_noite_chip",
    label: "Contrato assinado de madrugada (chip físico)",
    variant: "Chip físico · madrugada",
    category: "UTILITY",
    body:
      "✅ *Tudo certo, {nome}! Você concluiu todos os passos.*\n\n" +
      "Seu pedido já está na *fila de ativação da Vivo*. Nossa equipe começa às *9h* e até as *11h da manhã* avisamos aqui para você *colocar o chip no celular*. 📲\n\n" +
      "Pode descansar, a gente cuida do resto! 💙",
  },
  pixPronto: {
    name: "funil_pix_pronto",
    label: "Seu PIX está pronto",
    category: "UTILITY",
    body:
      "Oi, {nome}! Seu PIX do *{plano}* está prontinho. 💙\n\n" +
      "É só tocar no botão abaixo para pagar. Assim que o pagamento cair, você já recebe aqui o próximo passo da ativação.\n\n" +
      "Ficou alguma dúvida? Me responde aqui.",
    link: { text: "Pagar agora", target: "pagar" },
  },
  pixCupom: {
    name: "funil_pix_cupom",
    label: "Cupom de 10% OFF",
    category: "MARKETING",
    body:
      "🎁 *{nome}, liberei um presente para você!*\n\n" +
      "Um *cupom exclusivo de 10% OFF* na 1ª mensalidade do *{plano}*: de {valor} por *{valor_desconto}*.\n\n" +
      "Vale só por *24 horas*. Toque abaixo, o desconto já vem aplicado.",
    link: { text: "Pagar com 10% OFF", target: "cupom" },
  },
  pixCupomAcabando: {
    name: "funil_pix_cupom_acabando",
    label: "Cupom acabando",
    category: "MARKETING",
    body:
      "⏰ {nome}, seu cupom de *10% OFF* acaba em *4 horas*.\n\n" +
      "Depois disso o *{plano}* volta para {valor}. Aproveite!",
    link: { text: "Usar meu cupom", target: "cupom" },
  },
  pixExpirou: {
    name: "funil_pix_expirou",
    label: "Pedido expirou (cupom guardado)",
    category: "MARKETING",
    body:
      "Oi, {nome}! Seu pedido *{pedido}* expirou porque o pagamento não foi feito.\n\n" +
      "Mas fica tranquilo(a): *guardei o seu cupom de 10%* 🎁\n" +
      "Toque abaixo e refaça seu pedido com os mesmos dados, em 1 toque.",
    link: { text: "Refazer com 10% OFF", target: "refazer" },
  },
  pixPesquisa: {
    name: "funil_pix_pesquisa",
    label: "O que faltou?",
    category: "MARKETING",
    body:
      "Oi, {nome}! Vi que você não finalizou sua linha Gigachip.\n\n" +
      "Posso te perguntar o que faltou? Sua resposta me ajuda muito 🙏",
    quick: ["O preço", "Dúvida sobre a Vivo", "Vou comprar depois"],
  },
  // Indicação R$ 50 (D72): nomes novos porque o texto mudou (a Meta aprova cada modelo de novo)
  indicacaoConvite: {
    name: "funil_indicacao_convite_50",
    label: "Indique e ganhe R$ 50",
    category: "MARKETING",
    body:
      "💙 *{nome}, que tal ganhar R$ 50?*\n\n" +
      "Indique a Gigachip para amigos e família: a cada amigo que *ativar a linha* pelo seu link, você ganha *R$ 50*. " +
      "Use como *desconto na mensalidade* ou receba por *Pix*. 🎉\n\n" +
      "É só tocar no botão abaixo e mandar o seu link.",
    link: { text: "Compartilhar meu link", target: "compartilhar" },
  },
  indicacaoGanhou: {
    name: "funil_indicacao_ganhou_50",
    label: "Seu amigo ativou (R$ 50 em 7 dias)",
    category: "UTILITY",
    body:
      "🎉 {nome}, seu amigo *{amigo}* ativou a linha com o seu link!\n\n" +
      "Em *7 dias* você recebe *R$ 50*: dá para usar como desconto na mensalidade ou receber por Pix. " +
      "Já são *{indicacoes}* indicações. Continue indicando! 💙",
    link: { text: "Ver minhas indicações", target: "area" },
  },
  indicacaoLiberado: {
    name: "funil_indicacao_liberado_50",
    label: "R$ 50 liberados",
    category: "UTILITY",
    body:
      "💰 {nome}, os *R$ 50* da indicação de *{amigo}* foram liberados!\n\n" +
      "Seu saldo agora é de *{saldo}*. Escolha na Área do Cliente: *desconto na mensalidade* ou *Pix* na sua conta.",
    link: { text: "Usar meu saldo", target: "area" },
  },
  indicacaoLembrete: {
    name: "funil_indicacao_lembrete_50",
    label: "Lembrete da indicação",
    category: "MARKETING",
    body:
      "Oi, {nome}! Lembrete rápido: cada amigo que ativar uma linha Gigachip com o seu link vale *R$ 50* para você — " +
      "em desconto na mensalidade ou por Pix. 🎁",
    link: { text: "Compartilhar meu link", target: "compartilhar" },
  },
  faturaAtrasada: {
    name: "funil_fatura_atrasada",
    label: "Fatura vencida",
    category: "UTILITY",
    body:
      "Oi, {nome}. Sua fatura da Gigachip de *{valor}*, com vencimento em *{vencimento}*, ainda está em aberto.\n\n" +
      "Para sua linha *não ser bloqueada*, pague hoje pelo botão abaixo. Se já pagou, desconsidere. 💙",
    link: { text: "Pagar fatura", target: "fatura" },
  },
  linhaBloqueada: {
    name: "funil_linha_bloqueada",
    label: "Linha bloqueada",
    category: "UTILITY",
    body:
      "⚠️ {nome}, sua linha *{numero}* foi *bloqueada* por falta de pagamento da fatura de {valor}.\n\n" +
      "Assim que o pagamento cair, liberamos sua linha em até *24 horas*.",
    link: { text: "Pagar e liberar a linha", target: "fatura" },
  },
  fatura3dias: {
    name: "funil_fatura_3dias",
    label: "Fatura em aberto (3 dias)",
    category: "UTILITY",
    body:
      "Oi, {nome}. A fatura de {valor} da sua linha *{numero}* continua em aberto.\n\n" +
      "Pague pelo botão abaixo ou fale com a gente se precisar de ajuda.",
    link: { text: "Pagar fatura", target: "fatura" },
    quick: ["Preciso negociar"],
  },
  faturaUltimaChance: {
    name: "funil_fatura_ultima_chance",
    label: "Última chance (20% OFF)",
    category: "MARKETING",
    body:
      "🔥 *Última chance, {nome}.*\n\n" +
      "Liberamos *20% de desconto* na sua fatura em atraso: de {valor} por *{valor_desconto}*, só *hoje*.\n\n" +
      "Depois disso a linha pode ser *cancelada* e o número *{numero}* deixa de ser seu.",
    link: { text: "Pagar com 20% OFF", target: "fatura_desconto" },
  },
  pagamentoRecebido: {
    name: "funil_pagamento_recebido",
    label: "Pagamento recebido (liberando a linha)",
    category: "UTILITY",
    body:
      "✅ *Pagamento recebido, {nome}!* Obrigado. 💙\n\n" +
      "Já pedimos a liberação da sua linha na Vivo. Em até *24 horas* ela volta a funcionar.",
  },
  esimPronto: {
    name: "funil_esim_pronto",
    label: "eSIM pronto (pede para receber o QR)",
    category: "UTILITY",
    body:
      "📲 {nome}, seu *eSIM* está pronto para instalar!\n\n" +
      "Toque em *Receber QR code* e eu te envio o código aqui mesmo, com o passo a passo. 💙",
    quick: [BTN.receberQr],
  },
  esimConseguiu: {
    name: "funil_esim_conseguiu",
    label: "Conseguiu instalar o eSIM?",
    category: "UTILITY",
    body:
      "Oi, {nome}! Conseguiu instalar o seu *eSIM*? 📲\n\n" +
      "Se tiver qualquer dificuldade, me chama aqui que eu te ajudo com o passo a passo.",
    quick: [BTN.instalei, BTN.ajuda],
  },
  linhaAtiva: {
    name: "funil_linha_ativa",
    label: "Sua linha está ativa",
    category: "UTILITY",
    body:
      "🚀 *Sua linha Gigachip está ativa, {nome}!*\nSeu número: *{numero}*\n\n" +
      "Tudo pelo celular, na *Área do Cliente*:\n📄 ver seu plano e faturas\n💳 pagar com PIX ou cartão\n🔁 2ª via a qualquer hora\n\n" +
      "📢 Entre também na *Comunidade Gigachip*: é um grupo *fechado, só de avisos*. Ninguém manda mensagem, só a Gigachip, quando tiver algo importante.",
    link: { text: "Área do Cliente", target: "area" },
    staticLinks: [{ text: "Entrar na Comunidade", url: "/comunidade" }],
  },
  linha3dias: {
    name: "funil_linha_tudo_certo",
    label: "Tudo funcionando?",
    category: "UTILITY",
    body:
      "Oi, {nome}! Já faz uns dias que sua linha está ativa.\n\n" +
      "Está tudo funcionando bem? Sinal, internet e ligações? 📶",
    quick: [BTN.tudoOtimo, BTN.problema],
  },
} satisfies Record<string, FunnelMessage>;

/** Texto que acompanha o PDF da Vivo (ou a imagem) do QR code (mensagem com botões Instalei / Preciso de ajuda). */
export const QR_CAPTION = (nome: string, pdf = false) =>
  `📲 *${nome}, seu eSIM está pronto!* ${pdf ? "O QR code está no PDF acima." : "O QR code está acima."}\n\n` +
  "*iPhone:* Ajustes › Celular › Adicionar eSIM › Usar QR Code\n" +
  "*Android:* Configurações › Conexões › Gerenciador de SIM › Adicionar eSIM\n\n" +
  "Depois de instalar, toque em *Instalei* que eu confirmo sua linha. ✅";

/** Indicação (D54/D72): link guardado 30 dias no navegador de quem abriu. Valor em `lib/domain/indicacao.ts`. */
export const REFERRAL = { cookieDays: 30, cookie: "gc_ind" } as const;

/** Código do link pessoal: primeiro nome (sem acento, até 8 letras) + 3 letras/números. */
export function makeReferralCode(fullName: string, random: string): string {
  const nome = (fullName.trim().split(/\s+/)[0] ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .slice(0, 8);
  const sufixo = random.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 3).padEnd(3, "0");
  return `${nome || "giga"}${sufixo}`;
}

/** Texto que o cliente manda para os amigos (sem desconto para o amigo: ele paga o valor cheio). */
export const referralShareText = (link: string) =>
  `Estou usando a Gigachip, linha Vivo com ótimo preço e atendimento pelo WhatsApp. Contrata pelo meu link: ${link}`;

/** Resposta automática ao "Tudo ótimo": agradece e já convida para indicar (dentro da janela, de graça). */
export const INVITE_REPLY = (nome: string, link: string) =>
  `Que ótimo${nome ? `, ${nome}` : ""}! 💙\n\n` +
  "Quer ganhar *R$ 50*? A cada amigo que *ativar a linha* pelo seu link, você ganha R$ 50 — em desconto na mensalidade ou por Pix. 🎉\n\n" +
  `Seu link: ${link}`;

/** Resposta automática ao "Tudo ótimo" (quando o convite de indicação está desligado). */
export const THANKS_REPLY = (nome: string) => `Que ótimo${nome ? `, ${nome}` : ""}! 💙 Qualquer coisa, é só chamar aqui.`;

/** O cliente tocou (ou escreveu) exatamente o texto de um botão? */
export function matchButton(text: string | null | undefined, label: string): boolean {
  const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]/gu, "").trim().toLowerCase();
  return Boolean(text) && norm(text!) === norm(label);
}

/** Cupom do funil 1: 10% só na 1ª mensalidade (do plano, sem a Watch TV), por 24 h; guardado 3 dias depois de expirar. */
export const PIX_COUPON = { percent: 10, hours: 24, keepDaysAfterExpiry: 3 } as const;

/** Valor da 1ª cobrança com o desconto (o desconto vale sobre o plano; a Watch TV continua cheia). */
export function discountedCents(firstPaymentCents: number, planMonthlyCents: number, percent: number): number {
  const off = Math.round((planMonthlyCents * percent) / 100);
  return Math.max(100, firstPaymentCents - off);
}

/** Inadimplência: 20% no 5º dia de atraso, no máximo 1 vez a cada 12 meses por cliente. */
export const OVERDUE_DISCOUNT = { percent: 20, onceEveryDays: 365 } as const;

/** Dias de atraso (pelo calendário de Brasília). */
export function daysOverdue(dueDate: string, today: string): number {
  return Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${dueDate}T12:00:00Z`)) / 86_400_000);
}

/** Cada aviso de atraso sai só no seu dia (ou no seguinte, se o horário não deixou): nunca uma enxurrada atrasada. */
export function overdueStepDue(stepDays: number, days: number): boolean {
  return days === stepDays || days === stepDays + 1;
}

/** Madrugada: da meia-noite às 9h o dono está dormindo (ativação começa às 9h). */
export const isMadrugada = (hour: number) => hour < 9;

const H = 60;
export const STEPS: FunnelStep[] = [
  {
    key: "pix_10min", funnel: "pix", code: "1.1", label: "Seu PIX está pronto", when: "10 min sem pagar",
    base: "pedido_criado", delayMin: 10, reminder: true, maxLateMin: 3 * H, pick: () => MESSAGES.pixPronto,
  },
  {
    key: "pix_cupom", funnel: "pix", code: "1.2", label: "Cupom de 10% OFF", when: "1 h sem pagar · vale 24 h",
    base: "pedido_criado", delayMin: H, reminder: true, maxLateMin: 10 * H, pick: () => MESSAGES.pixCupom,
  },
  {
    key: "pix_cupom_acabando", funnel: "pix", code: "1.3", label: "Cupom acabando", when: "4 h antes de o cupom acabar",
    base: "pedido_criado", delayMin: 21 * H, reminder: true, maxLateMin: 3 * H, pick: () => MESSAGES.pixCupomAcabando,
  },
  {
    key: "pix_expirou", funnel: "pix", code: "1.4", label: "Pedido expirou", when: "48 h sem pagar · cupom guardado por 3 dias",
    base: "pedido_expirou", delayMin: 5, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.pixExpirou,
  },
  {
    key: "pix_pesquisa", funnel: "pix", code: "1.5", label: "O que faltou?", when: "3 dias depois do pedido",
    base: "pedido_expirou", delayMin: 24 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.pixPesquisa,
  },
  {
    key: "pedido_pago", funnel: "pedido", code: "2.1", label: "Pagamento confirmado", when: "Na hora que paga",
    base: "pagou", delayMin: 0, reminder: false, maxLateMin: 12 * H, pick: () => MESSAGES.pago,
  },
  {
    key: "ativacao_10min", funnel: "pedido", code: "2.2", label: "Precisa de ajuda?", when: "10 min sem enviar os dados",
    base: "pagou", delayMin: 10, reminder: true, maxLateMin: 3 * H,
    pick: ({ simType }) => (simType === "esim" ? MESSAGES.ajudaEsim : MESSAGES.ajudaChip),
  },
  {
    key: "ativacao_24h", funnel: "pedido", code: "2.3", label: "Lembrete", when: "24 h sem enviar os dados",
    base: "pagou", delayMin: 24 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.ativacaoLembrete,
  },
  {
    key: "ativacao_3d", funnel: "pedido", code: "2.4", label: "Último lembrete", when: "3 dias sem enviar os dados",
    base: "pagou", delayMin: 72 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.ativacaoUltimo,
  },
  {
    key: "contrato_10min", funnel: "contrato", code: "3.1", label: "Contrato no e-mail", when: "10 min sem assinar",
    base: "contrato_enviado", delayMin: 10, reminder: true, maxLateMin: 3 * H, pick: () => MESSAGES.contratoEnviado,
  },
  {
    key: "contrato_2h", funnel: "contrato", code: "3.2", label: "Lembrete", when: "2 h sem assinar",
    base: "contrato_enviado", delayMin: 2 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.contratoLembrete,
  },
  {
    key: "contrato_24h", funnel: "contrato", code: "3.3", label: "Último lembrete", when: "24 h sem assinar",
    base: "contrato_enviado", delayMin: 24 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.contratoLembrete,
  },
  {
    key: "contrato_assinado", funnel: "contrato", code: "3.4", label: "Contrato assinado", when: "Na hora que assina",
    base: "contrato_assinado", delayMin: 0, reminder: false, maxLateMin: 12 * H,
    pick: ({ simType, hour }) =>
      isMadrugada(hour) ? (simType === "esim" ? MESSAGES.assinadoNoiteEsim : MESSAGES.assinadoNoiteChip) : simType === "esim" ? MESSAGES.assinadoEsim : MESSAGES.assinadoChip,
  },
  {
    key: "indicacao_convite", funnel: "indicacao", code: "5.1", label: "Indique e ganhe", when: "7 dias depois de ativar (ou na hora do \"Tudo ótimo\")",
    base: "ativada", delayMin: 7 * 24 * H, reminder: false, quiet: true, maxLateMin: 16 * H, pick: () => MESSAGES.indicacaoConvite,
  },
  {
    key: "indicacao_lembrete", funnel: "indicacao", code: "5.3", label: "Lembrete da indicação", when: "30 dias depois de ativar",
    base: "ativada", delayMin: 30 * 24 * H, reminder: false, quiet: true, maxLateMin: 16 * H, pick: () => MESSAGES.indicacaoLembrete,
  },
  {
    key: "inad_1d", funnel: "inadimplencia", code: "6.1", label: "Fatura vencida", when: "1 dia de atraso (antes do bloqueio)",
    base: "atraso", delayMin: 1, reminder: true, quiet: true, maxLateMin: 0, pick: () => MESSAGES.faturaAtrasada,
  },
  {
    key: "inad_bloqueada", funnel: "inadimplencia", code: "6.2", label: "Linha bloqueada", when: "Quando você clica \"Bloqueei na Vivo\"",
    base: "atraso", delayMin: 0, reminder: false, quiet: true, maxLateMin: 0, pick: () => MESSAGES.linhaBloqueada,
  },
  {
    key: "inad_3d", funnel: "inadimplencia", code: "6.3", label: "Fatura em aberto", when: "3 dias de atraso",
    base: "atraso", delayMin: 3, reminder: true, quiet: true, maxLateMin: 0, pick: () => MESSAGES.fatura3dias,
  },
  {
    key: "inad_5d", funnel: "inadimplencia", code: "6.4", label: "Última chance (20% OFF)", when: "5 dias de atraso · 1 vez por ano por cliente",
    base: "atraso", delayMin: 5, reminder: true, quiet: true, maxLateMin: 0, pick: () => MESSAGES.faturaUltimaChance,
  },
  {
    key: "inad_pago", funnel: "inadimplencia", code: "6.5", label: "Pagamento recebido", when: "Pagou estando bloqueado",
    base: "atraso", delayMin: 0, reminder: false, quiet: false, maxLateMin: 0, pick: () => MESSAGES.pagamentoRecebido,
  },
  {
    key: "esim_conseguiu", funnel: "linha", code: "4.1", label: "Conseguiu instalar o eSIM?", when: "2 h depois do QR code, se não tocou em Instalei",
    base: "qr_entregue", delayMin: 2 * H, reminder: true, maxLateMin: 16 * H, pick: () => MESSAGES.esimConseguiu,
  },
  {
    key: "linha_ativa", funnel: "linha", code: "4.2", label: "Sua linha está ativa", when: "Chip físico: ao ativar · eSIM: quando toca em Instalei",
    base: "linha_pronta", delayMin: 0, reminder: false, maxLateMin: 12 * H, pick: () => MESSAGES.linhaAtiva,
  },
  {
    key: "linha_3dias", funnel: "linha", code: "4.3", label: "Tudo funcionando?", when: "3 dias depois de ativar",
    base: "ativada", delayMin: 72 * H, reminder: false, quiet: true, maxLateMin: 16 * H, pick: () => MESSAGES.linha3dias,
  },
];

export const FUNNELS: { key: FunnelKey; title: string; description: string }[] = [
  {
    key: "pix", title: "PIX não pago (venda + remarketing)",
    description: "Pedido gerado e não pago. Cupom de 10% só na 1ª mensalidade, por link (já aplicado). O pedido expira em 48 h.",
  },
  { key: "pedido", title: "Acompanhamento do pedido", description: "Do pagamento até o cliente enviar os dados de ativação." },
  { key: "contrato", title: "Contrato", description: "Do envio do contrato até a assinatura (último passo do cliente)." },
  {
    key: "linha", title: "Linha ativa (pós-venda)",
    description: "eSIM: o QR code sai pelo botão no pedido (\"Enviar QR code\"); \"Instalei\" libera a mensagem de linha ativa. Chip físico: sai ao ativar.",
  },
  {
    key: "indicacao", title: "Indicação",
    description: "Link pessoal de cada cliente. Cada amigo que ativa a linha vale R$ 50 para quem indicou, liberados 7 dias depois (desconto na mensalidade ou Pix, ele escolhe). O amigo paga o valor cheio. Os avisos \"Seu amigo ativou\" e \"R$ 50 liberados\" saem sozinhos.",
  },
  {
    key: "inadimplencia", title: "Inadimplência (recuperar)",
    description: "Por fatura vencida (só cobranças de linha, valor mínimo da tela Inadimplência). Clientes que compraram pelo site. Desconto de 20% no último dia, 1 vez por ano.",
  },
];

export const stepByKey = (key: string) => STEPS.find((s) => s.key === key);

const EXTRA_LABELS: Record<string, string> = { esim_qr: "QR code do eSIM", esim_pronto: "eSIM pronto", linha_3dias_ok: "Resposta automática", indicacao_ganhou: "Seu amigo ativou", indicacao_liberado: "R$ 50 liberados" };
/** Nome do passo para a etiqueta da Conversas. */
export const funnelLabel = (key: string) => stepByKey(key)?.label ?? EXTRA_LABELS[key] ?? key;

/** Todas as mensagens que um passo pode mandar (eSIM/chip físico, dia/madrugada). */
export function messagesOfStep(step: FunnelStep): FunnelMessage[] {
  const out = new Map<string, FunnelMessage>();
  for (const simType of ["esim", "physical"] as const) for (const hour of [3, 12]) {
    const m = step.pick({ simType, hour });
    out.set(m.name, m);
  }
  return [...out.values()];
}
export const ALL_MESSAGES: FunnelMessage[] = Object.values(MESSAGES);
export const messageByName = (name: string) => ALL_MESSAGES.find((m) => m.name === name);
/** Modelos dos funis não aparecem na lista de modelos da Conversas (precisam do link do botão). */
export const isFunnelTemplate = (name: string) => name.startsWith("funil_");

// -------------------------------------------------------------------------------------------------
// Texto → modelo da Meta
// -------------------------------------------------------------------------------------------------

/** Variáveis do texto, na ordem em que aparecem (sem repetir). */
export function varsOf(body: string): VarName[] {
  const out: VarName[] = [];
  for (const m of body.matchAll(/\{(nome|plano|pedido|email|numero|valor_desconto|valor|amigo|indicacoes|vencimento)\}/g)) if (!out.includes(m[1] as VarName)) out.push(m[1] as VarName);
  return out;
}

/** "{nome}" → "{{1}}" (formato da Meta). */
export function toMetaBody(body: string): string {
  const vars = varsOf(body);
  return body.replace(/\{(nome|plano|pedido|email|numero|valor_desconto|valor|amigo|indicacoes|vencimento)\}/g, (_, v: VarName) => `{{${vars.indexOf(v) + 1}}}`);
}

/** Texto final com os valores (para guardar na Conversas e para a prévia). */
export function fillBody(body: string, values: Partial<Record<VarName, string>>): string {
  return body.replace(/\{(nome|plano|pedido|email|numero|valor_desconto|valor|amigo|indicacoes|vencimento)\}/g, (_, v: VarName) => values[v] ?? "");
}

export const EXAMPLE: Record<VarName, string> = { nome: "Mariana", plano: "Plano Vivo 50GB", pedido: "#12", email: "ma•••@gmail.com", numero: "(88) 99876-5432", valor: "R$ 99,90", valor_desconto: "R$ 89,91", amigo: "Carlos", indicacoes: "2", vencimento: "10/12" };

/** Corpo do POST /{waba}/message_templates para criar o modelo na Meta. */
export function metaTemplatePayload(m: FunnelMessage, appUrl: string) {
  const vars = varsOf(m.body);
  const base = appUrl.replace(/\/$/, "");
  const buttons: Record<string, unknown>[] = [];
  if (m.link) buttons.push({ type: "URL", text: m.link.text, url: `${base}/f/{{1}}`, example: [`${base}/f/exemplo123`] });
  for (const l of m.staticLinks ?? []) buttons.push({ type: "URL", text: l.text, url: `${base}${l.url}` });
  for (const q of m.quick ?? []) buttons.push({ type: "QUICK_REPLY", text: q });
  return {
    name: m.name,
    language: "pt_BR",
    category: m.category,
    components: [
      { type: "BODY", text: toMetaBody(m.body), ...(vars.length ? { example: { body_text: [vars.map((v) => EXAMPLE[v])] } } : {}) },
      ...(buttons.length ? [{ type: "BUTTONS", buttons }] : []),
    ],
  };
}

/** `template.components` do envio: valores do texto + o final do link do botão. */
export function sendComponents(m: FunnelMessage, values: Partial<Record<VarName, string>>, linkToken: string | null) {
  const vars = varsOf(m.body);
  const out: Record<string, unknown>[] = [];
  if (vars.length) out.push({ type: "body", parameters: vars.map((v) => ({ type: "text", text: (values[v] ?? "").trim() || "-" })) });
  if (m.link && linkToken) out.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: linkToken }] });
  return out;
}

// -------------------------------------------------------------------------------------------------
// Hora e e-mail
// -------------------------------------------------------------------------------------------------

/** Hora de Brasília (0–23). */
export function hourInSaoPaulo(d: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(d));
}

/** Lembretes longos só das 8h às 22h; os de 10 min e os avisos de etapa saem a qualquer hora. */
export function canSendNow(step: FunnelStep, now: Date): boolean {
  if (!step.quiet && (!step.reminder || step.delayMin <= 10)) return true;
  const h = hourInSaoPaulo(now);
  return h >= 8 && h < 22;
}

/** "mariana.souza@gmail.com" → "ma•••@gmail.com" (nunca o e-mail inteiro na mensagem). */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "seu e-mail";
  return `${user.slice(0, Math.min(2, user.length))}•••@${domain}`;
}

export const firstName = (full: string) => {
  const n = full.trim().split(/\s+/)[0] ?? "";
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "";
};
