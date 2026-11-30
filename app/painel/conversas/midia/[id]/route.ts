import { requireStaff } from "@/lib/server/staff-auth";
import { readMedia } from "@/lib/server/whatsapp";

/** Arquivo de uma mensagem do WhatsApp (foto, áudio, vídeo, documento). Só para a equipe logada. */
export async function GET(req: Request, ctx: RouteContext<"/painel/conversas/midia/[id]">) {
  await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const { id } = await ctx.params;
  const file = await readMedia(id);
  if (!file) return new Response("arquivo não encontrado", { status: 404 });
  // Só abre na tela o que é seguro (foto, áudio, vídeo, PDF); o resto sempre baixa como arquivo
  const seguro = /^(image\/(jpeg|png|webp|gif)|audio\/[a-z0-9.+-]+|video\/(mp4|3gpp|webm)|application\/pdf)$/i.test(file.mime);
  const baixar = !seguro || new URL(req.url).searchParams.get("baixar") === "1";
  const nome = (file.filename ?? "arquivo").replace(/[^A-Za-z0-9._-]/g, "_");
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": seguro ? file.mime : "application/octet-stream",
      "Content-Length": String(file.bytes.byteLength),
      "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      // (o leitor de PDF do navegador não abre com "sandbox")
      ...(file.mime === "application/pdf" ? {} : { "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'" }),
    },
  });
}
