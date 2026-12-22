"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, Check, Clock, Copy, Cpu, ImageUp, LoaderCircle, MessageCircle, QrCode } from "lucide-react";
import { parseTrialInput, TRIAL_ACTIVATION_HOURS, TRIAL_ALREADY_USED, TRIAL_HOURS, type TrialInput } from "@/lib/domain/teste-gratis";
import { whatsappLink } from "@/components/whatsapp";
import { CelularGuia, detectarSistema, type Sistema } from "../ativacao/esim-guia";
import { ERRO_IMAGEM, imagemParaEnviar, PASSOS_ESIM, readNumbers, VersoChip } from "../ativacao/registro";
import { checarTesteAction, pedirTesteAction, type PedirTesteState } from "./actions";

type Erros = Partial<Record<keyof TrialInput | "form" | "imagem", string>>;
type Plano = { slug: string; nome: string };

const semAssinatura = () => () => {};
const digits = (v: string) => v.replace(/\D/g, "");
function maskPhone(v: string) {
  const d = digits(v).replace(/^55(?=\d{11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function Campo({ label, erro, dica, children }: { label: string; erro?: string; dica?: string; children: ReactNode }) {
  return (
    <label className={`ck-field ${erro ? "has-error" : ""}`}>
      <span className="ck-label">
        {label} <span className="ck-req">*</span>
      </span>
      {children}
      {erro ? <span className="ck-error">{erro}</span> : dica ? <span className="ck-hint">{dica}</span> : null}
    </label>
  );
}

function Opcao({ ativo, onClick, icone, titulo, texto }: { ativo: boolean; onClick: () => void; icone: ReactNode; titulo: string; texto: string }) {
  return (
    <button type="button" role="radio" aria-checked={ativo} onClick={onClick} className={`ck-option ${ativo ? "is-active" : ""}`}>
      <span className="ck-option-icon">{icone}</span>
      <span className="ck-option-body">
        <strong>{titulo}</strong>
        <span>{texto}</span>
      </span>
      <span className="ck-option-radio" aria-hidden="true" />
    </button>
  );
}

/** Escolher a imagem (print ou foto): reduz no celular antes de enviar. */
function Imagem({ rotulo, erro, onPronta }: { rotulo: string; erro?: string; onPronta: (f: File | null, previa: string | null) => void }) {
  const [estado, setEstado] = useState<{ nome: string; previa: string | null } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  return (
    <label className={`ac-upload ${estado ? "has-file" : ""} ${erro || falha ? "has-error" : ""}`}>
      {estado ? (
        <>
          {estado.previa ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local
            <img src={estado.previa} alt="" className="ac-upload-preview" />
          ) : (
            <span className="ac-upload-preview ac-upload-noprev">
              <ImageUp size={22} />
            </span>
          )}
          <span className="ac-upload-body">
            <strong>{estado.nome}</strong>
            <span className="ac-read-ok">
              <Check size={14} /> Imagem pronta para enviar
            </span>
            <span className="ac-upload-change">Trocar imagem</span>
          </span>
        </>
      ) : (
        <>
          <span className="ac-upload-icon">{lendo ? <LoaderCircle size={26} className="animate-spin" /> : <ImageUp size={26} />}</span>
          <strong>{lendo ? "Preparando a imagem…" : rotulo}</strong>
          <span>Toque para escolher da galeria ou tirar uma foto</span>
        </>
      )}
      {(falha || erro) && <span className="ck-error">{falha ?? erro}</span>}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={async (e) => {
          const f = e.currentTarget.files?.[0];
          if (!f) return;
          setLendo(true);
          setFalha(null);
          const blob = await imagemParaEnviar(f);
          setLendo(false);
          if (!blob) {
            setEstado(null);
            setFalha(ERRO_IMAGEM);
            return onPronta(null, null);
          }
          const arquivo = new File([blob], blob.type === "image/jpeg" ? "imagem.jpg" : f.name, { type: blob.type || f.type });
          const previa = blob.type.startsWith("image/") && blob.type !== "image/heic" ? URL.createObjectURL(blob) : null;
          setEstado({ nome: f.name, previa });
          onPronta(arquivo, previa);
        }}
      />
    </label>
  );
}

/** Pedido de teste grátis em 3 etapas (D78): dados → ID do aparelho ou foto do chip → pronto. */
export function PedidoTeste({ planos, planoInicial }: { planos: Plano[]; planoInicial: string }) {
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [dados, setDados] = useState({ fullName: "", phone: "", email: "", simType: "" as "" | "esim" | "physical", planSlug: planoInicial, aceite: false, site: "" });
  const [erros, setErros] = useState<Erros>({});
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<Extract<PedirTesteState, { ok: true }> | null>(null);
  const [pending, start] = useTransition();
  const [bloqueado, setBloqueado] = useState(false);
  // Leitura dos números do print/foto no navegador (OCR): vira "impressão digital" contra pedido repetido (D79)
  const leitura = useRef<Promise<{ imeis: string[]; eid: string | null; iccid: string | null } | null> | null>(null);
  const escolherImagem = (f: File | null) => {
    setArquivo(f);
    leitura.current = f ? readNumbers(f).catch(() => null) : null;
  };
  const detectado = useSyncExternalStore(semAssinatura, detectarSistema, () => "android" as Sistema);
  const [os, setOs] = useState<Sistema | null>(null);
  const sistema = os ?? detectado;
  const [passo, setPasso] = useState(1);
  const [copiado, setCopiado] = useState(false);
  const set = <K extends keyof typeof dados>(k: K, v: (typeof dados)[K]) => {
    setDados((d) => ({ ...d, [k]: v }));
    // o aviso do campo some assim que a pessoa mexe nele
    setErros((e) => (e[k as keyof Erros] || e.form ? { ...e, [k]: undefined, form: undefined } : e));
  };
  const esim = dados.simType === "esim";

  const validar = () => {
    const { fullName, phone, email, simType, planSlug } = dados;
    const r = parseTrialInput({ fullName, phone, email, simType, planSlug, aceite: dados.aceite ? "sim" : "" });
    if (!r.ok) {
      setErros(r.errors);
      return false;
    }
    setErros({});
    return true;
  };

  const enviar = (semImagem: boolean) => {
    if (!semImagem && !arquivo) return setErros({ imagem: esim ? "Escolha o print da tela do *#06#." : "Escolha a foto do verso do chip." });
    const fd = new FormData();
    fd.set("fullName", dados.fullName);
    fd.set("phone", dados.phone);
    fd.set("email", dados.email);
    fd.set("simType", dados.simType);
    fd.set("planSlug", dados.planSlug);
    fd.set("aceite", dados.aceite ? "sim" : "");
    fd.set("site", dados.site);
    if (!semImagem && arquivo) fd.set("imagem", arquivo);
    start(async () => {
      if (!semImagem && leitura.current) {
        const lido = await Promise.race([leitura.current, new Promise<null>((ok) => window.setTimeout(() => ok(null), 9000))]);
        if (lido) {
          fd.set("eid", lido.eid ?? "");
          fd.set("imeis", lido.imeis.join(","));
          fd.set("iccid", lido.iccid ?? "");
        }
      }
      const r = await pedirTesteAction(fd);
      if (!r.ok && r.jaTestou) {
        setBloqueado(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (r.ok) {
        setResultado(r);
        setEtapa(3);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setErros({ ...(r.errors ?? {}), form: r.message });
        if (r.errors && Object.keys(r.errors).some((k) => k !== "imagem")) setEtapa(1);
      }
    });
  };

  if (bloqueado) {
    const wa = whatsappLink("Olá! Já fiz o teste grátis da Gigachip e quero contratar.");
    return (
      <div className="tg-ok">
        <span className="tg-ok-ic tg-ok-ic-bloq">
          <AlertTriangle size={28} />
        </span>
        <p className="ck-kicker">Teste grátis</p>
        <h1 className="ck-title">Você já fez o seu teste grátis</h1>
        <p className="ck-sub">{TRIAL_ALREADY_USED}</p>
        <div className="tg-bloq-botoes">
          <Link href="/#planos" className="ck-btn">
            Ver os planos <ArrowRight size={18} />
          </Link>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="ck-back">
              <MessageCircle size={17} /> Falar no WhatsApp
            </a>
          )}
        </div>
      </div>
    );
  }

  if (etapa === 3 && resultado) {
    return (
      <div className="tg-ok">
        <span className="tg-ok-ic">
          <Check size={30} strokeWidth={3} />
        </span>
        <p className="ck-kicker">Pedido de teste nº {resultado.numero}</p>
        <h1 className="ck-title">{resultado.repetido ? "Já estamos com o seu pedido!" : "Pedido recebido! 🎉"}</h1>
        <p className="ck-sub">
          A ativação do teste é feita <b>manualmente</b> pela nossa equipe e leva <b>até {TRIAL_ACTIVATION_HOURS} horas</b>. Vamos te chamar no
          WhatsApp <b>{dados.phone}</b> para combinar e liberar a sua linha.
        </p>
        <ul className="tg-ok-lista">
          <li>
            <Clock size={18} />
            <span>
              Depois de liberado, você usa a linha por <b>{TRIAL_HOURS} horas</b>, de verdade, na rede Vivo.
            </span>
          </li>
          {esim ? (
            <li>
              <QrCode size={18} />
              <span>
                Vamos mandar o <b>QR Code do eSIM</b> no WhatsApp. Deixe o celular conectado ao Wi-Fi para instalar.
              </span>
            </li>
          ) : (
            <li>
              <Cpu size={18} />
              <span>
                Deixe o <b>chip</b> à mão: avisamos no WhatsApp quando a linha estiver ativa nele.
              </span>
            </li>
          )}
          <li>
            <MessageCircle size={18} />
            <span>Gostou? É só contratar pelo site e a linha continua com você.</span>
          </li>
        </ul>
        <Link href="/#planos" className="ck-btn">
          Ver os planos <ArrowRight size={18} />
        </Link>
      </div>
    );
  }

  return (
    <div>
      <ol className="tg-etapas" aria-label="Etapas">
        {["Seus dados", esim ? "ID do celular" : dados.simType === "physical" ? "Foto do chip" : "ID / foto", "Pronto"].map((t, i) => (
          <li key={t} className={i + 1 < etapa ? "is-feito" : i + 1 === etapa ? "is-agora" : ""}>
            <span>{i + 1 < etapa ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
            {t}
          </li>
        ))}
      </ol>

      {etapa === 1 && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!validar()) return;
            start(async () => {
              // Um teste por pessoa (D79): já testou com este WhatsApp ou e-mail? Avisa logo.
              const c = await checarTesteAction(dados.phone, dados.email).catch(() => ({ jaTestou: false, aberto: null }));
              if (c.jaTestou) setBloqueado(true);
              else if (c.aberto) {
                setResultado({ ok: true, numero: c.aberto, repetido: true });
                setEtapa(3);
              } else setEtapa(2);
              window.scrollTo({ top: 0, behavior: "smooth" });
            });
          }}
        >
          <p className="ck-kicker">Teste grátis por {TRIAL_HOURS} horas</p>
          <h1 className="ck-title">Vamos preparar o seu teste</h1>
          <p className="ck-sub">Só precisamos de alguns dados para te chamar no WhatsApp e liberar a linha.</p>

          <div className="ck-form">
            <Campo label="Nome completo" erro={erros.fullName}>
              <input className="ck-input" autoComplete="name" placeholder="Seu nome e sobrenome" value={dados.fullName} onChange={(e) => set("fullName", e.target.value)} />
            </Campo>
            <Campo label="WhatsApp" erro={erros.phone} dica="Vamos falar com você por aqui.">
              <input
                className="ck-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(00) 90000-0000"
                value={dados.phone}
                onChange={(e) => set("phone", maskPhone(e.target.value))}
              />
            </Campo>
            <Campo label="E-mail" erro={erros.email}>
              <input className="ck-input" type="email" autoComplete="email" placeholder="voce@email.com" value={dados.email} onChange={(e) => set("email", e.target.value)} />
            </Campo>
            {planos.length > 0 && (
              <label className="ck-field">
                <span className="ck-label">Plano que você quer testar</span>
                <select className="ck-input" value={dados.planSlug} onChange={(e) => set("planSlug", e.target.value)}>
                  <option value="">Ainda não sei</option>
                  {planos.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {/* anti-robô: escondido de pessoas */}
          <input type="text" name="site" tabIndex={-1} autoComplete="off" className="tg-mel" value={dados.site} onChange={(e) => set("site", e.target.value)} aria-hidden="true" />

          <p className="ck-label mt-5">Como você quer testar? <span className="ck-req">*</span></p>
          <div className="ck-options" role="radiogroup" aria-label="Tipo de chip">
            <Opcao
              ativo={esim}
              onClick={() => set("simType", "esim")}
              icone={<QrCode size={22} />}
              titulo="eSIM (mais fácil)"
              texto="Chip digital: você recebe um QR Code no WhatsApp. Precisa de celular com eSIM."
            />
            <Opcao
              ativo={dados.simType === "physical"}
              onClick={() => set("simType", "physical")}
              icone={<Cpu size={22} />}
              titulo="Chip físico"
              texto="Você manda a foto do verso do chip Vivo e ativamos a linha nele."
            />
          </div>
          {erros.simType && <p className="ck-error">{erros.simType}</p>}
          {dados.simType === "physical" && (
            <p className="tg-alerta">
              <AlertTriangle size={18} />
              <span>
                <b>Atenção:</b> no chip físico, se você <b>não contratar</b> depois do teste, aquele chip fica <b>inutilizável</b> — não dá
                para usar de novo.
              </span>
            </p>
          )}

          <label className={`tg-aceite ${erros.aceite ? "has-error" : ""}`}>
            <input type="checkbox" checked={dados.aceite} onChange={(e) => set("aceite", e.target.checked)} />
            <span>
              Entendi: o teste dura {TRIAL_HOURS} horas, a ativação é manual e leva até {TRIAL_ACTIVATION_HOURS} horas
              {dados.simType === "physical" ? ", e o chip fica inutilizável se eu não contratar" : ""}.
            </span>
          </label>
          {erros.aceite && <p className="ck-error">{erros.aceite}</p>}
          {erros.form && <p className="ck-error">{erros.form}</p>}

          <button type="submit" className="ck-btn" disabled={pending}>
            {pending ? (
              <>
                <LoaderCircle size={18} className="animate-spin" /> Conferindo…
              </>
            ) : (
              <>
                Continuar <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>
      )}

      {etapa === 2 && esim && (
        <div>
          <p className="ck-kicker">Último passo</p>
          <h1 className="ck-title">Envie o ID do seu celular</h1>
          <p className="ck-sub">Para criar o eSIM, a Vivo precisa dos números do seu aparelho (EID e IMEI). É rápido: siga os passos.</p>
          <div className="eg-os" role="radiogroup" aria-label="Qual é o seu celular?">
            <span>Seu celular:</span>
            {(["ios", "android"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={sistema === s} className={sistema === s ? "is-on" : ""} onClick={() => setOs(s)}>
                {s === "ios" ? "iPhone" : "Android"}
              </button>
            ))}
          </div>
          {passo <= PASSOS_ESIM.length ? (
            <div className="eg-box">
              <CelularGuia key={`${sistema}-${passo}`} passo={passo} os={sistema} />
              <div className="eg-text">
                <p className="eg-count">
                  Passo {passo} de {PASSOS_ESIM.length}
                </p>
                <h2 className="eg-title">{PASSOS_ESIM[passo - 1]!.titulo}</h2>
                <p className="eg-desc">{PASSOS_ESIM[passo - 1]!.texto(sistema)}</p>
                {passo === 2 && (
                  <div className="eg-code">
                    <span>*#06#</span>
                    <button
                      type="button"
                      className={copiado ? "is-copied" : ""}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText("*#06#");
                        } catch {
                          /* o código continua visível */
                        }
                        setCopiado(true);
                        window.setTimeout(() => setCopiado(false), 2500);
                      }}
                    >
                      {copiado ? <Check size={16} /> : <Copy size={16} />} {copiado ? "Copiado!" : "Copiar código"}
                    </button>
                  </div>
                )}
                <div className="eg-nav">
                  <button type="button" className="ck-back eg-back" onClick={() => (passo > 1 ? setPasso((p) => p - 1) : setEtapa(1))}>
                    Voltar
                  </button>
                  <button type="button" className="ck-btn eg-next" onClick={() => setPasso((p) => p + 1)}>
                    {passo === PASSOS_ESIM.length ? "Já tirei o print" : "Próximo"} <ArrowRight size={18} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="eg-title mt-6">Agora envie o print</h2>
              <p className="eg-desc">Escolha na galeria o print da tela com o EID e o IMEI.</p>
              <Imagem rotulo="Escolher o print" erro={erros.imagem} onPronta={(f) => escolherImagem(f)} />
              <Enviar pending={pending} erro={erros.form} onEnviar={enviar} onVoltar={() => setPasso(PASSOS_ESIM.length)} />
            </div>
          )}
        </div>
      )}

      {etapa === 2 && dados.simType === "physical" && (
        <div>
          <p className="ck-kicker">Último passo</p>
          <h1 className="ck-title">Envie a foto do seu chip</h1>
          <p className="ck-sub">Para ativar a linha de teste, precisamos do número do chip, que fica no verso da embalagem.</p>
          <div className="ac-how">
            <div>
              <p className="ac-how-title">Como fazer</p>
              <ol className="tg-passos">
                <li>
                  Pegue o <b>chip Vivo novo</b>, ainda <b>lacrado</b> na embalagem.
                </li>
                <li>
                  Vire a embalagem: no verso tem um <b>código de barras</b> e um número que começa com <b>8955</b>.
                </li>
                <li>Tire uma foto nítida do verso, com boa luz e sem reflexo, e envie aqui embaixo.</li>
              </ol>
            </div>
            <VersoChip />
          </div>
          <Imagem rotulo="Escolher a foto do chip" erro={erros.imagem} onPronta={(f) => escolherImagem(f)} />
          <Enviar pending={pending} erro={erros.form} onEnviar={enviar} onVoltar={() => setEtapa(1)} />
        </div>
      )}
    </div>
  );
}

function Enviar({ pending, erro, onEnviar, onVoltar }: { pending: boolean; erro?: string; onEnviar: (semImagem: boolean) => void; onVoltar: () => void }) {
  return (
    <>
      {erro && <p className="ck-error">{erro}</p>}
      <p className="tg-aviso2">
        <Clock size={16} />
        <span>
          Ao enviar, nossa equipe ativa o teste <b>manualmente</b> em <b>até {TRIAL_ACTIVATION_HOURS} horas</b> e te chama no WhatsApp.
        </span>
      </p>
      <div className="ck-actions">
        <button type="button" className="ck-back" onClick={onVoltar} disabled={pending}>
          Voltar
        </button>
        <button type="button" className="ck-btn" onClick={() => onEnviar(false)} disabled={pending}>
          {pending ? (
            <>
              <LoaderCircle size={18} className="animate-spin" /> Enviando…
            </>
          ) : (
            <>
              Pedir meu teste grátis <ArrowRight size={18} />
            </>
          )}
        </button>
      </div>
      <button type="button" className="tg-depois" onClick={() => onEnviar(true)} disabled={pending}>
        Não consigo agora — enviar o pedido e mandar a imagem depois pelo WhatsApp
      </button>
    </>
  );
}
