import { headers } from "next/headers";
import { decryptBytes } from "@/lib/server/crypto";
import { env } from "@/lib/server/env";
import { requireStaff } from "@/lib/server/staff-auth";
import { readTrialImage } from "@/lib/server/teste-gratis";

/** Print do *#06# ou foto do chip do pedido de teste grátis (D78). Decifrado na hora e auditado. */
export async function GET(_req: Request, ctx: RouteContext<"/painel/teste-gratis/[id]/imagem">) {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("não encontrado", { status: 404 });
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const row = await readTrialImage(me.id, id, ip);
  if (!row) return new Response("não encontrado", { status: 404 });
  return new Response(new Uint8Array(decryptBytes(row.content, env().FIELD_ENCRYPTION_KEY)), {
    headers: {
      "Content-Type": row.mime_type,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      ...(row.mime_type === "image/heic" ? { "Content-Disposition": 'attachment; filename="imagem-teste.heic"' } : {}),
    },
  });
}
