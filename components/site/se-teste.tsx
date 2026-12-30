import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { testeNoSite } from "@/lib/server/teste-site";

async function Escolhe({ children, senao }: { children: ReactNode; senao: ReactNode }) {
  return (await testeNoSite()) ? children : senao;
}

/** Só aparece com o teste grátis ligado em Configurações (D95). Enquanto carrega, vale o `senao`: nada pisca na tela. */
export function SeTeste({ children, senao = null }: { children: ReactNode; senao?: ReactNode }) {
  return (
    <Suspense fallback={senao}>
      <Escolhe senao={senao}>{children}</Escolhe>
    </Suspense>
  );
}

async function Exige({ children }: { children: ReactNode }) {
  if (!(await testeNoSite())) redirect("/planos");
  return children;
}

/** Página do teste: com ele desligado, link antigo leva aos planos. */
export function SoComTeste({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div style={{ minHeight: "70vh" }} />}>
      <Exige>{children}</Exige>
    </Suspense>
  );
}
