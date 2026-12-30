"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Lock } from "lucide-react";
import type { EnvioCartao } from "@/lib/server/cartao";

/*
 * Formulário do cartão (D94). Número, validade e código são campos do PRÓPRIO Mercado Pago (iframes): o
 * que o cliente digita neles não passa pelo nosso site nem pelo nosso servidor. Sai daqui só um token de
 * uso único. O nome e o CPF do titular também vão direto para o Mercado Pago.
 */

type Campo = "cardNumber" | "expirationDate" | "securityCode";
type CampoMp = {
  mount(id: string): CampoMp;
  unmount(): void;
  on(evento: string, fn: (d?: { errorMessages?: unknown[] }) => void): CampoMp;
};
type Mp = {
  fields: {
    create(campo: Campo, o: { placeholder?: string; style?: Record<string, string> }): CampoMp;
    createCardToken(d: { cardholderName: string; identificationType: string; identificationNumber: string }): Promise<{ id: string }>;
  };
};
declare global {
  interface Window {
    MercadoPago?: new (key: string, o?: { locale?: string }) => Mp;
    MP_DEVICE_SESSION_ID?: string;
  }
}

const SDK = "https://sdk.mercadopago.com/js/v2";
let carregando: Promise<void> | null = null;
function carregarSdk(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  carregando ??= new Promise<void>((ok, falha) => {
    const s = document.createElement("script");
    s.src = SDK;
    s.onload = () => ok();
    s.onerror = () => {
      carregando = null;
      s.remove();
      falha(new Error("sdk"));
    };
    document.head.append(s);
  });
  return carregando;
}

/**
 * Identificação do aparelho, usada pelo Mercado Pago contra fraude: sem ela, mais compras boas são recusadas.
 * O SDK costuma criá-la; se não criou, carrega o script próprio deles e espera um pouco.
 */
const SEGURANCA = "https://www.mercadopago.com/v2/security.js";
async function aparelhoId(espera: number): Promise<string | null> {
  for (let t = 0; !window.MP_DEVICE_SESSION_ID && t < espera; t += 200) await new Promise((r) => setTimeout(r, 200));
  return window.MP_DEVICE_SESSION_ID ?? null;
}
async function prepararAparelho() {
  if ((await aparelhoId(1000)) || document.querySelector(`script[src="${SEGURANCA}"]`)) return;
  const s = document.createElement("script");
  s.src = SEGURANCA;
  s.setAttribute("view", "checkout");
  document.head.append(s);
}

const CAMPOS: { campo: Campo; label: string; dica: string; erro: string }[] = [
  { campo: "cardNumber", label: "Número do cartão", dica: "0000 0000 0000 0000", erro: "Confira o número do cartão." },
  { campo: "expirationDate", label: "Validade", dica: "MM/AA", erro: "Confira a validade." },
  { campo: "securityCode", label: "Código (CVV)", dica: "123", erro: "Confira o código." },
];

const cpfMascara = (v: string) =>
  v.replace(/\D/g, "").slice(0, 11).replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");

export function CartaoForm({ publicKey, botao, enviar, aoTerminar }: {
  publicKey: string;
  botao: string;
  enviar: (token: string, aparelho: string | null) => Promise<EnvioCartao>;
  aoTerminar: (r: EnvioCartao) => void;
}) {
  const mp = useRef<Mp | null>(null);
  const [pronto, setPronto] = useState<"carregando" | "sim" | "falhou">("carregando");
  const [tentativa, setTentativa] = useState(0);
  const [erros, setErros] = useState<Partial<Record<Campo | "nome" | "cpf", string>>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");

  useEffect(() => {
    let vivo = true;
    let montados: CampoMp[] = [];
    carregarSdk()
      .then(() => {
        if (!vivo) return;
        const m = new window.MercadoPago!(publicKey, { locale: "pt-BR" });
        montados = CAMPOS.map(({ campo, dica, erro }) => {
          const c = m.fields.create(campo, { placeholder: dica, style: { fontSize: "16px", color: "#0f172a", placeholderColor: "#94a3b8" } }).mount(`mp-${campo}`);
          c.on("validityChange", (d) => setErros((e) => ({ ...e, [campo]: d?.errorMessages?.length ? erro : undefined })));
          return c;
        });
        mp.current = m;
        void prepararAparelho();
        setPronto("sim");
      })
      .catch(() => vivo && setPronto("falhou"));
    return () => {
      vivo = false;
      mp.current = null;
      for (const c of montados) {
        try {
          c.unmount();
        } catch {
          /* já saiu da tela */
        }
      }
    };
  }, [publicKey, tentativa]);

  async function aoEnviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || !mp.current) return;
    const novos = {
      ...erros,
      nome: nome.trim().split(/\s+/).length < 2 ? "Digite o nome como está no cartão." : undefined,
      cpf: cpf.replace(/\D/g, "").length !== 11 ? "Digite o CPF do dono do cartão." : undefined,
    };
    setErros(novos);
    setMsg(null);
    if (Object.values(novos).some(Boolean)) return;
    setEnviando(true);
    let r: EnvioCartao;
    try {
      const token = await mp.current.fields
        .createCardToken({ cardholderName: nome.trim(), identificationType: "CPF", identificationNumber: cpf.replace(/\D/g, "") })
        .catch(() => null);
      r = token?.id ? await enviar(token.id, await aparelhoId(3000)) : { ok: false, message: "Confira o número, a validade e o código do cartão." };
    } catch {
      r = { ok: false, message: "A internet falhou no meio do caminho. Atualize a página antes de tentar de novo." };
    }
    setEnviando(false);
    if (r.ok) aoTerminar(r);
    else setMsg(r.message ?? "Não deu certo. Tente de novo.");
  }

  return (
    <form className="mpc" onSubmit={aoEnviar} noValidate>
      {pronto === "falhou" && (
        <p className="ck-alert" role="alert">
          O formulário do cartão não carregou.{" "}
          <button type="button" className="ac-link" onClick={() => { setPronto("carregando"); setTentativa((n) => n + 1); }}>
            Tentar de novo
          </button>
        </p>
      )}
      <div className="ck-form">
        {CAMPOS.map(({ campo, label }) => (
          <div key={campo} className={`ck-field ${campo === "cardNumber" ? "ck-span-2" : ""} ${erros[campo] ? "has-error" : ""}`}>
            <span className="ck-label">{label}</span>
            <div className={`ck-input mpc-campo ${pronto === "carregando" ? "is-vazio" : ""}`} id={`mp-${campo}`} />
            {erros[campo] && <span className="ck-error">{erros[campo]}</span>}
          </div>
        ))}
        <label className={`ck-field ${erros.nome ? "has-error" : ""}`}>
          <span className="ck-label">Nome no cartão</span>
          <input className="ck-input" autoComplete="cc-name" placeholder="Como está escrito no cartão" value={nome} onChange={(e) => setNome(e.target.value)} />
          {erros.nome && <span className="ck-error">{erros.nome}</span>}
        </label>
        <label className={`ck-field ${erros.cpf ? "has-error" : ""}`}>
          <span className="ck-label">CPF do dono do cartão</span>
          <input className="ck-input" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(cpfMascara(e.target.value))} />
          {erros.cpf && <span className="ck-error">{erros.cpf}</span>}
        </label>
      </div>
      {msg && (
        <p className="ck-alert" role="alert">
          {msg}
        </p>
      )}
      <button type="submit" className="ck-btn" disabled={enviando || pronto !== "sim"}>
        {enviando ? <LoaderCircle size={18} className="animate-spin" /> : <Lock size={18} />} {enviando ? "Conferindo o cartão..." : botao}
      </button>
    </form>
  );
}
