/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleHelp, Mail, ShieldCheck, Smartphone, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";
import { IconWhatsapp } from "@/components/icons";
import { whatsappLink } from "@/components/whatsapp";
import { COMMUNITY_URL, CONTACT_EMAIL, RECLAME_AQUI_URL } from "@/lib/site";
import "./links.css";

export const metadata: Metadata = {
  title: "Links",
  description: "Planos na rede Vivo, sem fidelidade e 100% online. Fale com a Gigachip no WhatsApp.",
};

type BioLink = {
  label: string;
  hint?: string;
  href: string;
  icon: ReactNode;
  /** "destaque" = botão azul; "whatsapp" = botão verde; sem nada = botão escuro. */
  tone?: "destaque" | "whatsapp";
  /** Abre em outra aba (sites de fora: WhatsApp, Reclame Aqui). */
  external?: boolean;
};

/**
 * Link da bio (tipo Linktree) — gigachip.com.br/links.
 * Para incluir, tirar ou reordenar botões, edite só esta lista.
 * Nunca coloque CPF ou outros dados pessoais nas mensagens do WhatsApp.
 */
function bioLinks(): BioLink[] {
  const wa = whatsappLink("Olá! Vim pelo link da bio e quero saber dos planos da Gigachip.");
  const links: (BioLink | null)[] = [
    {
      label: "Ver planos e contratar",
      hint: "Escolha o seu e contrate em minutos",
      href: "/planos",
      icon: <Smartphone size={20} />,
      tone: "destaque",
    },
    wa ? {
      label: "Falar no WhatsApp",
      hint: "Tire suas dúvidas com a gente",
      href: wa,
      icon: <IconWhatsapp className="h-5 w-5" />,
      tone: "whatsapp",
      external: true,
    } : null,
    { label: "Área do Cliente", hint: "Faturas, pedido e indicação", href: "/minha-area", icon: <UserRound size={20} /> },
    { label: "Comunidade Gigachip", hint: "Avisos e novidades no WhatsApp", href: COMMUNITY_URL, icon: <Users size={20} />, external: true },
    { label: "Perguntas frequentes", href: "/perguntas-frequentes", icon: <CircleHelp size={20} /> },
    { label: "Reclame Aqui", hint: "Veja nossa reputação", href: RECLAME_AQUI_URL, icon: <ShieldCheck size={20} />, external: true },
    { label: "E-mail", hint: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}`, icon: <Mail size={20} /> },
  ];
  return links.filter((l): l is BioLink => Boolean(l));
}

function BioButton({ link }: { link: BioLink }) {
  const className = `gc-links-btn${link.tone ? ` gc-links-btn--${link.tone}` : ""}`;
  const content = (
    <>
      <span className="gc-links-icon" aria-hidden>
        {link.icon}
      </span>
      <span className="gc-links-text">
        <span className="gc-links-label">{link.label}</span>
        {link.hint && <span className="gc-links-hint">{link.hint}</span>}
      </span>
      <ChevronRight size={18} className="gc-links-chevron" aria-hidden />
    </>
  );
  if (link.href.startsWith("/")) {
    return (
      <Link href={link.href} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <a href={link.href} className={className} {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {content}
    </a>
  );
}

export default function LinksPage() {
  return (
    <main className="gc-links">
      <div className="gc-links-card">
        <Link href="/" aria-label="Gigachip — início" className="gc-links-logo">
          <img src="/logo-gigachip.png" alt="Gigachip" width={497} height={96} />
        </Link>
        <p className="gc-links-tagline">Sua linha na rede Vivo, sem fidelidade e 100% online.</p>

        <nav aria-label="Links da Gigachip" className="gc-links-list">
          {bioLinks().map((link) => (
            <BioButton key={link.label} link={link} />
          ))}
        </nav>

        <footer className="gc-links-footer">
          <p>Gigachip Ltda · CNPJ 51.968.628/0001-16</p>
          <p>Parceira comercial da Vivo. Este não é o site oficial da Vivo.</p>
        </footer>
      </div>
    </main>
  );
}
