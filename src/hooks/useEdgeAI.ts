"use client";

/**
 * FEATURE 43: useEdgeAI – React-Hook für On-Device-Inferenz
 *
 * Kapselt den Module-Worker (/workers/edge-ai.worker.js) und stellt
 * typsichere Aufrufe bereit. Der Worker wird erst beim ersten Bedarf
 * erzeugt (lazy) und beim Unmount beendet.
 *
 * Wird genutzt von:
 *  - /ai/edge            (Feature 43: NER, Zero-Shot, Sentiment, Embeddings)
 *  - Ton-Analyse          (Feature 39)
 *  - Skill-Gap-Analyse    (Feature 37)
 */

import { useRef, useState, useCallback, useEffect } from "react";

export type EdgeTask = "ner" | "sentiment" | "zeroShot" | "embedding" | "summarize";

export interface NerEntity {
  entity_group: string;
  score: number;
  word: string;
  start: number;
  end: number;
}

export interface SentimentResult {
  label: string;
  score: number;
}

export interface ZeroShotResult {
  sequence: string;
  labels: string[];
  scores: number[];
}

export interface SummaryResult {
  summary_text: string;
}

export interface LoadProgress {
  task: string;
  file?: string;
  loaded?: number;
  total?: number;
  /** 0–100, nur wenn total bekannt ist */
  percent?: number;
  status?: string;
}

export interface EdgeAiState {
  /** Wird der Worker gerade benutzt? */
  busy: boolean;
  /** Fortschritt des Modell-Downloads */
  progress: LoadProgress | null;
  /** Letzter Fehler */
  error: string | null;
  /** Unterstützt der Browser Module-Worker? */
  supported: boolean;
  /** Dauer der letzten Inferenz in ms */
  lastDurationMs: number | null;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  task: string;
}

export function useEdgeAI() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<string, PendingCall>());
  const counterRef = useRef(0);

  const [state, setState] = useState<EdgeAiState>({
    busy: false,
    progress: null,
    error: null,
    supported: true,
    lastDurationMs: null,
  });

  // Worker beim Unmount aufräumen
  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      // Offene Aufrufe ablehnen, damit keine Promises hängen bleiben
      for (const [, call] of pendingRef.current) {
        call.reject(new Error("Abgebrochen"));
      }
      pendingRef.current.clear();
    };
  }, []);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker("/workers/edge-ai.worker.js", { type: "module" });

    worker.addEventListener("message", (event: MessageEvent) => {
      const data = event.data ?? {};

      if (data.type === "ready") return;

      if (data.type === "progress") {
        const { loaded, total, file, status, task } = data;
        setState((s) => ({
          ...s,
          progress: {
            task,
            file,
            loaded,
            total,
            status,
            percent:
              typeof loaded === "number" && typeof total === "number" && total > 0
                ? Math.round((loaded / total) * 100)
                : undefined,
          },
        }));
        return;
      }

      const call = data.id ? pendingRef.current.get(data.id) : undefined;

      if (data.type === "result") {
        setState((s) => ({
          ...s,
          busy: pendingRef.current.size <= 1 ? false : s.busy,
          progress: null,
          lastDurationMs: data.durationMs ?? s.lastDurationMs,
        }));
        if (call) {
          pendingRef.current.delete(data.id);
          call.resolve(data.result);
        }
        return;
      }

      if (data.type === "error") {
        setState((s) => ({
          ...s,
          busy: pendingRef.current.size <= 1 ? false : s.busy,
          progress: null,
          error: data.error ?? "Unbekannter Fehler",
        }));
        if (call) {
          pendingRef.current.delete(data.id);
          call.reject(new Error(data.error ?? "Unbekannter Fehler"));
        }
      }
    });

    worker.addEventListener("error", (event) => {
      setState((s) => ({
        ...s,
        busy: false,
        error: event.message || "Worker konnte nicht gestartet werden",
      }));
    });

    workerRef.current = worker;
    return worker;
  }, []);

  /** Führt eine Aufgabe im Worker aus. */
  const run = useCallback(
    <T,>(task: EdgeTask | "preload", text: string, options: Record<string, unknown> = {}): Promise<T> => {
      // Module-Worker-Unterstützung prüfen
      if (typeof Worker === "undefined") {
        setState((s) => ({ ...s, supported: false, error: "Web Worker nicht verfügbar" }));
        return Promise.reject(new Error("Web Worker nicht verfügbar"));
      }

      const worker = ensureWorker();
      const id = `c${++counterRef.current}`;

      setState((s) => ({ ...s, busy: true, error: null }));

      return new Promise<T>((resolve, reject) => {
        pendingRef.current.set(id, {
          resolve: resolve as (v: unknown) => void,
          reject,
          task,
        });
        worker.postMessage({ id, task, text, options });
      });
    },
    [ensureWorker]
  );

  // ── Typisierte Komfort-Methoden ───────────────────────────────────────────

  const extractEntities = useCallback(
    (text: string) => run<NerEntity[]>("ner", text),
    [run]
  );

  const analyzeSentiment = useCallback(
    (text: string) => run<SentimentResult[]>("sentiment", text),
    [run]
  );

  const classify = useCallback(
    (text: string, labels: string[], multiLabel = false) =>
      run<ZeroShotResult>("zeroShot", text, { labels, multiLabel }),
    [run]
  );

  const embed = useCallback(
    (text: string) => run<number[]>("embedding", text),
    [run]
  );

  const summarize = useCallback(
    (text: string) => run<SummaryResult[]>("summarize", text),
    [run]
  );

  const preload = useCallback(
    (target: EdgeTask) => run<{ ready: boolean }>("preload", "", { target }),
    [run]
  );

  const clearError = useCallback(() => {
    setState((s) => ({ ...s, error: null }));
  }, []);

  return {
    ...state,
    extractEntities,
    analyzeSentiment,
    classify,
    embed,
    summarize,
    preload,
    clearError,
  };
}

/** Kosinus-Ähnlichkeit zweier normalisierter Embeddings (−1 … 1). */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
