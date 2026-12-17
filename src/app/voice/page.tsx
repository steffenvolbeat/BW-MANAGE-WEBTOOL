"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

// ── Typen ────────────────────────────────────────────────────────────────────

interface VoiceEntry {
  id: string;
  type: "user" | "assistant";
  text: string;
  intent?: string;
  intentLabel?: string;
  suggestedAction?: { type: string; target: string } | null;
  ts: number;
}

// Typen fuer SpeechRecognition (Browser API, nicht in allen TS-Definitionen)
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

// ── Beispiel-Befehle ─────────────────────────────────────────────────────────

const EXAMPLE_COMMANDS = [
  "Zeig mir meine offenen Bewerbungen",
  "Wie viele Bewerbungen habe ich?",
  "Suche Jobs in Wien",
  "Welche Bewerbungen sind in Muenchen?",
  "Erstelle eine Notiz",
  "Wer sind meine Kontakte?",
  "Wie ist mein Bewerbungsstatus?",
  "Zeig mir alle abgelehnten Bewerbungen",
];

// ── Haupt-Content ────────────────────────────────────────────────────────────

function VoiceContent() {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [entries, setEntries] = useState<VoiceEntry[]>([]);
  const [error, setError] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [supported, setSupported] = useState(true);

  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  // Browser-Kompatibilitaet pruefen
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }
    synthRef.current = window.speechSynthesis;
  }, []);

  // Auto-scroll bei neuen Eintraegen
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries, interimTranscript]);

  // Sprache vorlesen
  const speak = useCallback((text: string) => {
    if (!synthRef.current) return;
    synthRef.current.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "de-DE";
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    synthRef.current.speak(utterance);
  }, []);

  // Spracherkennung starten/stoppen
  const toggleListening = useCallback(() => {
    if (isListening) {
      // Stoppen
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    setError("");
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setError("Spracherkennung wird in diesem Browser nicht unterstuetzt.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "de-DE";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setTranscript("");
      setInterimTranscript("");
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      let final = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }

      if (final) {
        setTranscript(final);
        setInterimTranscript("");
      } else {
        setInterimTranscript(interim);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      setIsListening(false);
      if (event.error === "not-allowed") {
        setError(
          "Mikrofon-Zugriff verweigert. Bitte erlaube den Zugriff in den Browser-Einstellungen."
        );
      } else if (event.error !== "aborted") {
        setError(`Spracherkennungsfehler: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isListening]);

  // Transkript an API senden
  const sendTranscript = useCallback(
    async (text: string) => {
      if (!text.trim()) return;

      const userEntry: VoiceEntry = {
        id: crypto.randomUUID(),
        type: "user",
        text: text.trim(),
        ts: Date.now(),
      };
      setEntries((prev) => [...prev, userEntry]);
      setTranscript("");
      setInterimTranscript("");
      setIsProcessing(true);
      setError("");

      try {
        const res = await fetch("/api/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text.trim() }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Fehler ${res.status}`);
        }

        const data = await res.json();

        const assistantEntry: VoiceEntry = {
          id: crypto.randomUUID(),
          type: "assistant",
          text: data.response || "Keine Antwort erhalten.",
          intent: data.intent,
          intentLabel: data.intentLabel,
          suggestedAction: data.suggestedAction,
          ts: Date.now(),
        };
        setEntries((prev) => [...prev, assistantEntry]);

        // Antwort vorlesen
        if (data.response) {
          speak(data.response);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unbekannter Fehler"
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [speak]
  );

  // Wenn Transkript fertig ist, automatisch senden
  useEffect(() => {
    if (transcript && !isListening && !isProcessing) {
      sendTranscript(transcript);
    }
  }, [transcript, isListening, isProcessing, sendTranscript]);

  // Verlauf loeschen
  const clearHistory = useCallback(() => {
    setEntries([]);
    setTranscript("");
    setInterimTranscript("");
    setError("");
    synthRef.current?.cancel();
    setIsSpeaking(false);
  }, []);

  if (!supported) {
    return (
      <div className="max-w-3xl mx-auto text-center py-20">
        <div className="w-20 h-20 bg-red-500/20 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <svg
            className="w-10 h-10 text-red-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
            />
          </svg>
        </div>
        <h2 className="text-xl font-bold mb-2">Browser nicht unterstuetzt</h2>
        <p className="text-(--muted) text-sm">
          Dein Browser unterstuetzt die Web Speech API nicht. Bitte verwende
          Chrome, Edge oder Safari fuer die Sprachsteuerung.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col" style={{ height: "calc(100vh - 180px)" }}>
      {/* Header */}
      <div className="mb-6 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-xl flex items-center justify-center">
              <svg
                className="w-6 h-6 text-white"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">
                Sprach-Assistent
              </h1>
              <p className="text-(--muted) text-sm">
                Steuere deine Bewerbungen per Sprache
              </p>
            </div>
          </div>
          {entries.length > 0 && (
            <button
              onClick={clearHistory}
              className="p-2 rounded-lg text-(--muted) hover:text-red-400 hover:bg-red-500/10 transition"
              title="Verlauf loeschen"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Chat-Verlauf */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto space-y-4 mb-6 pr-1"
      >
        {entries.length === 0 && !interimTranscript && (
          <div className="text-center py-12">
            <div className="w-24 h-24 bg-gradient-to-br from-blue-500/20 to-cyan-500/20 rounded-3xl flex items-center justify-center mx-auto mb-6">
              <svg
                className="w-12 h-12 text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-semibold mb-2">
              Druecke den Mikrofon-Button und sprich
            </h3>
            <p className="text-(--muted) text-sm mb-8 max-w-md mx-auto">
              Stelle Fragen zu deinen Bewerbungen, Kontakten oder Notizen. Die
              KI versteht natuerliche Sprache auf Deutsch.
            </p>

            {/* Beispiel-Befehle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg mx-auto">
              {EXAMPLE_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  onClick={() => sendTranscript(cmd)}
                  className="text-left px-4 py-3 bg-(--card) border border-(--border) rounded-xl text-sm text-(--muted) hover:text-white hover:border-blue-400 transition group"
                >
                  <span className="text-blue-400 mr-2 group-hover:text-blue-300">
                    &quot;
                  </span>
                  {cmd}
                  <span className="text-blue-400 ml-1 group-hover:text-blue-300">
                    &quot;
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`flex ${entry.type === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-5 py-3.5 ${
                entry.type === "user"
                  ? "bg-blue-600 text-white rounded-br-md"
                  : "bg-(--card) border border-(--border) rounded-bl-md"
              }`}
            >
              {entry.type === "assistant" && entry.intentLabel && (
                <div className="flex items-center gap-2 mb-2">
                  <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded-full text-xs font-medium">
                    {entry.intentLabel}
                  </span>
                </div>
              )}
              <p className="text-sm leading-relaxed whitespace-pre-wrap">
                {entry.text}
              </p>
              {entry.type === "assistant" && entry.suggestedAction && (
                <div className="mt-3 pt-2 border-t border-white/10">
                  <button
                    onClick={() => {
                      if (
                        entry.suggestedAction?.type === "navigate" &&
                        entry.suggestedAction.target
                      ) {
                        window.location.href = entry.suggestedAction.target;
                      }
                    }}
                    className="text-xs text-blue-400 hover:text-blue-300 transition flex items-center gap-1"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
                      />
                    </svg>
                    {entry.suggestedAction.target}
                  </button>
                </div>
              )}
              <p className="text-xs text-white/30 mt-1.5">
                {new Date(entry.ts).toLocaleTimeString("de-DE", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          </div>
        ))}

        {/* Interim-Transkript */}
        {interimTranscript && (
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl px-5 py-3.5 bg-blue-600/50 text-white/70 rounded-br-md border border-blue-500/30">
              <p className="text-sm italic">{interimTranscript}</p>
            </div>
          </div>
        )}

        {/* Processing-Indikator */}
        {isProcessing && (
          <div className="flex justify-start">
            <div className="bg-(--card) border border-(--border) rounded-2xl rounded-bl-md px-5 py-4">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <div
                    className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
                    style={{ animationDelay: "0ms" }}
                  />
                  <div
                    className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
                    style={{ animationDelay: "150ms" }}
                  />
                  <div
                    className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
                    style={{ animationDelay: "300ms" }}
                  />
                </div>
                <span className="text-sm text-(--muted)">KI denkt nach...</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fehler */}
      {error && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-sm shrink-0">
          {error}
        </div>
      )}

      {/* Mikrofon-Button & Controls */}
      <div className="shrink-0 pb-4">
        {/* Speaking-Indikator */}
        {isSpeaking && (
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="flex items-center gap-1">
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="w-1 bg-cyan-400 rounded-full animate-pulse"
                  style={{
                    height: `${12 + Math.random() * 16}px`,
                    animationDelay: `${i * 100}ms`,
                    animationDuration: `${600 + Math.random() * 400}ms`,
                  }}
                />
              ))}
            </div>
            <span className="text-xs text-cyan-400 ml-2">
              Antwort wird vorgelesen...
            </span>
            <button
              onClick={() => {
                synthRef.current?.cancel();
                setIsSpeaking(false);
              }}
              className="ml-2 text-xs text-(--muted) hover:text-white transition"
            >
              Stopp
            </button>
          </div>
        )}

        <div className="flex items-center justify-center gap-4">
          {/* Mikrofon-Button */}
          <div className="relative">
            {/* Pulsier-Animation */}
            {isListening && (
              <>
                <div className="absolute inset-0 -m-3 rounded-full bg-blue-500/20 animate-ping" />
                <div className="absolute inset-0 -m-2 rounded-full bg-blue-500/30 animate-pulse" />
              </>
            )}
            <button
              onClick={toggleListening}
              disabled={isProcessing}
              className={`relative z-10 w-16 h-16 rounded-full flex items-center justify-center transition-all shadow-lg ${
                isListening
                  ? "bg-red-500 hover:bg-red-600 shadow-red-500/40 scale-110"
                  : "bg-gradient-to-br from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600 shadow-blue-500/30"
              } ${isProcessing ? "opacity-50 cursor-not-allowed" : ""}`}
              title={isListening ? "Aufnahme stoppen" : "Aufnahme starten"}
            >
              {isListening ? (
                <svg
                  className="w-7 h-7 text-white"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <rect x="6" y="6" width="12" height="12" rx="2" />
                </svg>
              ) : (
                <svg
                  className="w-7 h-7 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                  />
                </svg>
              )}
            </button>
          </div>

          {/* Text-Input als Fallback */}
          <div className="flex-1 max-w-md">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const input = (e.target as HTMLFormElement).elements.namedItem(
                  "voiceInput"
                ) as HTMLInputElement;
                if (input.value.trim()) {
                  sendTranscript(input.value.trim());
                  input.value = "";
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                name="voiceInput"
                placeholder="Oder hier tippen..."
                className="flex-1 px-4 py-3 bg-(--card) border border-(--border) rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                disabled={isProcessing}
              />
              <button
                type="submit"
                disabled={isProcessing}
                className="px-4 py-3 bg-(--card) border border-(--border) rounded-xl text-(--muted) hover:text-white hover:border-blue-400 transition disabled:opacity-50"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                  />
                </svg>
              </button>
            </form>
          </div>
        </div>

        {/* Status-Text */}
        <p className="text-center text-xs text-(--muted) mt-3">
          {isListening
            ? "Hoere zu... Sprich jetzt."
            : isProcessing
              ? "Verarbeite deine Anfrage..."
              : "Druecke den Mikrofon-Button oder tippe deinen Befehl ein"}
        </p>
      </div>
    </div>
  );
}

// ── Page Export ───────────────────────────────────────────────────────────────

export default function VoicePage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <VoiceContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
