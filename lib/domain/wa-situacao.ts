/**
 * Situação do cliente ao lado do nome na Central de atendimento (D49) — como o "plano" do HoraBoa.
 * Vem do pedido mais recente do cliente e da linha dele.
 */
export type SituacaoCat = "pay" | "setup" | "active" | "blocked" | "ended" | "none";

export function situacaoCliente(orderStatus: string | null, lineStatus: string | null): { cat: SituacaoCat; label: string } {
  if (!orderStatus) return { cat: "none", label: "Sem pedido" };
  if (lineStatus === "suspensa" || lineStatus === "suspensao_pendente") return { cat: "blocked", label: "Linha bloqueada" };
  if (orderStatus === "ativado") {
    if (lineStatus === "cancelada" || lineStatus === "cancelamento_pendente") return { cat: "ended", label: "Linha cancelada" };
    return { cat: "active", label: "Linha ativa" };
  }
  if (orderStatus === "aguardando_pagamento" || orderStatus === "rascunho") return { cat: "pay", label: "Aguardando pagamento" };
  if (orderStatus === "pendencia") return { cat: "blocked", label: "Pendência" };
  if (orderStatus === "expirado") return { cat: "ended", label: "Não pagou" };
  if (orderStatus === "cancelado" || orderStatus === "cancelado_reembolso") return { cat: "ended", label: "Cancelado" };
  return { cat: "setup", label: "Em ativação" };
}

export const FILTROS: { key: "all" | SituacaoCat; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "pay", label: "Aguardando pagamento" },
  { key: "setup", label: "Em ativação" },
  { key: "active", label: "Linha ativa" },
  { key: "blocked", label: "Bloqueada / pendência" },
  { key: "ended", label: "Encerrados" },
  { key: "none", label: "Sem pedido" },
];

export const casaFiltro = (cat: SituacaoCat, filtro: string) => filtro === "all" || cat === filtro;
