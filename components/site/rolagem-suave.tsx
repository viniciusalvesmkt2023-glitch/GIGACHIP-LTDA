"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

/**
 * "Scroll suave - Somente desktop", dos Códigos Úteis (D88), com a biblioteca Lenis. Só liga com mouse
 * em tela grande: no celular a rolagem do próprio aparelho é melhor. Respeita "reduzir movimento".
 */
export function RolagemSuave() {
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const lenis = new Lenis({ duration: 1.1, autoRaf: true, anchors: true, allowNestedScroll: true, autoToggle: true });
    return () => lenis.destroy();
  }, []);
  return null;
}
