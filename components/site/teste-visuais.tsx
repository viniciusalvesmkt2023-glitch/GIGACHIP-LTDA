import { Clock, Cpu, QrCode } from "lucide-react";
import "./teste-visuais.css";

/** QR code desenhado (enfeite, não abre nada). */
function QrFalso() {
  const cel = [
    "1111111011101111111", "1000001010001000001", "1011101001101011101", "1011101110001011101", "1011101011101011101",
    "1000001000101000001", "1111111010101111111", "0000000011100000000", "1101011100111010110", "0110100011010101101",
    "1011111101100111011", "0010010110011000100", "1110101011101101011", "0000000010110001010", "1111111001011010110",
    "1000001011100101101", "1011101000111011011", "1000001101010110100", "1111111010011101111",
  ];
  return (
    <svg viewBox="0 0 19 19" className="tv-qr" shapeRendering="crispEdges">
      {cel.flatMap((linha, y) => [...linha].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)))}
    </svg>
  );
}

/** Cartão do eSIM (QR code) e cartão do chip físico flutuando, na faixa do teste grátis (D78). */
export function TesteCartoes() {
  return (
    <div className="tv-cartoes" aria-hidden="true">
      <div className="tv-cartao tv-cartao-esim">
        <span className="tv-cartao-tag">
          <QrCode size={14} /> eSIM
        </span>
        <QrFalso />
        <small>QR Code no seu WhatsApp</small>
      </div>
      <div className="tv-cartao tv-cartao-chip">
        <span className="tv-cartao-tag is-chip">
          <Cpu size={14} /> Chip físico
        </span>
        <span className="tv-chip">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <small>Ativamos no seu chip</small>
      </div>
      <span className="tv-selo-24">
        <b>24h</b> grátis
      </span>
      <span className="tv-selo-2h">
        <Clock size={14} /> Liberado em até 2h
      </span>
    </div>
  );
}
