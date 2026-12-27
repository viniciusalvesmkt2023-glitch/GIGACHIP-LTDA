import type { Metadata } from "next";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "@/app/painel/link";
import { requireStaff } from "@/lib/server/staff-auth";
import { PanelLoading, PanelShell } from "../../shell";
import "../../pedidos/pedidos.css";
import "../inadimplencia.css";
import { Relatorio } from "./relatorio";

export const metadata: Metadata = { title: "Auditoria" };
/** Lê todas as cobranças do Asaas: pode demorar. */
export const maxDuration = 60;

async function Content() {
  const staff = await requireStaff(["owner", "admin", "financeiro"]);
  return (
    <PanelShell staff={staff}>
      <div className="in2">
        <div className="pn-head">
          <Link href="/painel/inadimplencia" className="au-back"><ArrowLeft size={14} /> Inadimplência</Link>
          <h1>Auditoria: quem usa sem pagar</h1>
          <p>Pega cada cliente da planilha e confere as cobranças dele no Asaas. Quem não está na planilha não aparece. Só mostra: não bloqueia, não cobra e não muda nada.</p>
        </div>
        <Relatorio />
      </div>
    </PanelShell>
  );
}

export default function AuditoriaPage() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content />
    </Suspense>
  );
}
