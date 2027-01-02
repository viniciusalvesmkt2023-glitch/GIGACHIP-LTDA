import { ExternalLink, ScanLine } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { asaas, AsaasError } from "@/lib/integrations/asaas/client";
import { CopyButton } from "./pedido/[id]/pagamento/payment-status";

/** QR Code e código do Pix de uma cobrança do Asaas (pedido de linha e taxa do teste). */
export async function Pix({ paymentId, invoiceUrl }: { paymentId: string; invoiceUrl: string | null }) {
  const qr = await asaas.getPixQrCode(paymentId).catch((err: unknown) => {
    // Sem dados pessoais no log: só o id da cobrança e o erro do Asaas
    const detail = err instanceof AsaasError ? `${err.status} ${JSON.stringify(err.errors)}` : String(err);
    console.error(`[pagamento] QR Code PIX indisponível para ${paymentId}: ${detail}`);
    return null;
  });
  if (!qr) {
    return (
      <div className="pg-pix-wrap">
        <p className="ck-sub">
          Não conseguimos mostrar o QR Code aqui agora. Você pode pagar pela página segura do Asaas, nosso parceiro de pagamentos.
        </p>
        {invoiceUrl && (
          <a href={invoiceUrl} target="_blank" rel="noopener noreferrer" className="ck-btn">
            Abrir página de pagamento <ExternalLink size={18} />
          </a>
        )}
        <p className="pg-wait">
          <span className="pg-wait-dot" /> Tentando carregar o QR Code de novo…
        </p>
        {/* O Asaas às vezes demora para gerar o QR Code da cobrança nova: tenta de novo sozinho */}
        <AutoRefresh seconds={8} />
      </div>
    );
  }
  return (
    <div className="pg-pix-wrap">
      <div className="pg-pix">
        <div className="pg-qr">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem base64 gerada pelo Asaas */}
          <img src={`data:image/png;base64,${qr.encodedImage}`} alt="QR Code do Pix" width={190} height={190} className="pg-qr-img" />
          <span>
            <ScanLine size={14} /> Escaneie com o app do banco
          </span>
        </div>
        <div className="pg-pix-side">
          <p className="ac-how-title">Como pagar</p>
          <ol className="pg-steps">
            <li>
              <span className="ac-how-n">1</span>
              <span>
                Abra o <b>app do seu banco</b> e entre na área <b>Pix</b>.
              </span>
            </li>
            <li>
              <span className="ac-how-n">2</span>
              <span>
                Escolha <b>“Ler QR Code”</b> e aponte a câmera para o QR Code, ou <b>“Pix copia e cola”</b> e cole o código copiado.
              </span>
            </li>
            <li>
              <span className="ac-how-n">3</span>
              <span>
                Confira o valor e o nome <b>Gigachip Ltda</b> e confirme.
              </span>
            </li>
          </ol>
        </div>
      </div>
      <div className="pg-copy">
        <span className="pg-copy-label">Pix copia e cola</span>
        <code>{qr.payload}</code>
        <CopyButton text={qr.payload} />
      </div>
    </div>
  );
}
