"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import Link from "@/app/painel/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ClipboardList,
  Clock,
  ExternalLink,
  Gift,
  LayoutDashboard,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Settings,
  Smartphone,
  Users,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { TemaBotao, TemaPainel } from "./tema";

export type NavItem = {
  href: string; label: string; icon: keyof typeof ICONS; group?: string;
  /** Contador do menu (chega depois da tela, sem segurar o conteúdo). */
  badgeKey?: string; badge?: number; tone?: "red" | "green";
};

const ICONS = {
  home: LayoutDashboard,
  pedidos: ClipboardList,
  conversas: MessageCircle,
  funis: Workflow,
  indicacoes: Gift,
  teste: Clock,
  linhas: Smartphone,
  inadimplencia: AlertTriangle,
  equipe: Users,
  integracoes: PlugZap,
  config: Settings,
} satisfies Record<string, LucideIcon>;

const MINI_KEY = "gc-menu-mini";

/**
 * Menu lateral do painel (D64): seções (Dia a dia, Vendas, Gestão), página atual destacada,
 * contadores e opção de recolher (só ícones) no computador — a escolha fica guardada no navegador.
 * No celular vira gaveta.
 */
export function PanelNav({ items: base, footer, badges }: { items: NavItem[]; footer: React.ReactNode; badges?: Promise<Record<string, number>> }) {
  const path = usePathname();
  const [contas, setContas] = useState<Record<string, number>>({});
  useEffect(() => {
    let vivo = true;
    // A promessa vem do servidor (React): Promise.resolve garante .then/.catch de verdade
    if (badges) Promise.resolve(badges).then((b) => vivo && setContas(b ?? {}), () => undefined);
    return () => {
      vivo = false;
    };
  }, [badges]);
  const items = base.map((it) => (it.badgeKey && contas[it.badgeKey] ? { ...it, badge: contas[it.badgeKey] } : it));
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const active = (href: string) => (href === "/painel" ? path === "/painel" : path.startsWith(href));

  // Lembra se o menu estava recolhido (lido depois de abrir a tela)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        if (window.localStorage.getItem(MINI_KEY) === "1") setMini(true);
      } catch {
        // sem armazenamento: menu aberto
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const alternar = () =>
    setMini((m) => {
      try {
        window.localStorage.setItem(MINI_KEY, m ? "0" : "1");
      } catch {
        // sem armazenamento
      }
      return !m;
    });

  const grupos: { nome: string; itens: NavItem[] }[] = [];
  for (const it of items) {
    const nome = it.group ?? "";
    const g = grupos.find((x) => x.nome === nome);
    if (g) g.itens.push(it);
    else grupos.push({ nome, itens: [it] });
  }

  const list = (
    <nav className="pn-nav" aria-label="Menu do painel">
      {grupos.map((g) => (
        <div key={g.nome} className="pn-group">
          {g.nome && <p className="pn-group-title">{g.nome}</p>}
          {g.itens.map((it) => {
            const Icon = ICONS[it.icon];
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={() => setOpen(false)}
                className={`pn-link ${active(it.href) ? "is-active" : ""}`}
                title={mini ? `${it.label}${it.badge ? ` (${it.badge})` : ""}` : undefined}
                aria-current={active(it.href) ? "page" : undefined}
              >
                <span className="pn-link-ic">
                  <Icon size={18} />
                  {it.badge ? <i className={`pn-dot is-${it.tone ?? "red"}`} aria-hidden="true" /> : null}
                </span>
                <span className="pn-link-label">{it.label}</span>
                {it.badge ? <em className={`is-${it.tone ?? "red"}`}>{it.badge > 99 ? "99+" : it.badge}</em> : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <TemaPainel />
      {/* celular: barra no topo + gaveta */}
      <div className="pn-mobilebar">
        <Link href="/painel" className="pn-brand">
          <img src="/logo-gigachip.png" alt="Gigachip" width={159} height={24} />
          <span>painel</span>
        </Link>
        <button type="button" className="pn-burger" onClick={() => setOpen(true)} aria-label="Abrir menu">
          <Menu size={22} />
        </button>
      </div>
      <div className={`pn-overlay ${open ? "is-open" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />

      <aside className={`pn-side ${open ? "is-open" : ""} ${mini ? "is-mini" : ""}`}>
        <div className="pn-side-top">
          <Link href="/painel" className="pn-brand">
            <img src="/logo-gigachip.png" alt="Gigachip" width={179} height={27} className="pn-brand-full" />
            <img src="/logo-g.png" alt="Gigachip" width={40} height={31} className="pn-brand-g" />
            <span>painel</span>
          </Link>
          <button type="button" className="pn-close" onClick={() => setOpen(false)} aria-label="Fechar menu">
            <X size={20} />
          </button>
        </div>
        {list}
        <div className="pn-side-foot">
          <a href="/" target="_blank" rel="noopener noreferrer" className="pn-link pn-site" title={mini ? "Abrir o site" : undefined}>
            <span className="pn-link-ic">
              <ExternalLink size={17} />
            </span>
            <span className="pn-link-label">Abrir o site</span>
          </a>
          <TemaBotao mini={mini} />
          <button type="button" className="pn-link pn-mini-btn" onClick={alternar} title={mini ? "Abrir o menu" : undefined} aria-pressed={mini}>
            <span className="pn-link-ic">{mini ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</span>
            <span className="pn-link-label">Recolher menu</span>
          </button>
          {footer}
        </div>
      </aside>
    </>
  );
}
