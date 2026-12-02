import { redirect } from "next/navigation";
import { COMMUNITY_URL } from "@/lib/site";

/**
 * Comunidade Gigachip (D52): a Meta não aceita link direto do WhatsApp em botão de modelo,
 * então o botão "Entrar na Comunidade" aponta para cá e daqui vai para o grupo.
 */
export function GET() {
  redirect(COMMUNITY_URL);
}
