import { redirect } from "next/navigation";
import { orderIdFromToken, setAccessCookie } from "@/lib/server/customer-access";

/** Link do e-mail / da D4Sign: valida o token, grava o cookie e abre o Formulário de ativação. */
export async function GET(req: Request, ctx: RouteContext<"/acesso/[token]">) {
  const { token } = await ctx.params;
  const orderId = await orderIdFromToken(token);
  if (!orderId) redirect("/ativacao?link=invalido");
  await setAccessCookie(token);
  // Botões das mensagens do WhatsApp: Área do Cliente (D52) e pagamento do pedido (D53)
  const para = new URL(req.url).searchParams.get("para");
  redirect(para === "area" ? "/minha-area" : para === "pagar" ? `/pedido/${orderId}/pagamento` : "/ativacao");
}
