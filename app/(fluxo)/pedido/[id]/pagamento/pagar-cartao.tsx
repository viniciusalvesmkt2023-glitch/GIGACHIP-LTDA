"use client";

import { useRouter } from "next/navigation";
import { CartaoForm } from "../../../cartao-form";
import { pagarCartaoAction } from "./actions";

export function PagarCartao({ orderId, publicKey, valor }: { orderId: string; publicKey: string; valor: string }) {
  const router = useRouter();
  return (
    <CartaoForm
      publicKey={publicKey}
      botao={`Assinar por ${valor}/mês`}
      enviar={(token, aparelho) => pagarCartaoAction(orderId, token, aparelho)}
      aoTerminar={() => router.refresh()}
    />
  );
}
