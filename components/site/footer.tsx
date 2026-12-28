"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import Link from "next/link";
import { ArrowUp, ArrowUpRight, Mail, MapPin, MessageCircle } from "lucide-react";
import { CONTACT_EMAIL } from "@/lib/site";
import { SelosConfianca } from "./selos";
import "./footer.css";

const RECLAME_AQUI = "https://www.reclameaqui.com.br/empresa/gigachip-ltda/";

const COLUNAS = [
  {
    titulo: "Gigachip",
    links: [
      ["Planos", "/planos"],
      ["Teste grátis 24h", "/teste-gratis"],
      ["Indique e ganhe", "/indique"],
    ],
  },
  {
    titulo: "Ajuda",
    links: [
      ["Área do Cliente", "/minha-area"],
      ["Dúvidas", "/perguntas-frequentes"],
      ["Privacidade", "/privacidade"],
    ],
  },
] as const;

/** Rodapé escuro (D88): marca, links, contato, selos e o nome gigante que acende com o mouse. */
export function SiteFooterBar({ whatsapp }: { whatsapp: string | null }) {
  return (
    <footer className="gc-footer">
      <div className="container-site ft-topo">
        <div className="ft-marca">
          <Link href="/" aria-label="Gigachip — início">
            <img src="/logo-g.png" alt="Gigachip" width={72} height={55} />
          </Link>
          <p>Linhas na rede Vivo, sem fidelidade e 100% online.</p>
        </div>
        {COLUNAS.map((c) => (
          <nav key={c.titulo} aria-label={c.titulo}>
            <h3>{c.titulo}</h3>
            <ul>
              {c.links.map(([nome, href]) => (
                <li key={href}>
                  <Link href={href}>{nome}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="ft-contato">
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="ft-zap">
              <MessageCircle size={24} />
              <span>
                Fale no WhatsApp
                <small>Tire suas dúvidas com a nossa equipe</small>
              </span>
              <ArrowUpRight size={20} />
            </a>
          )}
          <a href={`mailto:${CONTACT_EMAIL}`} className="ft-linha">
            <Mail size={18} /> {CONTACT_EMAIL}
          </a>
          <p className="ft-linha">
            <MapPin size={18} />
            <span>
              Rua Santana Soares, 102, Jardim Gonzaga
              <br />
              Juazeiro do Norte, CE · CEP 63046-530
            </span>
          </p>
        </div>
      </div>

      <div className="container-site">
        <SelosConfianca reclameAqui={RECLAME_AQUI} />
      </div>

      <div
        className="ft-nome"
        aria-hidden="true"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--fx", `${e.clientX - r.left}px`);
          e.currentTarget.style.setProperty("--fy", `${e.clientY - r.top}px`);
        }}
      >
        {["is-base", "is-luz"].map((c) => (
          <svg key={c} viewBox="0 0 1000 168" className={c}>
            <defs>
              <linearGradient id="ft-cor" x1="0" x2="1">
                <stop offset="0" stopColor="#0a82c7" />
                <stop offset="0.55" stopColor="#33c9ff" />
                <stop offset="1" stopColor="#c6ff3d" />
              </linearGradient>
            </defs>
            <text x="4" y="164" textLength="992" lengthAdjust="spacingAndGlyphs">
              GIGACHIP
            </text>
          </svg>
        ))}
      </div>

      <div className="ft-fim">
        <div className="container-site">
          <p>
            © Gigachip Ltda · CNPJ 51.968.628/0001-16 · Todos os direitos reservados.
            <br />
            Empresa independente, parceira comercial da operadora Vivo. Este não é o site oficial da Vivo. Vivo é marca
            registrada de seus respectivos titulares.
          </p>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
            Voltar ao topo <ArrowUp size={16} />
          </button>
        </div>
      </div>
    </footer>
  );
}
