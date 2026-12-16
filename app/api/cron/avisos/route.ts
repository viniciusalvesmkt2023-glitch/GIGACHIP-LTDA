import { verificarAvisos } from "@/lib/server/avisos";
import { recusaCron } from "@/lib/server/cron-auth";

/**
 * Central de avisos (Vercel Cron a cada 2 minutos, separado das rotinas: uma falha ou demora aqui
 * nunca atrasa nem derruba /api/cron/rotinas). Sem NTFY_TOPIC, não faz nada.
 */
export const maxDuration = 60;

export async function GET(request: Request) {
  // Lê o cabeçalho antes de tudo (com Cache Components, isso marca a rota como dinâmica)
  const recusa = recusaCron(request);
  if (recusa) return recusa;
  try {
    return Response.json(await verificarAvisos(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Só a mensagem do erro (as consultas e os avisos não carregam dado pessoal)
    console.error(`[avisos] ${e instanceof Error ? e.message : String(e)}`);
    return Response.json({ erro: "falhou" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
