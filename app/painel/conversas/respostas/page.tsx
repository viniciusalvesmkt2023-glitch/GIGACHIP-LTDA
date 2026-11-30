import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowDown, ArrowUp, Paperclip, Trash2 } from "lucide-react";
import { requireStaff } from "@/lib/server/staff-auth";
import { listQuickReplies } from "@/lib/server/whatsapp";
import { PanelLoading, PanelShell } from "../../shell";
import { deleteQuickReplyAction, moveQuickReplyAction } from "../actions";
import { QuickReplyForm } from "./form";
import "../conversas.css";

export const metadata: Metadata = { title: "Respostas rápidas" };

async function Content() {
  const staff = await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const list = await listQuickReplies();
  return (
    <PanelShell staff={staff}>
      <Link href="/painel/conversas" className="od-back">← Conversas</Link>
      <div className="pn-head">
        <h1>Respostas rápidas</h1>
        <p>Aparecem como botões acima da caixa de escrever. Texto entra na caixa para você conferir; arquivo é enviado com o texto como legenda.</p>
      </div>

      <section className="rr-card">
        <h2>Nova resposta</h2>
        <QuickReplyForm />
      </section>

      {list.length > 0 && (
        <section className="rr-card">
          <h2>Suas respostas ({list.length})</h2>
          <ul className="rr-list">
            {list.map((q, i) => (
              <li key={q.id}>
                <div className="rr-row">
                  <strong>
                    {q.fileName && <Paperclip size={13} />} {q.title}
                  </strong>
                  <div className="rr-actions">
                    <form action={moveQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="dir" value="cima" />
                      <button disabled={i === 0} aria-label="Subir"><ArrowUp size={15} /></button>
                    </form>
                    <form action={moveQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="dir" value="baixo" />
                      <button disabled={i === list.length - 1} aria-label="Descer"><ArrowDown size={15} /></button>
                    </form>
                    <form action={deleteQuickReplyAction}>
                      <input type="hidden" name="id" value={q.id} />
                      <button className="rr-del" aria-label={`Apagar ${q.title}`}><Trash2 size={15} /></button>
                    </form>
                  </div>
                </div>
                <details>
                  <summary>Editar</summary>
                  <QuickReplyForm reply={q} />
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PanelShell>
  );
}

export default function RespostasPage() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content />
    </Suspense>
  );
}
