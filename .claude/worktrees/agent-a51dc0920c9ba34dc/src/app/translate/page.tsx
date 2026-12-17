"use client";

import { useState, useRef } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ── Sprachen ──────────────────────────────────────────────────────────── */

const LANGUAGES = [
  { code: "de", name: "Deutsch", flag: "DE" },
  { code: "en", name: "Englisch", flag: "EN" },
  { code: "fr", name: "Französisch", flag: "FR" },
  { code: "it", name: "Italienisch", flag: "IT" },
  { code: "es", name: "Spanisch", flag: "ES" },
] as const;

const DOC_TYPES = [
  { value: "cover_letter", label: "Anschreiben / Cover Letter" },
  { value: "cv", label: "Lebenslauf / CV" },
  { value: "general", label: "Allgemeiner Text" },
] as const;

/* ── Content Component ─────────────────────────────────────────────────── */

function TranslateContent() {
  const [inputText, setInputText] = useState("");
  const [targetLang, setTargetLang] = useState("en");
  const [docType, setDocType] = useState<"cover_letter" | "cv" | "general">("cover_letter");
  const [translation, setTranslation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const translationRef = useRef<HTMLDivElement>(null);

  const handleTranslate = async () => {
    if (!inputText.trim() || inputText.trim().length < 10) {
      setError("Bitte gib mindestens 10 Zeichen ein.");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setTranslation(null);

      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: inputText.trim(),
          targetLang,
          documentType: docType,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Übersetzung fehlgeschlagen");
      }

      const data = await res.json();
      setTranslation(data.translation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!translation) return;
    try {
      await navigator.clipboard.writeText(translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement("textarea");
      ta.value = translation;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleExportPDF = () => {
    if (!translation) return;

    const langName = LANGUAGES.find((l) => l.code === targetLang)?.name || targetLang;
    const docLabel = DOC_TYPES.find((d) => d.value === docType)?.label || docType;

    // Einfaches Druck-Fenster als PDF-Export
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${docLabel} - ${langName}</title>
        <style>
          @page { margin: 2.5cm; }
          body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            font-size: 12pt;
            line-height: 1.6;
            color: #1a1a1a;
            max-width: 800px;
            margin: 0 auto;
            padding: 40px;
          }
          .header {
            border-bottom: 2px solid #3b82f6;
            padding-bottom: 12px;
            margin-bottom: 24px;
          }
          .header h1 { font-size: 14pt; color: #3b82f6; margin: 0; }
          .header p { font-size: 9pt; color: #888; margin: 4px 0 0; }
          .content { white-space: pre-wrap; }
          @media print {
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${docLabel} (${langName})</h1>
          <p>Erstellt am ${new Date().toLocaleDateString("de-DE")} | BW-Manage Webtool</p>
        </div>
        <div class="content">${translation.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const selectedLang = LANGUAGES.find((l) => l.code === targetLang);
  const charCount = inputText.length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* ── Header ────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
          Multi-Sprachen Bewerbungs-Generator
        </h1>
        <p className="text-(--muted) mt-1">
          Übersetze und passe deine Bewerbungstexte kulturell an
        </p>
      </div>

      {/* ── Settings Bar ──────────────────────────────────────────── */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Dokumenttyp */}
          <div className="flex-1">
            <label className="block text-sm font-medium text-(--muted) mb-1.5">Dokumenttyp</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as typeof docType)}
              className="w-full px-3 py-2.5 bg-(--surface) border border-(--border) rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              {DOC_TYPES.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          {/* Zielsprache */}
          <div className="flex-1">
            <label className="block text-sm font-medium text-(--muted) mb-1.5">Zielsprache</label>
            <div className="grid grid-cols-5 gap-1.5">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setTargetLang(lang.code)}
                  className={`px-2 py-2.5 rounded-lg text-xs font-medium transition-all border ${
                    targetLang === lang.code
                      ? "bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/20"
                      : "bg-(--surface) text-(--muted) border-(--border) hover:border-blue-500/40 hover:text-foreground"
                  }`}
                >
                  <span className="block text-[10px] opacity-70">{lang.flag}</span>
                  <span className="block mt-0.5">{lang.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Dual Panel: Original + Übersetzung ────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Linkes Panel: Eingabe */}
        <div className="bg-(--card) border border-(--border) rounded-xl flex flex-col">
          <div className="px-4 py-3 border-b border-(--border) flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-blue-400" />
              <span className="text-sm font-medium text-foreground">Original</span>
            </div>
            <span className="text-xs text-(--muted)">{charCount} Zeichen</span>
          </div>
          <div className="flex-1 p-4">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Füge hier deinen Bewerbungstext ein...&#10;&#10;Beispiel: Dein Anschreiben, Lebenslauf-Abschnitt oder eine allgemeine Bewerbungsformulierung."
              className="w-full h-full min-h-[350px] bg-transparent text-sm text-foreground placeholder:text-(--muted) resize-none focus:outline-none leading-relaxed"
            />
          </div>
          <div className="px-4 py-3 border-t border-(--border)">
            <button
              onClick={handleTranslate}
              disabled={loading || inputText.trim().length < 10}
              className="w-full px-4 py-3 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Wird übersetzt...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                  </svg>
                  In {selectedLang?.name} übersetzen + kulturell anpassen
                </>
              )}
            </button>
          </div>
        </div>

        {/* Rechtes Panel: Übersetzung */}
        <div className="bg-(--card) border border-(--border) rounded-xl flex flex-col">
          <div className="px-4 py-3 border-b border-(--border) flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="text-sm font-medium text-foreground">
                Übersetzung ({selectedLang?.name})
              </span>
            </div>
            {translation && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1 px-2.5 py-1 bg-(--surface) hover:bg-blue-500/10 border border-(--border) hover:border-blue-500/30 rounded-md text-xs text-(--muted) hover:text-blue-400 transition-all"
                >
                  {copied ? (
                    <>
                      <svg className="w-3.5 h-3.5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      Kopiert!
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                      Kopieren
                    </>
                  )}
                </button>
                <button
                  onClick={handleExportPDF}
                  className="flex items-center gap-1 px-2.5 py-1 bg-(--surface) hover:bg-emerald-500/10 border border-(--border) hover:border-emerald-500/30 rounded-md text-xs text-(--muted) hover:text-emerald-400 transition-all"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                  Als PDF
                </button>
              </div>
            )}
          </div>
          <div ref={translationRef} className="flex-1 p-4 min-h-[350px]">
            {loading ? (
              <div className="flex flex-col items-center justify-center h-full gap-4">
                <div className="relative">
                  <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                    </svg>
                  </div>
                </div>
                <div className="text-center">
                  <p className="text-sm text-(--muted)">KI übersetzt und passt kulturell an...</p>
                  <p className="text-xs text-(--muted) mt-1">Dies kann einige Sekunden dauern</p>
                </div>
              </div>
            ) : translation ? (
              <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                {translation}
              </p>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-center px-6">
                <svg className="w-16 h-16 text-(--border) mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                </svg>
                <p className="text-sm text-(--muted)">
                  Die Übersetzung erscheint hier, sobald du links einen Text eingibst und auf "Übersetzen" klickst.
                </p>
                <p className="text-xs text-(--muted) mt-2">
                  Die KI passt nicht nur die Sprache an, sondern auch kulturelle Konventionen (Formatierung, Anrede, Inhaltsstruktur).
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Error ─────────────────────────────────────────────────── */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3">
          <svg className="w-5 h-5 text-red-400 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
          <div>
            <p className="text-sm font-medium text-red-300">{error}</p>
            <button onClick={() => setError(null)} className="text-xs text-red-400/70 hover:text-red-300 mt-1">
              Schließen
            </button>
          </div>
        </div>
      )}

      {/* ── Info Box ──────────────────────────────────────────────── */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
          <svg className="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Was macht die kulturelle Anpassung?
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <InfoCard
            title="Formatierung"
            text="Anrede, Grußformel und Struktur werden an die Zielkultur angepasst."
          />
          <InfoCard
            title="Inhalt"
            text="Foto-Hinweise, Gehaltsangaben und persönliche Daten werden je nach Kultur ergänzt oder entfernt."
          />
          <InfoCard
            title="Ton & Stil"
            text="Von der deutschen Formalität zum amerikanischen Action-Verb-Stil - oder umgekehrt."
          />
        </div>
      </div>
    </div>
  );
}

/* ── Sub-Components ────────────────────────────────────────────────────── */

function InfoCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="bg-(--surface) rounded-lg p-3 border border-(--border)">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="text-xs text-(--muted) mt-1 leading-relaxed">{text}</p>
    </div>
  );
}

/* ── Page Export ────────────────────────────────────────────────────────── */

export default function TranslatePage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <TranslateContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
