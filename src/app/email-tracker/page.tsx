"use client";

import { useState } from "react";
import MainLayout from "@/components/layout/MainLayout";
import ProtectedRoute from "@/components/ProtectedRoute";

/* ─── Typen ──────────────────────────────────────────────────────────── */

interface EmailAnalysis {
  type: string;
  company: string;
  position: string | null;
  sentiment: string;
  sentimentScore: number;
  nextStepDate: string | null;
  nextStepDescription: string | null;
  summary: string;
  keyPoints: string[];
  matchedApplicationId: string | null;
  matchedApplicationName: string | null;
  suggestedAction: string;
  tone: string;
  urgency: string;
}

interface AnalysisResult {
  analysis: EmailAnalysis;
  applicationCount: number;
  analyzedAt: string;
}

/* ─── Konfiguration ──────────────────────────────────────────────────── */

const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: string }> = {
  ABSAGE:          { label: "Absage",          color: "text-red-400",    bg: "bg-red-500/10 border-red-500/30",    icon: "XCircle" },
  EINLADUNG:       { label: "Einladung",       color: "text-green-400",  bg: "bg-green-500/10 border-green-500/30",  icon: "CheckCircle" },
  RUECKMELDUNG:    { label: "Rückmeldung",     color: "text-blue-400",   bg: "bg-blue-500/10 border-blue-500/30",   icon: "Info" },
  ZWISCHENBESCHEID:{ label: "Zwischenbescheid",color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/30",icon: "Clock" },
  ANGEBOT:         { label: "Angebot",         color: "text-emerald-400",bg: "bg-emerald-500/10 border-emerald-500/30",icon: "Star" },
};

const SENTIMENT_CONFIG: Record<string, { label: string; color: string; emoji: string }> = {
  POSITIV: { label: "Positiv", color: "text-green-400", emoji: "+" },
  NEGATIV: { label: "Negativ", color: "text-red-400",   emoji: "-" },
  NEUTRAL: { label: "Neutral", color: "text-gray-400",  emoji: "~" },
};

const URGENCY_CONFIG: Record<string, { label: string; color: string }> = {
  HOCH:    { label: "Hoch",    color: "text-red-400 bg-red-500/10" },
  MITTEL:  { label: "Mittel",  color: "text-yellow-400 bg-yellow-500/10" },
  NIEDRIG: { label: "Niedrig", color: "text-green-400 bg-green-500/10" },
};

const EXAMPLE_EMAILS = [
  {
    label: "Absage-Beispiel",
    text: `Sehr geehrter Herr Müller,

vielen Dank für Ihr Interesse an der Position als Senior Frontend Developer bei TechCorp GmbH und die Zeit, die Sie in den Bewerbungsprozess investiert haben.

Nach sorgfältiger Prüfung aller eingegangenen Bewerbungen haben wir uns leider für einen anderen Kandidaten entschieden, dessen Profil noch besser zu unseren aktuellen Anforderungen passt.

Wir wünschen Ihnen für Ihre berufliche Zukunft alles Gute und viel Erfolg.

Mit freundlichen Grüßen
HR-Team TechCorp GmbH`,
  },
  {
    label: "Einladungs-Beispiel",
    text: `Lieber Herr Müller,

wir freuen uns, Ihnen mitteilen zu können, dass Ihre Bewerbung als Backend Developer bei DataFlow AG uns sehr überzeugt hat.

Gerne möchten wir Sie zu einem persönlichen Vorstellungsgespräch einladen. Der Termin wäre am 15. Juli 2026 um 14:00 Uhr in unserem Büro in der Hauptstraße 42, 10115 Berlin.

Bitte bestätigen Sie uns den Termin bis zum 10. Juli.

Herzliche Grüße
Maria Schmidt
Personalreferentin, DataFlow AG`,
  },
];

/* ─── Content Component ──────────────────────────────────────────────── */

function EmailTrackerContent() {
  const [emailText, setEmailText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);
  const [updateSuccess, setUpdateSuccess] = useState("");
  const [history, setHistory] = useState<AnalysisResult[]>([]);

  async function analyzeEmail() {
    if (!emailText.trim() || emailText.trim().length < 10) {
      setError("Bitte einen E-Mail-Text mit mindestens 10 Zeichen eingeben.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    setUpdateSuccess("");

    try {
      const res = await fetch("/api/email-tracker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analyse fehlgeschlagen");
      setResult(data);
      setHistory((prev) => [data, ...prev].slice(0, 10));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  }

  async function updateApplicationStatus() {
    if (!result?.analysis?.matchedApplicationId) return;

    setUpdating(true);
    setUpdateSuccess("");

    try {
      const res = await fetch("/api/email-tracker?action=update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: result.analysis.matchedApplicationId,
          newStatus: result.analysis.type,
          notes: result.analysis.summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Update fehlgeschlagen");
      setUpdateSuccess(`Bewerbung erfolgreich auf "${data.newStatus}" aktualisiert!`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Update fehlgeschlagen");
    } finally {
      setUpdating(false);
    }
  }

  const a = result?.analysis;
  const typeConf = a ? TYPE_CONFIG[a.type] ?? TYPE_CONFIG.RUECKMELDUNG : null;
  const sentConf = a ? SENTIMENT_CONFIG[a.sentiment] ?? SENTIMENT_CONFIG.NEUTRAL : null;
  const urgConf  = a ? URGENCY_CONFIG[a.urgency] ?? URGENCY_CONFIG.NIEDRIG : null;

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          E-Mail-Analyse & Bewerbungstracker
        </h1>
        <p className="text-(--muted) mt-2">
          Paste eine Bewerbungs-E-Mail ein und die KI erkennt automatisch den Typ, extrahiert Firma & Position und aktualisiert deine Bewerbung.
        </p>
      </div>

      {/* Eingabe-Bereich */}
      <div className="bg-(--card) border border-(--border) rounded-xl p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <label className="text-sm font-medium text-(--muted)">E-Mail-Text einfügen</label>
          <div className="flex gap-2">
            {EXAMPLE_EMAILS.map((ex) => (
              <button
                key={ex.label}
                onClick={() => setEmailText(ex.text)}
                className="text-xs px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition-colors border border-blue-500/20"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          value={emailText}
          onChange={(e) => setEmailText(e.target.value)}
          placeholder="Hier den E-Mail-Text einfügen (Absage, Einladung, Zwischenbescheid, Angebot...)..."
          className="w-full h-48 p-4 bg-(--surface) border border-(--border) rounded-lg text-sm text-foreground placeholder:text-(--muted) focus:outline-none focus:ring-2 focus:ring-blue-500/50 resize-y font-mono"
        />
        <div className="flex items-center justify-between mt-4">
          <span className="text-xs text-(--muted)">
            {emailText.length} Zeichen
          </span>
          <div className="flex gap-3">
            <button
              onClick={() => { setEmailText(""); setResult(null); setError(""); setUpdateSuccess(""); }}
              className="px-4 py-2.5 rounded-lg text-sm font-medium bg-(--surface) text-(--muted) hover:text-foreground border border-(--border) transition-colors"
            >
              Leeren
            </button>
            <button
              onClick={analyzeEmail}
              disabled={loading || emailText.trim().length < 10}
              className="px-6 py-2.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {loading ? (
                <>
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Analysiere...
                </>
              ) : (
                "KI-Analyse starten"
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Fehler */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Ergebnis */}
      {a && typeConf && sentConf && urgConf && (
        <div className="space-y-6">
          {/* Typ-Header Card */}
          <div className={`border rounded-xl p-6 ${typeConf.bg}`}>
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <span className={`text-2xl font-bold ${typeConf.color}`}>
                    {typeConf.label}
                  </span>
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${urgConf.color}`}>
                    Dringlichkeit: {urgConf.label}
                  </span>
                </div>
                <p className="text-lg text-white font-semibold">
                  {a.company}{a.position ? ` - ${a.position}` : ""}
                </p>
              </div>
              <div className="text-right">
                <div className={`text-3xl font-bold ${sentConf.color}`}>
                  {a.sentimentScore ?? "?"}/100
                </div>
                <p className={`text-sm ${sentConf.color}`}>
                  {sentConf.emoji} {sentConf.label}
                </p>
              </div>
            </div>
          </div>

          {/* Zusammenfassung + Details Grid */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Zusammenfassung */}
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Zusammenfassung</h3>
              <p className="text-foreground text-sm leading-relaxed">{a.summary}</p>
              {a.tone && (
                <div className="mt-4 flex items-center gap-2">
                  <span className="text-xs text-(--muted)">Tonalität:</span>
                  <span className="text-xs px-2 py-1 rounded bg-(--surface) text-foreground capitalize">{a.tone}</span>
                </div>
              )}
            </div>

            {/* Key Points */}
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Wichtige Punkte</h3>
              <ul className="space-y-2">
                {(a.keyPoints ?? []).map((point, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                    <span className="text-blue-400 mt-0.5 shrink-0">*</span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            {/* Nächster Schritt */}
            {a.nextStepDate && (
              <div className="bg-(--card) border border-(--border) rounded-xl p-6">
                <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Nächster Schritt</h3>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-blue-500/10 flex items-center justify-center">
                    <svg className="w-6 h-6 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-white font-semibold">{a.nextStepDate}</p>
                    <p className="text-sm text-(--muted)">{a.nextStepDescription ?? "Termindetails aus der E-Mail"}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Empfohlene Aktion */}
            <div className="bg-(--card) border border-(--border) rounded-xl p-6">
              <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Empfohlene Aktion</h3>
              <p className="text-foreground text-sm leading-relaxed">{a.suggestedAction}</p>
            </div>
          </div>

          {/* Bewerbung verknüpfen / aktualisieren */}
          <div className="bg-(--card) border border-(--border) rounded-xl p-6">
            <h3 className="text-sm font-semibold text-(--muted) uppercase tracking-wider mb-3">Bewerbung aktualisieren</h3>
            {a.matchedApplicationId ? (
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                  <p className="text-foreground text-sm">
                    Passende Bewerbung gefunden: <span className="font-semibold text-blue-400">{a.matchedApplicationName}</span>
                  </p>
                  <p className="text-xs text-(--muted) mt-1">
                    Neuer Status: <span className={`font-medium ${typeConf.color}`}>{typeConf.label}</span>
                  </p>
                </div>
                <button
                  onClick={updateApplicationStatus}
                  disabled={updating}
                  className="px-5 py-2.5 rounded-lg text-sm font-medium bg-green-600 hover:bg-green-700 text-white transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {updating ? (
                    <>
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Aktualisiere...
                    </>
                  ) : (
                    "Status in Bewerbung aktualisieren"
                  )}
                </button>
              </div>
            ) : (
              <p className="text-(--muted) text-sm">
                Keine passende Bewerbung in deiner Liste gefunden. Du kannst den Status manuell in deinen Bewerbungen aktualisieren.
              </p>
            )}
            {updateSuccess && (
              <div className="mt-3 bg-green-500/10 border border-green-500/30 rounded-lg p-3">
                <p className="text-green-400 text-sm">{updateSuccess}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Historie */}
      {history.length > 1 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold text-white mb-4">Letzte Analysen</h2>
          <div className="space-y-3">
            {history.slice(1).map((h, i) => {
              const ha = h.analysis;
              const htc = TYPE_CONFIG[ha.type] ?? TYPE_CONFIG.RUECKMELDUNG;
              return (
                <div key={i} className="bg-(--card) border border-(--border) rounded-lg p-4 flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-3">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${htc.bg} ${htc.color}`}>
                      {htc.label}
                    </span>
                    <span className="text-sm text-foreground font-medium">
                      {ha.company}{ha.position ? ` - ${ha.position}` : ""}
                    </span>
                  </div>
                  <span className="text-xs text-(--muted)">
                    {new Date(h.analyzedAt).toLocaleString("de-DE")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────── */

export default function EmailTrackerPage() {
  return (
    <ProtectedRoute>
      <MainLayout>
        <EmailTrackerContent />
      </MainLayout>
    </ProtectedRoute>
  );
}
