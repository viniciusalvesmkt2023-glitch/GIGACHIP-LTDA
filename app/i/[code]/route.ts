import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { REFERRAL } from "@/lib/domain/funis";
import { customerForCode } from "@/lib/server/indicacao";

/**
 * Link de indicação (D54): guarda por 30 dias, neste navegador, quem indicou e leva para os planos.
 * Na compra, o pedido fica marcado com quem indicou (o amigo paga o valor cheio).
 */
export async function GET(_req: Request, ctx: RouteContext<"/i/[code]">) {
  const { code } = await ctx.params;
  const c = code.toLowerCase();
  if (await customerForCode(c).catch(() => null)) {
    (await cookies()).set(REFERRAL.cookie, c, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: REFERRAL.cookieDays * 24 * 60 * 60,
    });
  }
  redirect("/#planos");
}
