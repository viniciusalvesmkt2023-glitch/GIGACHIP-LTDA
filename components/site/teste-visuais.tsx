/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import { QrCode } from "lucide-react";
import "./teste-visuais.css";

const QR = [
  "1111111011101111111", "1000001010001000001", "1011101001101011101", "1011101110001011101", "1011101011101011101",
  "1000001000101000001", "1111111010101111111", "0000000011100000000", "1101011100111010110", "0110100011010101101",
  "1011111101100111011", "0010010110011000100", "1110101011101101011", "0000000010110001010", "1111111001011010110",
  "1000001011100101101", "1011101000111011011", "1000001101010110100", "1111111010011101111",
];

/** QR code desenhado (enfeite, não abre nada). */
function QrFalso() {
  const d = QR.flatMap((l, y) => [...l].map((c, x) => (c === "1" ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox="0 0 19 19" className="tv-qr" shapeRendering="crispEdges">
      <path d={d} />
    </svg>
  );
}

/**
 * Relógio do teste grátis (D88): 24 marcas em 6 blocos, um por hora, que se acendem uma a uma, com o eSIM e o chip
 * físico na frente. É só desenho: não conta tempo nenhum de verdade.
 */
export function RelogioTeste({ horas, legenda }: { horas: number; legenda: string }) {
  return (
    <div className="tv-cena" aria-hidden="true">
      <div className="tv-disco">
        {Array.from({ length: 24 }, (_, i) => (
          <i key={i} style={{ ["--i" as string]: i, ["--b" as string]: Math.floor(i / 4) }} />
        ))}
        <p>
          <b>{horas}h</b>
          {legenda}
        </p>
      </div>
      <div className="tv-esim">
        <span>
          <QrCode size={17} /> eSIM
        </span>
        <div>
          <QrFalso />
        </div>
        <img src="/vivo-logo.png" alt="" width={96} height={30} />
      </div>
      <div className="tv-sim">
        <svg viewBox="0 0 200 270">
          <defs>
            <linearGradient id="tv-c" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#a335e0" />
              <stop offset="1" stopColor="#4d0080" />
            </linearGradient>
            <linearGradient id="tv-o" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffe9a8" />
              <stop offset="0.5" stopColor="#f2b83c" />
              <stop offset="1" stopColor="#ffdf87" />
            </linearGradient>
          </defs>
          <path d="M26 2h106a24 24 0 0 1 17 7l42 42a24 24 0 0 1 7 17v176a24 24 0 0 1-24 24H26A24 24 0 0 1 2 244V26A24 24 0 0 1 26 2Z" fill="url(#tv-c)" stroke="#d9a3f7" strokeWidth="2" />
          <rect x="42" y="104" width="116" height="94" rx="20" fill="url(#tv-o)" />
          <path d="M42 136h36M42 167h36M122 136h36M122 167h36M78 104v94M122 104v94M78 151h44" fill="none" stroke="#9a6a10" strokeWidth="2.5" />
          <text x="100" y="238" textAnchor="middle" fill="#fff" fontSize="18" fontWeight="600">
            Chip físico
          </text>
        </svg>
        <img src="/vivo-logo.png" alt="" width={96} height={30} />
      </div>
    </div>
  );
}
