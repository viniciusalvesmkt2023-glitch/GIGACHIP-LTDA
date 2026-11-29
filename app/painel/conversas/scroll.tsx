"use client";

import { useEffect, useRef } from "react";

/** Mantém a conversa rolada até a última mensagem (quando chega mensagem nova). */
export function ThreadScroll({ count, children }: { count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);
  return (
    <div ref={ref} className="cv-thread">
      {children}
    </div>
  );
}
