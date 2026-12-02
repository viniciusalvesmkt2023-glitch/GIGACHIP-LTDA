import { redirect } from "next/navigation";
import { orderIdFromToken, setAccessCookie } from "@/lib/server/customer-access";

/** Link do e-mail / da D4Sign: valida o token, grava o cookie e abre o Formulário de ativação. */
export async function GET(req: Request, ctx: RouteContext<"/acesso/[token]">) {
  const { token } = await ctx.params;
  const orderId = await orderIdFromToken(token);
  if (!orderId) redirect("/ativacao?link=invalido");
  await setAccessCookie(token);
  // Botão "Área do Cliente" das mensagens do WhatsApp (D52)
  redirect(new URL(req.url).searchParams.get("para") === "area" ? "/minha-area" : "/ativacao");
}
