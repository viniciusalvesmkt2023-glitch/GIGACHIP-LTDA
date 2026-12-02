import { redirect } from "next/navigation";
import { resolveFunnelLink } from "@/lib/server/funis";

/** Botão das mensagens dos funis (D51): conta o clique e leva o cliente ao formulário do pedido dele. */
export async function GET(_req: Request, ctx: RouteContext<"/f/[token]">) {
  const { token } = await ctx.params;
  const to = await resolveFunnelLink(token).catch(() => null);
  redirect(to ?? "/ativacao?link=invalido");
}
