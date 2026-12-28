"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";

const VALOR = 50;
const MAX = 10;

/** Número que sobe/desce animado até o valor novo. */
function useContador(alvo: number) {
  const [v, setV] = useState(alvo);
  const atual = useRef(alvo);
  useEffect(() => {
    const de = atual.current;
    if (de === alvo) return;
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 450;
    const t0 = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      const val = Math.round(de + (alvo - de) * (1 - (1 - k) ** 3));
      atual.current = val;
      setV(val);
      if (k < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo]);
  return v;
}

/**
 * Carteira do "Indique e ganhe" (D88): cada amigo é um cartão de R$ 50 que sai da carteira em leque.
 * Ao aparecer, ela se enche sozinha até 5; se a pessoa mexer, quem manda é ela. É uma simulação.
 */
export function Carteira() {
  const [n, setN] = useState(5);
  const valor = useContador(n * VALOR);
  const ref = useRef<HTMLDivElement>(null);
  const mexeu = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        if (mexeu.current) return;
        let k = 1;
        setN(1);
        id = window.setInterval(() => {
          if (mexeu.current || k >= 5) return window.clearInterval(id);
          k += 1;
          setN(k);
        }, 380);
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, []);

  const mudar = (v: number) => {
    mexeu.current = true;
    setN(Math.min(MAX, Math.max(1, v)));
  };
  const passo = Math.min(17, 84 / Math.max(1, n - 1));

  return (
    <div className="ig-cena" ref={ref}>
      <div className="ig-carteira">
        <span className="ig-costas" aria-hidden="true" />
        <div className="ig-leque" aria-hidden="true">
          {Array.from({ length: MAX }, (_, i) => (
            <span
              key={i}
              className={`ig-vale is-${i % 3} ${i < n ? "is-on" : ""}`}
              style={{ ["--g" as string]: `${i < n ? (i - (n - 1) / 2) * passo : 0}deg` }}
            >
              <b>
                <small>R$</small>50
              </b>
              <em>
                <Check size={13} strokeWidth={3.4} /> Amigo {i + 1}
              </em>
              <img src="/logo-g.png" alt="" width={34} height={26} />
            </span>
          ))}
        </div>
        <div className="ig-frente">
          <p>
            Com <b>{n}</b> {n === 1 ? "amigo" : "amigos"}, você ganha
          </p>
          <p className="ig-total" aria-live="polite">
            <small>R$</small> {valor.toLocaleString("pt-BR")}
          </p>
        </div>
      </div>
      <div className="ig-controle">
        <button type="button" onClick={() => mudar(n - 1)} disabled={n <= 1} aria-label="Menos um amigo">
          <Minus size={20} strokeWidth={2.8} />
        </button>
        <input
          type="range"
          min={1}
          max={MAX}
          value={n}
          onChange={(e) => mudar(Number(e.target.value))}
          aria-label="Quantos amigos você indicaria"
          style={{ ["--p" as string]: `${((n - 1) / (MAX - 1)) * 100}%` }}
        />
        <button type="button" onClick={() => mudar(n + 1)} disabled={n >= MAX} aria-label="Mais um amigo">
          <Plus size={20} strokeWidth={2.8} />
        </button>
      </div>
      <p className="ig-obs">Arraste para simular. O programa não tem limite de indicações.</p>
    </div>
  );
}
