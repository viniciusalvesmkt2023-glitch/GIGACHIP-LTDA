/* eslint-disable @next/next/no-img-element -- ícone pequeno e estático */
import type { ReactNode } from "react";
import {
  BadgeCheck,
  Camera,
  Check,
  FileText,
  IdCard,
  Mail,
  PenLine,
  ScanFace,
  Signal,
  Star,
  UserRound,
} from "lucide-react";

/**
 * Mesmo celular do topo, com as telas do passo a passo (D88): escolher o plano, pagar com PIX,
 * enviar os dados do chip, assinar e linha ativada. As telas ficam empilhadas; a que recebe
 * `is-on` aparece e toca as próprias animações (tudo em CSS, `home-celular.css`). É só ilustração:
 * nenhum número é real e nenhum preço aparece aqui (os preços vêm do cadastro, nos cartões).
 */
export const TELAS = 5;

function Status() {
  return (
    <div className="phone-status">
      <span>9:41</span>
      <span className="phone-cam" aria-hidden="true" />
      <span className="phone-signal">
        <i />
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

function Topo({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <div className="px-tela-topo">
      <span className="app-logo">
        <img src="/logo-g.png" alt="" width={22} height={17} />
      </span>
      <span>
        <small>{sub}</small>
        <strong>{titulo}</strong>
      </span>
    </div>
  );
}

function TelaPlano() {
  return (
    <>
      <Topo sub="Gigachip" titulo="Escolha seu plano" />
      {[200, 300, 400].map((gb) => (
        <div key={gb} className={`px-op ${gb === 300 ? "is-sel" : ""}`}>
          <span className="px-op-gb">
            {gb}
            <small>GB</small>
          </span>
          <span className="px-op-bar">
            <i style={{ width: `${gb / 4}%` }} />
          </span>
          <span className="px-op-bola">
            <Check size={13} strokeWidth={3.5} />
          </span>
        </div>
      ))}
      <p className="px-op-nota">
        <Star size={12} fill="currentColor" /> Ligações ilimitadas em todos
      </p>
      <span className="px-tela-btn">Continuar</span>
      <span className="px-dedo" />
    </>
  );
}

// desenho do QR (enfeite: não leva a lugar nenhum)
const QR = [
  "1111111010101111111",
  "1000001001101000001",
  "1011101011001011101",
  "1011101000101011101",
  "1011101011101011101",
  "1000001010001000001",
  "1111111010101111111",
  "0000000011000000000",
  "1101011100111010110",
  "0110100011010101101",
  "1011111101100111011",
  "0000000010110001010",
  "1111111001011010110",
  "1000001011100101101",
  "1011101000111011011",
  "1011101011001100100",
  "1011101001101110111",
  "1000001001010110100",
  "1111111010011101111",
];

function TelaPix() {
  return (
    <>
      <Topo sub="Pagamento" titulo="Pague com PIX" />
      <div className="px-qr">
        <svg viewBox="0 0 19 19" shapeRendering="crispEdges">
          {QR.flatMap((l, y) =>
            [...l].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)),
          )}
        </svg>
        <i className="px-qr-luz" />
      </div>
      <p className="px-legenda">Aponte a câmera ou copie o código</p>
      <span className="px-tela-btn is-claro">Copiar código PIX</span>
      <div className="px-pago">
        <span>
          <Check size={34} strokeWidth={3.5} />
        </span>
        <strong>Pagamento confirmado</strong>
      </div>
    </>
  );
}

function TelaChip() {
  return (
    <div className="px-disc">
      <p className="px-disc-num" aria-hidden="true">
        {[..."*#06#"].map((c, i) => (
          <b key={i} style={{ ["--n" as string]: i }}>
            {c}
          </b>
        ))}
      </p>
      <div className="px-teclas">
        {[..."123456789*0#"].map((t) => (
          <span key={t} className={"*#06".includes(t) ? `t${"*#06".indexOf(t)}` : ""}>
            {t}
          </span>
        ))}
      </div>
      <div className="px-id">
        <strong>Dados do aparelho</strong>
        <p>
          IMEI <i />
        </p>
        <p>
          EID <i />
        </p>
        <span className="px-id-ok">
          <Camera size={14} /> Print enviado
        </span>
      </div>
      <i className="px-flash" />
    </div>
  );
}

function TelaContrato() {
  return (
    <>
      <Topo sub="Contrato digital" titulo="Assine pelo e-mail" />
      <div className="px-rosto">
        <UserRound size={92} strokeWidth={1.1} />
        <i />
        <svg viewBox="0 0 120 150" aria-hidden="true">
          <ellipse cx="60" cy="75" rx="54" ry="69" pathLength="100" />
        </svg>
      </div>
      <div className="px-docs">
        <span>
          <IdCard size={17} /> Documento <Check size={14} strokeWidth={3.5} />
        </span>
        <span>
          <ScanFace size={17} /> Selfie <Check size={14} strokeWidth={3.5} />
        </span>
      </div>
      <div className="px-assina">
        <FileText size={16} />
        <svg viewBox="0 0 170 44" aria-hidden="true">
          <path
            pathLength="100"
            d="M6 32c10-22 20-30 22-22s-16 28-8 26 18-22 24-20-6 18 2 16 12-14 18-13-2 13 5 11 13-18 19-16-5 17 4 14 16-10 26-9 20 6 44-4"
          />
        </svg>
        <PenLine size={16} />
      </div>
    </>
  );
}

function TelaAtiva() {
  return (
    <div className="px-ativa">
      <div className="px-ativa-selo">
        <i />
        <i />
        <span>
          <BadgeCheck size={54} />
        </span>
      </div>
      <strong>Linha ativada!</strong>
      <p>É só usar. O mês inteiro.</p>
      <div className="px-ativa-sinal">
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} style={{ ["--n" as string]: n }} />
        ))}
      </div>
      <div className="px-ativa-card">
        <Signal size={18} />
        <span>
          Rede Vivo <small>sinal no máximo</small>
        </span>
      </div>
      <div className="px-ativa-card">
        <Mail size={18} />
        <span>
          Seu número novo <small>chegou no seu e-mail</small>
        </span>
      </div>
    </div>
  );
}

const CONTEUDO: ReactNode[] = [
  <TelaPlano key="p" />,
  <TelaPix key="x" />,
  <TelaChip key="c" />,
  <TelaContrato key="a" />,
  <TelaAtiva key="v" />,
];

export function CelularApp({ tela }: { tela: number }) {
  return (
    <div className="px-fone" aria-hidden="true">
      <div className="phone">
        <div className="phone-screen">
          <Status />
          <div className="px-telas">
            {CONTEUDO.map((c, i) => (
              <div key={i} className={`px-tela ${i === tela ? "is-on" : i < tela ? "ja-foi" : ""}`}>
                {c}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
