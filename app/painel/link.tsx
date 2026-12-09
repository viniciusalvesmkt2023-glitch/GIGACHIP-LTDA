import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Link do painel: sem pré-carregamento. O <Link> padrão pré-carrega as telas dos links visíveis
 * (e, ao passar o mouse, a tela inteira com os dados): no painel isso abria dezenas de consultas
 * extras ao banco por tela, e o clique de verdade ficava na fila atrás delas. Sem isso, o clique
 * mostra a tela de espera na hora e os dados chegam em seguida.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} prefetch={false} />;
}
