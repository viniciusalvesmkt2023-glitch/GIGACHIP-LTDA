import { WHATSAPP_DEFAULT, WHATSAPP_OFICIAL_DEFAULT } from "@/lib/site";

/** Número de atendimento (público): o da Vercel, se existir; senão o padrão (lib/site.ts). */
export const WHATSAPP_NUMBER = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || WHATSAPP_DEFAULT).replace(/\D/g, "");

/** Link wa.me. Nunca inclua CPF, documentos ou outros dados pessoais na mensagem. */
export function whatsappLink(message: string): string | null {
  if (!WHATSAPP_NUMBER) return null;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/**
 * Número OFICIAL (API da Meta): as mensagens caem em Painel → Conversas (D50). Usado na ativação,
 * no pagamento e na Área do Cliente; o site/página de vendas continua no número de atendimento acima.
 */
export const WHATSAPP_OFICIAL = (process.env.NEXT_PUBLIC_WHATSAPP_OFICIAL || WHATSAPP_OFICIAL_DEFAULT).replace(/\D/g, "");

/** Link wa.me do número oficial. Nunca inclua CPF, IMEI, EID, ICCID ou documentos: a mensagem fica guardada no painel. */
export function whatsappOficialLink(message: string): string | null {
  if (!WHATSAPP_OFICIAL) return null;
  return `https://wa.me/${WHATSAPP_OFICIAL}?text=${encodeURIComponent(message)}`;
}
