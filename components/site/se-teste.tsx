import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { textosTeste } from "@/lib/domain/teste-oferta";
import { ofertaTeste } from "@/lib/server/teste-site";

/** O que aparece muda com o preço do teste (D96): a função recebe os textos prontos. */
type Conteudo = (t: ReturnType<typeof textosTeste>) => ReactNode;

async function Escolhe({ children, senao }: { children: Conteudo; senao: ReactNode }) {
  const o = await ofertaTeste();
  return o.ligado ? children(textosTeste(o.valorCents)) : senao;
}

/** Só aparece com o teste ligado em Configurações (D95). Enquanto carrega, vale o `senao`: nada pisca na tela. */
export function SeTeste({ children, senao = null }: { children: Conteudo; senao?: ReactNode }) {
  return (
    <Suspense fallback={senao}>
      <Escolhe senao={senao}>{children}</Escolhe>
    </Suspense>
  );
}

async function Exige({ children }: { children: Conteudo }) {
  const o = await ofertaTeste();
  if (!o.ligado) redirect("/planos");
  return children(textosTeste(o.valorCents));
}

/** Página do teste: com ele desligado, link antigo leva aos planos. */
export function SoComTeste({ children }: { children: Conteudo }) {
  return (
    <Suspense fallback={<div style={{ minHeight: "70vh" }} />}>
      <Exige>{children}</Exige>
    </Suspense>
  );
}
