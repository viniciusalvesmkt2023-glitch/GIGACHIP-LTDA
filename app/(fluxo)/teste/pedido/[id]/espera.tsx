"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { MessageCircle } from "lucide-react";
import { chamouWhatsappAction } from "../../actions";

/** Pergunta a cada 5 s se o Pix caiu (quem confirma é o aviso do Asaas) e troca a tela sozinha. */
export function EsperaPix({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/testes/${id}/status`, { cache: "no-store" });
        if (r.ok && ((await r.json()) as { status: string }).status !== "aguardando_pix") {
          clearInterval(t);
          router.refresh();
        }
      } catch {
        // rede instável: tenta de novo no próximo ciclo
      }
    }, 5000);
    return () => clearInterval(t);
  }, [id, router]);
  return (
    <p className="pg-wait" role="status">
      <span className="pg-wait-dot" /> Aguardando o Pix… não precisa atualizar a página.
    </p>
  );
}

export function BotaoChamar({ id, href }: { id: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="ck-btn" onClick={() => void chamouWhatsappAction(id).catch(() => undefined)}>
      <MessageCircle size={18} /> Chamar no WhatsApp
    </a>
  );
}
