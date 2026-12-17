/**
 * FEATURE 43: TRANSFORMERS.JS – ZERO-SERVER INFERENCE
 *
 * Module-Worker, der Hugging-Face-Modelle vollständig im Browser ausführt.
 * Kein Text verlässt das Gerät – die Analyse läuft client-seitig über
 * ONNX Runtime (WebAssembly).
 *
 * Architektur:
 *  - ESM-Import der lokal ausgelieferten transformers.min.js (kein CDN für die Lib)
 *  - WASM-Dateien aus /vendor/transformers/ (offline verfügbar)
 *  - Modellgewichte werden beim ersten Lauf von huggingface.co geladen
 *    und anschließend in der Browser-Cache-API vorgehalten
 *
 * Protokoll (postMessage):
 *   → { id, task, text, options }
 *   ← { id, type: "progress", task, loaded, total, file }
 *   ← { id, type: "result", task, result, durationMs }
 *   ← { id, type: "error", error }
 */

import {
  pipeline,
  env,
} from "/vendor/transformers/transformers.min.js";

// ─── Laufzeit-Konfiguration ───────────────────────────────────────────────────

// Lokale WASM-Binaries statt CDN
env.backends.onnx.wasm.wasmPaths = "/vendor/transformers/";

// Ohne COEP: require-corp ist SharedArrayBuffer nicht verfügbar → kein Threading.
// Explizit auf 1 setzen, damit ORT nicht die threaded-Variante anfordert.
env.backends.onnx.wasm.numThreads = 1;

// Modelle kommen aus dem Hugging-Face-Hub (nicht aus /models lokal)
env.allowLocalModels = false;
env.useBrowserCache = true;

// ─── Aufgaben-Definitionen ────────────────────────────────────────────────────

const TASKS = {
  /** Named Entity Recognition – Personen, Orte, Organisationen erkennen */
  ner: {
    pipelineTask: "token-classification",
    model: "Xenova/bert-base-multilingual-cased-ner-hrl",
    // Hinweis: transformers.js 2.17 ignoriert `aggregation_strategy`.
    // Die BIO-Tags werden daher unten in aggregateEntities() selbst zusammengefasst.
    options: {},
  },
  /** Stimmungsanalyse – positiv/negativ mit Konfidenz */
  sentiment: {
    pipelineTask: "sentiment-analysis",
    model: "Xenova/distilbert-base-uncased-finetuned-sst-2-english",
    options: {},
  },
  /** Zero-Shot-Klassifikation – eigene Kategorien ohne Training */
  zeroShot: {
    pipelineTask: "zero-shot-classification",
    model: "Xenova/nli-deberta-v3-xsmall",
    options: {},
  },
  /** Satz-Embeddings – für semantische Ähnlichkeit (Feature 37) */
  embedding: {
    pipelineTask: "feature-extraction",
    model: "Xenova/all-MiniLM-L6-v2",
    options: { pooling: "mean", normalize: true },
  },
  /** Zusammenfassung */
  summarize: {
    pipelineTask: "summarization",
    model: "Xenova/distilbart-cnn-6-6",
    options: { max_new_tokens: 120 },
  },
};

// ─── BIO-Aggregation für NER ──────────────────────────────────────────────────
//
// transformers.js 2.17 liefert rohe BIO-Tags je Wortstück:
//   "Siemens"=B-ORG, "AG"=I-ORG, "München"=B-LOC
// Erwartet wird aber eine zusammengefasste Entität:
//   "Siemens AG"=ORG, "München"=LOC
// B- beginnt eine neue Entität, I- setzt die laufende fort. Wortstücke aus dem
// WordPiece-Tokenizer ("##ing") werden ohne Leerzeichen angehängt.

function aggregateEntities(raw) {
  const out = [];
  let current = null;

  const flush = () => {
    if (!current) return;
    out.push({
      entity_group: current.group,
      // Durchschnittliche Konfidenz über alle Teiltoken
      score: current.scores.reduce((a, b) => a + b, 0) / current.scores.length,
      word: current.word.trim(),
      start: current.start,
      end: current.end,
    });
    current = null;
  };

  for (const token of raw) {
    const tag = token.entity ?? token.entity_group ?? "O";
    if (tag === "O") {
      flush();
      continue;
    }

    const isContinuation = tag.startsWith("I-");
    const group = tag.replace(/^[BI]-/, "");
    const piece = String(token.word ?? "");
    const isSubword = piece.startsWith("##");
    const clean = isSubword ? piece.slice(2) : piece;

    // Subword-Fortsetzung oder I-Tag derselben Gruppe → an laufende Entität anhängen
    if (current && current.group === group && (isContinuation || isSubword)) {
      current.word += isSubword ? clean : ` ${clean}`;
      current.scores.push(token.score ?? 0);
      current.end = token.end ?? current.end;
      continue;
    }

    flush();
    current = {
      group,
      word: clean,
      scores: [token.score ?? 0],
      start: token.start ?? 0,
      end: token.end ?? 0,
    };
  }

  flush();
  return out;
}

// Pipelines werden je Aufgabe einmal erzeugt und wiederverwendet
const cache = new Map();

async function getPipeline(taskKey, onProgress) {
  if (cache.has(taskKey)) return cache.get(taskKey);

  const def = TASKS[taskKey];
  if (!def) throw new Error(`Unbekannte Aufgabe: ${taskKey}`);

  const promise = pipeline(def.pipelineTask, def.model, {
    progress_callback: onProgress,
  });

  // Promise sofort cachen, damit parallele Anfragen dasselbe Modell nutzen
  cache.set(taskKey, promise);

  try {
    return await promise;
  } catch (err) {
    // Fehlgeschlagenen Ladevorgang nicht dauerhaft cachen
    cache.delete(taskKey);
    throw err;
  }
}

// ─── Nachrichten-Verarbeitung ─────────────────────────────────────────────────

self.addEventListener("message", async (event) => {
  const { id, task, text, options = {} } = event.data ?? {};

  if (task === "preload") {
    // Modell im Hintergrund vorladen
    try {
      await getPipeline(options.target, (p) =>
        self.postMessage({ id, type: "progress", task: options.target, ...p })
      );
      self.postMessage({ id, type: "result", task: "preload", result: { ready: true } });
    } catch (err) {
      self.postMessage({ id, type: "error", error: String(err?.message ?? err) });
    }
    return;
  }

  const started = performance.now();

  try {
    const def = TASKS[task];
    if (!def) throw new Error(`Unbekannte Aufgabe: ${task}`);

    const pipe = await getPipeline(task, (p) =>
      self.postMessage({ id, type: "progress", task, ...p })
    );

    const runOptions = { ...def.options, ...options };

    let result;
    if (task === "zeroShot") {
      const labels = Array.isArray(options.labels) ? options.labels : [];
      if (labels.length < 2) throw new Error("Mindestens 2 Kategorien erforderlich");
      result = await pipe(text, labels, { multi_label: !!options.multiLabel });
    } else if (task === "embedding") {
      const out = await pipe(text, runOptions);
      // Tensor → einfaches Array, damit es serialisierbar ist
      result = Array.from(out.data);
    } else if (task === "ner") {
      // Rohe BIO-Tags zu Entitäten zusammenfassen
      result = aggregateEntities(await pipe(text, runOptions));
    } else {
      result = await pipe(text, runOptions);
    }

    self.postMessage({
      id,
      type: "result",
      task,
      result,
      durationMs: Math.round(performance.now() - started),
    });
  } catch (err) {
    self.postMessage({
      id,
      type: "error",
      task,
      error: String(err?.message ?? err),
    });
  }
});

// Bereitschaft melden
self.postMessage({ type: "ready" });
