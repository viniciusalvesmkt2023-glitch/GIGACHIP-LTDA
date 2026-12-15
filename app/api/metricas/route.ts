import { confereToken } from "@/lib/domain/metricas";
import { metricasDoDia } from "@/lib/server/metricas";

/**
 * Métricas do dia para o widget de área de trabalho do dono (consultado a cada 1–2 minutos).
 * Só leitura. Exige "Authorization: Bearer <METRICS_TOKEN>" (senha própria, diferente da do
 * cron; nunca na URL). A resposta tem só números: nenhum nome, telefone, CPF ou id.
 */
const SEM_CACHE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  // Lê o cabeçalho antes de tudo (com Cache Components, isso marca a rota como dinâmica)
  const resultado = confereToken(request.headers.get("authorization"), process.env.METRICS_TOKEN);
  if (resultado === "nao_configurado") return Response.json({ erro: "nao_configurado" }, { status: 503, headers: SEM_CACHE });
  if (resultado !== "ok") return Response.json({ erro: "nao_autorizado" }, { status: 401, headers: SEM_CACHE });
  try {
    return Response.json(await metricasDoDia(), { headers: SEM_CACHE });
  } catch (e) {
    // No log vai só a mensagem do erro (as consultas não carregam dado pessoal)
    console.error(`[metricas] ${e instanceof Error ? e.message : String(e)}`);
    return Response.json({ erro: "indisponivel" }, { status: 500, headers: SEM_CACHE });
  }
}
