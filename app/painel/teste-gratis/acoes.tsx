"use client";

import { useActionState, useRef, useState } from "react";
import { Camera, Check, MessageCircle, Play, Undo2, X } from "lucide-react";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";
import { testeGratisAction, type TesteState } from "./actions";

/** Botões de um pedido de teste grátis (D78). */
export function AcoesTeste({ id, status, waOutraFoto, taxa }: {
  id: string; status: "novo" | "em_teste"; waOutraFoto: string;
  /** Taxa paga que ainda pode ser devolvida (D96). */ taxa: string | null;
}) {
  const [s, a, pending] = useActionState<TesteState, FormData>(testeGratisAction, {});
  const [encerrar, setEncerrar] = useState(false);
  const [outraFoto, setOutraFoto] = useState(false);
  const [devolver, setDevolver] = useState(false);
  const refazer = useRef<HTMLFormElement>(null);
  if (s.ok) return <p className="tg2-msg is-ok">{s.message}</p>;
  return (
    <div className="tg2-acoes">
      {status === "novo" && (
        <form action={a} className="tg2-liberar">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="acao" value="liberar" />
          <input name="numero" inputMode="numeric" placeholder="Nº da linha de teste (opcional)" aria-label="Número da linha de teste" />
          <button disabled={pending} className="tg2-btn is-main">
            <Play size={15} /> Liberei o teste (começar {TRIAL_HOURS}h)
          </button>
        </form>
      )}
      {!encerrar ? (
        <div className="tg2-linha">
          <form action={a}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="acao" value="cliente" />
            <button disabled={pending} className="tg2-btn is-ok">
              <Check size={15} /> Virou cliente
            </button>
          </form>
          <button type="button" disabled={pending} className="tg2-btn" onClick={() => setEncerrar(true)}>
            <X size={15} /> Não contratou
          </button>
          {status === "novo" && (
            <button type="button" disabled={pending} className="tg2-btn" aria-expanded={outraFoto} onClick={() => setOutraFoto((v) => !v)}>
              <Camera size={15} /> Foto errada
            </button>
          )}
          {taxa && (
            <button type="button" disabled={pending} className="tg2-btn" aria-expanded={devolver} onClick={() => setDevolver((v) => !v)}>
              <Undo2 size={15} /> Não deu para liberar
            </button>
          )}
        </div>
      ) : (
        <form action={a} className="tg2-encerrar">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="acao" value="encerrar" />
          <input name="nota" maxLength={500} placeholder="Motivo (opcional). Ex.: achou caro; sinal fraco em casa" aria-label="Motivo" />
          <div className="tg2-linha">
            <button disabled={pending} className="tg2-btn is-bad">Encerrar teste</button>
            <button type="button" className="tg2-btn" onClick={() => setEncerrar(false)}>
              Voltar
            </button>
          </div>
          <p className="tg2-dica">Lembre de cancelar a linha de teste na Vivo.</p>
        </form>
      )}
      {devolver && !encerrar && (
        <form action={a} className="tg2-encerrar">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="acao" value="devolver" />
          <p className="tg2-dica">Encerra o teste e deixa anotado que falta devolver {taxa}. O estorno é feito por você, no Asaas.</p>
          <div className="tg2-linha">
            <button disabled={pending} className="tg2-btn is-bad">Encerrar e devolver {taxa}</button>
            <button type="button" className="tg2-btn" onClick={() => setDevolver(false)}>
              Voltar
            </button>
          </div>
        </form>
      )}
      {outraFoto && !encerrar && (
        <form action={a} ref={refazer} className="tg2-encerrar">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="acao" value="refazer" />
          <p className="tg2-dica">
            Abre o WhatsApp com o pedido de uma foto nova e o link do site. Este pedido sai da lista, e a pessoa pode pedir de novo{taxa ? ", sem pagar outra vez" : ""}.
          </p>
          <div className="tg2-linha">
            <a href={waOutraFoto} target="_blank" rel="noopener noreferrer" className="tg2-btn is-wa" onClick={() => refazer.current?.requestSubmit()}>
              <MessageCircle size={15} /> Pedir outra foto
            </a>
            <button type="button" className="tg2-btn" onClick={() => setOutraFoto(false)}>
              Voltar
            </button>
          </div>
        </form>
      )}
      {s.message && <p className="tg2-msg is-err">{s.message}</p>}
    </div>
  );
}
