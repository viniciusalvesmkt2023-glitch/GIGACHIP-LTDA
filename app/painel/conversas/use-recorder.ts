"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AUDIO_BITS_PER_SECOND, AUDIO_RECORD_MAX_SECONDS, baseAudioMime, audioExtensionFor, listAudioRecordingFormats } from "@/lib/domain/audio/record";

/**
 * Gravação de áudio no painel (D48). Chrome grava WebM/Opus (o servidor troca para Ogg/Opus, a
 * mensagem de voz do WhatsApp); Safari grava MP4/AAC; Firefox já grava Ogg/Opus.
 * Sempre desliga o microfone ao parar, descartar ou sair da conversa.
 */
export type RecorderState = "parado" | "gravando" | "pronto";

export function useRecorder() {
  const [state, setState] = useState<RecorderState>("parado");
  const [seconds, setSeconds] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const chunks = useRef<Blob[]>([]);
  const descartar = useRef(false);

  const supported = typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  const limpar = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    rec.current = null;
  }, []);

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  const discard = useCallback(() => {
    descartar.current = true;
    stop();
    limpar();
    setUrl((u) => {
      if (u) URL.revokeObjectURL(u);
      return null;
    });
    setFile(null);
    setSeconds(0);
    setState("parado");
  }, [limpar, stop]);

  const start = useCallback(async () => {
    setError(null);
    if (!supported) {
      setError("Este navegador não grava áudio. Use o Chrome, Edge, Firefox ou Safari atualizados.");
      return;
    }
    const formats = listAudioRecordingFormats((m) => window.MediaRecorder.isTypeSupported(m));
    if (!formats.length) {
      setError("Este navegador não grava áudio num formato aceito pelo WhatsApp.");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const nome = e instanceof DOMException ? e.name : "";
      setError(nome === "NotAllowedError" ? "Libere o microfone para o site (cadeado ao lado do endereço)." : "Não encontrei o microfone.");
      return;
    }
    let recorder: MediaRecorder | null = null;
    for (const f of formats) {
      try {
        recorder = new MediaRecorder(stream.current, { mimeType: f.recordMime, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
        break;
      } catch {
        recorder = null;
      }
    }
    if (!recorder) {
      limpar();
      setError("Não consegui iniciar a gravação.");
      return;
    }
    chunks.current = [];
    descartar.current = false;
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.current.push(ev.data);
    };
    recorder.onstop = () => {
      const mime = baseAudioMime(recorder!.mimeType) || "audio/webm";
      limpar();
      if (descartar.current) return;
      const blob = new Blob(chunks.current, { type: mime });
      if (blob.size === 0) {
        setError("A gravação ficou vazia. Tente de novo.");
        setState("parado");
        return;
      }
      const f = new File([blob], `audio-${Date.now()}.${audioExtensionFor(mime)}`, { type: mime });
      setFile(f);
      setUrl(URL.createObjectURL(blob));
      setState("pronto");
    };
    rec.current = recorder;
    recorder.start(1000);
    setSeconds(0);
    setState("gravando");
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= AUDIO_RECORD_MAX_SECONDS) stop();
        return s + 1;
      });
    }, 1000);
  }, [limpar, stop, supported]);

  // Saiu da conversa / fechou a tela: desliga o microfone
  useEffect(() => () => {
    descartar.current = true;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    if (timer.current) clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  return { state, seconds, file, url, error, supported, start, stop, discard, setError };
}

export const relogio = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
