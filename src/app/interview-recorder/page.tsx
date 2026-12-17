"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ─── Typen ──────────────────────────────────────────────────────────── */

interface FillerWordDetail {
  word: string;
  count: number;
}

interface Strength {
  topic: string;
  quote: string;
  reason: string;
}

interface Improvement {
  topic: string;
  issue: string;
  suggestion: string;
  exampleAnswer: string;
}

interface InterviewAnalysis {
  overallScore: number;
  scoreLabel: string;
  talkRatio: {
    applicant: number;
    interviewer: number;
    assessment: string;
  };
  strengths: Strength[];
  improvements: Improvement[];
  fillerWords: {
    total: number;
    details: FillerWordDetail[];
    assessment: string;
  };
  keyTopics: string[];
  bodyLanguageTips: string[];
  starMethodUsage: {
    used: boolean;
    assessment: string;
  };
  questionQuality: {
    askedQuestions: boolean;
    assessment: string;
  };
  summary: string;
  nextSteps: string[];
  overallFeedback: string;
}

/* ─── Hilfsfunktionen ────────────────────────────────────────────────── */

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function getScoreColor(score: number): string {
  if (score >= 8) return "text-green-400";
  if (score >= 6) return "text-yellow-400";
  if (score >= 4) return "text-orange-400";
  return "text-red-400";
}

function getScoreBarColor(score: number): string {
  if (score >= 8) return "bg-green-500";
  if (score >= 6) return "bg-yellow-500";
  if (score >= 4) return "bg-orange-500";
  return "bg-red-500";
}

/* ─── Content Component ──────────────────────────────────────────────── */

function InterviewRecorderContent() {
  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [hasRecording, setHasRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState("");

  // Form state
  const [transcript, setTranscript] = useState("");
  const [position, setPosition] = useState("");
  const [company, setCompany] = useState("");
  const [inputMode, setInputMode] = useState<"record" | "text">("record");

  // Analysis state
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<InterviewAnalysis | null>(null);
  const [error, setError] = useState("");

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Timer
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = setInterval(() => {
        setRecordingTime((t) => t + 1);
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  const startRecording = useCallback(async () => {
    try {
      setRecordingError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });

      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        setHasRecording(true);
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(1000); // Chunk every second
      setIsRecording(true);
      setIsPaused(false);
      setRecordingTime(0);
      setHasRecording(false);
    } catch (err) {
      setRecordingError(
        "Mikrofon-Zugriff verweigert. Bitte erlaube den Mikrofon-Zugriff in deinem Browser oder nutze die manuelle Texteingabe."
      );
    }
  }, []);

  const pauseRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      if (isPaused) {
        mediaRecorderRef.current.resume();
        setIsPaused(false);
      } else {
        mediaRecorderRef.current.pause();
        setIsPaused(true);
      }
    }
  }, [isRecording, isPaused]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setIsPaused(false);
    }
  }, [isRecording]);

  const discardRecording = useCallback(() => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setHasRecording(false);
    setRecordingTime(0);
  }, [audioUrl]);

  async function analyzeTranscript() {
    const text = transcript.trim();
    if (text.length < 50) {
      setError("Bitte ein Transkript mit mindestens 50 Zeichen eingeben.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const res = await fetch("/api/interview-recorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text, position, company }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analyse fehlgeschlagen");
      setResult(data.analysis as InterviewAnalysis);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  }

  const r = result;

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          Interview-Aufnahme & KI-Analyse
        </h1>
        <p className="text-(--muted) mt-2">
          Nimm dein Interview auf oder füge ein Transkript ein. Die KI analysiert Gesprächsanteile, Stärken, Verbesserungspotenzial und Füllwörter.
        </p>
      </div>

      {/* Input Mode Toggle */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-2 mb-6 inline-flex gap-1">
        <button
          onClick={() => setInputMode("record")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            inputMode === "record"
              ? "bg-blue-600 text-white"
              : "text-(--muted) hover:text-foreground"
          }`}
        >
          Aufnahme
        </button>
        <button
          onClick={() => setInputMode("text")}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            inputMode === "text"
              ? "bg-blue-600 text-white"
              : "text-(--muted) hover:text-foreground"
          }`}
        >
          Text einfügen
        </button>
      </div>

      {/* Kontext-Felder */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6 mb-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium text-(--muted) mb-1 block">Firma (optional)</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="z.B. SAP, BMW, Zalando"
              className="w-full px-4 py-2.5 bg-(--surface) border border-(--border) rounded-lg text-sm text-foreground placeholder:text-(--muted) focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-(--muted) mb-1 block">Position (optional)</label>
            <input
              type="text"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              placeholder="z.B. Frontend Developer, Product Manager"
              className="w-full px-4 py-2.5 bg-(--surface) border border-(--border) rounded-lg text-sm text-foreground placeholder:text-(--muted) focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
        </div>
      </div>

      {/* Aufnahme-Modus */}
      {inputMode === "record" && (
        <div className="bg-(--card) border border-(--border) rounded-xl p-6 mb-6">
          <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-6">Audio-Aufnahme</h3>

          {/* Timer */}
          <div className="text-center mb-8">
            <div className={`text-5xl font-mono font-bold ${isRecording ? (isPaused ? "text-yellow-400" : "text-red-400") : "text-(--muted)"}`}>
              {formatTime(recordingTime)}
            </div>
            <p className="text-sm text-(--muted) mt-2">
              {isRecording
                ? isPaused
                  ? "Pausiert"
                  : "Aufnahme läuft..."
                : hasRecording
                  ? "Aufnahme beendet"
                  : "Bereit zur Aufnahme"}
            </p>
          </div>

          {/* Controls */}
          <div className="flex items-center justify-center gap-4">
            {!isRecording && !hasRecording && (
              <button
                onClick={startRecording}
                className="group relative w-20 h-20 rounded-full bg-red-600 hover:bg-red-700 transition-all flex items-center justify-center shadow-lg hover:shadow-red-500/25"
              >
                <div className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-20 group-hover:opacity-30" />
                <svg className="w-8 h-8 text-white relative" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
                  <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                </svg>
              </button>
            )}

            {isRecording && (
              <>
                <button
                  onClick={pauseRecording}
                  className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
                    isPaused
                      ? "bg-green-600 hover:bg-green-700"
                      : "bg-yellow-600 hover:bg-yellow-700"
                  }`}
                >
                  {isPaused ? (
                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  ) : (
                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                    </svg>
                  )}
                </button>

                <button
                  onClick={stopRecording}
                  className="relative w-20 h-20 rounded-full bg-red-600 hover:bg-red-700 transition-all flex items-center justify-center shadow-lg"
                >
                  <div className="absolute inset-0 rounded-full bg-red-500 animate-pulse opacity-30" />
                  <div className="w-8 h-8 bg-white rounded-sm relative" />
                </button>
              </>
            )}

            {hasRecording && !isRecording && (
              <div className="flex items-center gap-4">
                <button
                  onClick={discardRecording}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium bg-(--surface) text-red-400 hover:bg-red-500/10 border border-(--border) transition-colors"
                >
                  Verwerfen
                </button>
                <button
                  onClick={startRecording}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-700 text-white transition-colors"
                >
                  Neu aufnehmen
                </button>
              </div>
            )}
          </div>

          {/* Audio Player */}
          {audioUrl && (
            <div className="mt-6">
              <audio controls src={audioUrl} className="w-full" />
            </div>
          )}

          {/* Recording Error */}
          {recordingError && (
            <div className="mt-4 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
              <p className="text-red-400 text-sm">{recordingError}</p>
            </div>
          )}

          {/* Hinweis */}
          <div className="mt-6 bg-blue-500/5 border border-blue-500/20 rounded-lg p-4">
            <p className="text-sm text-blue-300">
              Hinweis: Die Audio-Aufnahme dient als Gedächtnisstütze. Für die KI-Analyse muss das Transkript manuell eingetragen werden, da eine automatische Transkription nicht verfügbar ist.
              Nach der Aufnahme bitte das Gespräch im Textfeld unten zusammenfassen oder transkribieren.
            </p>
          </div>
        </div>
      )}

      {/* Transkript-Eingabe */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <label className="text-sm font-semibold text-(--muted) uppercase tracking-wider">
            {inputMode === "record" ? "Transkript eingeben" : "Interview-Transkript einfügen"}
          </label>
          <span className="text-xs text-(--muted)">{transcript.length} Zeichen</span>
        </div>
        <textarea
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={`Füge hier das Interview-Transkript ein...\n\nFormat-Empfehlung:\nInterviewer: Erzählen Sie uns von sich.\nBewerber: Gerne. Ich bin seit 5 Jahren als...\nInterviewer: Was sind Ihre Stärken?\nBewerber: Ich würde sagen, also, meine größte Stärke ist...`}
          className="w-full h-64 p-4 bg-(--surface) border border-(--border) rounded-lg text-sm text-foreground placeholder:text-(--muted) focus:outline-none focus:ring-2 focus:ring-blue-500/50 resize-y font-mono"
        />
        <div className="flex justify-end mt-4">
          <button
            onClick={analyzeTranscript}
            disabled={loading || transcript.trim().length < 50}
            className="px-6 py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Analysiere Transkript...
              </>
            ) : (
              "KI-Analyse starten"
            )}
          </button>
        </div>
      </div>

      {/* Fehler */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Analyse-Ergebnisse */}
      {r && (
        <div className="space-y-6">
          {/* Gesamtnote Header */}
          <div className="bg-(--card) border border-(--border) rounded-xl p-6">
            <div className="flex items-center justify-between flex-wrap gap-6">
              <div>
                <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-1">Gesamtbewertung</h3>
                <p className="text-lg text-foreground">{r.scoreLabel}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className={`text-5xl font-bold ${getScoreColor(r.overallScore)}`}>
                  {r.overallScore}<span className="text-2xl text-(--muted)">/10</span>
                </div>
                <div className="w-32 h-4 bg-(--surface) rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${getScoreBarColor(r.overallScore)}`}
                    style={{ width: `${r.overallScore * 10}%` }}
                  />
                </div>
              </div>
            </div>
            <p className="text-sm text-(--muted) mt-4 leading-relaxed">{r.summary}</p>
          </div>

          {/* Gesprächsanteile */}
          <div className="bg-(--card) border border-(--border) rounded-xl p-6">
            <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-4">Gesprächsanteile</h3>
            <div className="flex items-center gap-4 mb-3">
              <div className="flex-1">
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-blue-400">Bewerber</span>
                  <span className="text-blue-400 font-medium">{r.talkRatio.applicant}%</span>
                </div>
                <div className="h-3 bg-(--surface) rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded-full transition-all"
                    style={{ width: `${r.talkRatio.applicant}%` }}
                  />
                </div>
              </div>
              <div className="flex-1">
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-purple-400">Interviewer</span>
                  <span className="text-purple-400 font-medium">{r.talkRatio.interviewer}%</span>
                </div>
                <div className="h-3 bg-(--surface) rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-500 rounded-full transition-all"
                    style={{ width: `${r.talkRatio.interviewer}%` }}
                  />
                </div>
              </div>
            </div>
            <p className="text-sm text-(--muted)">{r.talkRatio.assessment}</p>
          </div>

          {/* Stärken + Verbesserungen Grid */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Stärken */}
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-green-400 uppercase tracking-wider mb-4">
                Stärken ({r.strengths?.length ?? 0})
              </h3>
              <div className="space-y-4">
                {(r.strengths ?? []).map((s, i) => (
                  <div key={i} className="bg-green-500/5 border border-green-500/20 rounded-lg p-4">
                    <p className="text-sm font-medium text-green-300 mb-1">{s.topic}</p>
                    {s.quote && (
                      <p className="text-xs text-(--muted) italic mb-2 pl-3 border-l-2 border-green-500/30">
                        &quot;{s.quote}&quot;
                      </p>
                    )}
                    <p className="text-sm text-foreground">{s.reason}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Verbesserungen */}
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-orange-400 uppercase tracking-wider mb-4">
                Verbesserungspotenzial ({r.improvements?.length ?? 0})
              </h3>
              <div className="space-y-4">
                {(r.improvements ?? []).map((imp, i) => (
                  <div key={i} className="bg-orange-500/5 border border-orange-500/20 rounded-lg p-4">
                    <p className="text-sm font-medium text-orange-300 mb-1">{imp.topic}</p>
                    <p className="text-sm text-red-300 mb-2">{imp.issue}</p>
                    <p className="text-sm text-foreground mb-2">{imp.suggestion}</p>
                    {imp.exampleAnswer && (
                      <div className="bg-(--surface) rounded-lg p-3 mt-2">
                        <p className="text-xs text-(--muted) mb-1">Bessere Antwort:</p>
                        <p className="text-sm text-green-300 italic">&quot;{imp.exampleAnswer}&quot;</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Füllwörter */}
          <div className="bg-(--card) border border-(--border) rounded-xl p-6">
            <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-4">
              Füllwörter-Analyse
            </h3>
            <div className="flex items-center gap-6 mb-4">
              <div className={`text-4xl font-bold ${r.fillerWords.total > 10 ? "text-red-400" : r.fillerWords.total > 5 ? "text-yellow-400" : "text-green-400"}`}>
                {r.fillerWords.total}
              </div>
              <p className="text-sm text-(--muted)">{r.fillerWords.assessment}</p>
            </div>
            {r.fillerWords.details && r.fillerWords.details.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {r.fillerWords.details.map((fw, i) => (
                  <span
                    key={i}
                    className="px-3 py-1.5 rounded-full text-sm bg-(--surface) border border-(--border) text-foreground"
                  >
                    &quot;{fw.word}&quot;{" "}
                    <span className={`font-semibold ${fw.count > 5 ? "text-red-400" : fw.count > 2 ? "text-yellow-400" : "text-green-400"}`}>
                      {fw.count}x
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* STAR-Methodik & Rückfragen */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">STAR-Methodik</h3>
              <div className="flex items-center gap-3 mb-3">
                <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                  r.starMethodUsage.used
                    ? "bg-green-500/10 text-green-400 border border-green-500/30"
                    : "bg-red-500/10 text-red-400 border border-red-500/30"
                }`}>
                  {r.starMethodUsage.used ? "Verwendet" : "Nicht erkannt"}
                </span>
              </div>
              <p className="text-sm text-(--muted)">{r.starMethodUsage.assessment}</p>
            </div>

            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Rückfragen-Qualität</h3>
              <div className="flex items-center gap-3 mb-3">
                <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                  r.questionQuality.askedQuestions
                    ? "bg-green-500/10 text-green-400 border border-green-500/30"
                    : "bg-yellow-500/10 text-yellow-400 border border-yellow-500/30"
                }`}>
                  {r.questionQuality.askedQuestions ? "Fragen gestellt" : "Keine Rückfragen"}
                </span>
              </div>
              <p className="text-sm text-(--muted)">{r.questionQuality.assessment}</p>
            </div>
          </div>

          {/* Key Topics */}
          {r.keyTopics && r.keyTopics.length > 0 && (
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Besprochene Themen</h3>
              <div className="flex flex-wrap gap-2">
                {r.keyTopics.map((topic, i) => (
                  <span key={i} className="px-3 py-1.5 rounded-lg text-sm bg-blue-500/10 text-blue-300 border border-blue-500/20">
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Tipps & Nächste Schritte */}
          <div className="grid md:grid-cols-2 gap-6">
            {r.bodyLanguageTips && r.bodyLanguageTips.length > 0 && (
              <div className="bg-(--card) border border-(--border) rounded-xl p-6">
                <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Kommunikations-Tipps</h3>
                <ul className="space-y-2">
                  {r.bodyLanguageTips.map((tip, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <span className="text-blue-400 mt-0.5 shrink-0">*</span>
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {r.nextSteps && r.nextSteps.length > 0 && (
              <div className="bg-(--card) border border-(--border) rounded-xl p-6">
                <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Empfohlene nächste Schritte</h3>
                <ul className="space-y-2">
                  {r.nextSteps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <span className="text-green-400 mt-0.5 shrink-0">{i + 1}.</span>
                      {step}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Gesamtfeedback */}
          <div className="bg-(--card) border border-blue-500/20 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-blue-400 uppercase tracking-wider mb-3">Gesamtfeedback</h3>
            <p className="text-foreground text-sm leading-relaxed">{r.overallFeedback}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────── */

export default function InterviewRecorderPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <InterviewRecorderContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
