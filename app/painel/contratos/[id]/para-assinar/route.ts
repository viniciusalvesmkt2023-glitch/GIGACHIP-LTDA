import { headers } from "next/headers";
import { contractForManualSigning } from "@/lib/server/contracts";
import { requireStaff } from "@/lib/server/staff-auth";

/** PDF do contrato SEM assinatura, para assinar fora do sistema (D46). [id] = id do pedido. Auditado. */
export async function GET(req: Request, ctx: RouteContext<"/painel/contratos/[id]/para-assinar">) {
  const me = await requireStaff(["owner", "admin"]);
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("não encontrado", { status: 404 });
  const platform = new URL(req.url).searchParams.get("plataforma") === "clicksign" ? "Clicksign" : "D4Sign";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const file = await contractForManualSigning(id, me.id, platform, ip);
  if (!file) return new Response("O contrato deste pedido ainda não foi gerado (falta o registro do chip do cliente).", { status: 404 });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Contrato Gigachip pedido ${file.code} (para assinar).pdf"`,
      "Cache-Control": "no-store, private",
    },
  });
}
