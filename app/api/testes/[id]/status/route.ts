import { getTestePedido } from "@/lib/server/teste-gratis";

/** Situação do pedido de teste para a página do Pix (sem dados pessoais). */
export async function GET(_request: Request, ctx: RouteContext<"/api/testes/[id]/status">) {
  const { id } = await ctx.params;
  const t = await getTestePedido(id);
  if (!t) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ status: t.status }, { headers: { "Cache-Control": "no-store" } });
}
