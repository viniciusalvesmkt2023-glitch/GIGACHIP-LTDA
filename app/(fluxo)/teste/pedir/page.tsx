import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { listActivePlans } from "@/lib/server/catalog";
import { textosTeste } from "@/lib/domain/teste-oferta";
import { ofertaTeste } from "@/lib/server/teste-site";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";
import { PedidoTeste } from "../pedido-teste";
import "../teste-gratis.css";

export const metadata: Metadata = {
  title: "Pedir teste",
  description: `Teste a linha Gigachip na rede Vivo por ${TRIAL_HOURS} horas antes de contratar.`,
};

async function Formulario({ searchParams }: { searchParams: PageProps<"/teste/pedir">["searchParams"] }) {
  const sp = await searchParams;
  // Desligado no site (D95): só entra quem a equipe chamou para refazer a foto (a ação confere)
  const refazer = sp.refazer === "1";
  const oferta = await ofertaTeste();
  if (!refazer && !oferta.ligado) redirect("/planos");
  const plans = await listActivePlans().catch(() => []);
  const pedido = typeof sp.plano === "string" ? sp.plano : "";
  const planos = plans.map((p) => ({ slug: p.slug, nome: p.name }));
  return <PedidoTeste preco={refazer || !oferta.valorCents ? null : textosTeste(oferta.valorCents).preco} planos={planos} planoInicial={planos.some((p) => p.slug === pedido) ? pedido : ""} />;
}

/** Pedido de teste (D78): formulário em etapas, na moldura simples do fluxo de compra. */
export default function TesteGratisPage({ searchParams }: PageProps<"/teste/pedir">) {
  return (
    <div className="ck-page">
      <div className="container-site ck-grid is-single">
        <div className="ck-card">
          <Suspense fallback={<div style={{ minHeight: 420 }} />}>
            <Formulario searchParams={searchParams} />
          </Suspense>
          <p className="ck-trust">
            <Lock size={14} /> Seus dados ficam protegidos e só são usados para o seu teste
          </p>
        </div>
      </div>
    </div>
  );
}
