"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  LinkIcon,
  BriefcaseIcon,
  MapPinIcon,
  CurrencyEuroIcon,
  BuildingOffice2Icon,
  CheckCircleIcon,
  PlusCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SparklesIcon,
  CpuChipIcon,
  StarIcon,
  GlobeAltIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  DocumentTextIcon,
  ArrowUpTrayIcon,
  TrashIcon,
  PencilSquareIcon,
  ClipboardDocumentIcon,
  ArrowDownTrayIcon,
} from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolid, StarIcon as StarSolid } from "@heroicons/react/24/solid";
import type { JobMatch, ProfileAnalysis } from "@/app/api/agents/job-search/route";
import type { CoverLetterResult } from "@/app/api/agents/cover-letter/route";

// ── Typen ─────────────────────────────────────────────────────────────────────

interface Props {
  onClose: () => void;
  onApplicationCreated?: () => void;
}

type WorkType = "ANY" | "REMOTE" | "HYBRID" | "ONSITE";
type JobLevel = "ANY" | "JUNIOR" | "MID" | "SENIOR" | "LEAD";
type SortKey = "matchScore" | "salaryMax" | "postedDaysAgo";

const JOB_TYPE_OPTIONS = [
  "Backend", "Frontend", "Full-Stack", "DevOps", "Cloud",
  "Mobile", "Data", "ML/AI", "Platform", "Security",
  "QA/Testing", "SAP/ERP", "Embedded", "IT-Projektmanagement",
  "Netzwerk/Sysadmin", "IT-Support/Helpdesk", "1st-Level-Support", "2nd-Level-Support",
  "IT-Systemintegration", "Blockchain", "AR/VR", "Game Dev",
];

const WORK_TYPE_LABELS: Record<WorkType, string> = {
  ANY: "Egal", REMOTE: "Remote", HYBRID: "Hybrid", ONSITE: "Vor Ort",
};

const LEVEL_LABELS: Record<JobLevel, string> = {
  ANY: "Alle Level", JUNIOR: "Junior", MID: "Mid-Level", SENIOR: "Senior", LEAD: "Lead / Principal",
};

const REGION_OPTIONS: Record<string, string[]> = {
  Deutschland: [
    "Baden-Württemberg", "Bayern", "Berlin", "Brandenburg", "Bremen", "Hamburg",
    "Hessen", "Mecklenburg-Vorpommern", "Niedersachsen", "Nordrhein-Westfalen",
    "Rheinland-Pfalz", "Saarland", "Sachsen", "Sachsen-Anhalt", "Schleswig-Holstein", "Thüringen",
  ],
  Österreich: [
    "Wien", "Niederösterreich", "Oberösterreich", "Steiermark", "Tirol",
    "Salzburg", "Vorarlberg", "Kärnten", "Burgenland",
  ],
  Schweiz: [
    "Zürich", "Bern", "Luzern", "Aargau", "St. Gallen", "Basel-Stadt", "Basel-Landschaft",
    "Zug", "Genf", "Waadt", "Tessin", "Solothurn", "Thurgau", "Graubünden",
    "Fribourg", "Schaffhausen", "Wallis", "Schwyz", "Neuchâtel", "Jura",
    "Glarus", "Uri", "Obwalden", "Nidwalden", "Appenzell Ausserrhoden", "Appenzell Innerrhoden",
  ],
};

const MATCH_COLOR = (score: number) =>
  score >= 85 ? "text-green-600" : score >= 70 ? "text-blue-600" : "text-orange-500";

const MATCH_BG = (score: number) =>
  score >= 85 ? "bg-green-500" : score >= 70 ? "bg-blue-500" : "bg-orange-400";

const WORK_BADGE: Record<string, string> = {
  REMOTE: "bg-teal-100 text-teal-700",
  HYBRID: "bg-blue-100 text-blue-700",
  ONSITE: "bg-gray-100 text-gray-700",
};

const WORK_LABEL: Record<string, string> = {
  REMOTE: "Remote", HYBRID: "Hybrid", ONSITE: "Vor Ort",
};

// ── Anschreiben-Modal ─────────────────────────────────────────────────────────

type CoverLetterMode = "DIREKT" | "INITIATIV";

function CoverLetterModal({ job, onClose, documents }: {
  job: JobMatch;
  onClose: () => void;
  documents: { id: string; name: string; type: string; fileType: string }[];
}) {
  const [mode, setMode] = useState<CoverLetterMode>("DIREKT");
  const [initiativPosition, setInitiativPosition] = useState("");
  // Muster-Anschreiben
  const [sampleLetter, setSampleLetter] = useState("");
  const [showSampleInput, setShowSampleInput] = useState(false);
  // Absender
  const [senderName, setSenderName] = useState("");
  const [senderStreet, setSenderStreet] = useState("");
  const [senderZip, setSenderZip] = useState("");
  const [senderCity, setSenderCity] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [generating, setGenerating] = useState(false);
  // Versions-Historie: alle generierten Versionen
  const [versions, setVersions] = useState<CoverLetterResult[]>([]);
  const [versionIdx, setVersionIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const result = versions[versionIdx] ?? null;
  const coverLetterDocs = documents.filter((d) => d.type === "COVER_LETTER");
  const hasSampleText = sampleLetter.trim().length > 50;

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setSampleLetter(text);
    } catch {
      setGenError("Zwischenablage-Zugriff verweigert — bitte direkt einfügen.");
    }
  };

  const generate = async () => {
    if (!senderName.trim() || !senderStreet.trim() || !senderZip.trim() || !senderCity.trim()) {
      setGenError("Bitte alle Absender-Felder ausfüllen.");
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/agents/cover-letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          initiativPosition: mode === "INITIATIV" ? initiativPosition.trim() || undefined : undefined,
          sampleLetter: hasSampleText ? sampleLetter.trim() : undefined,
          position: job.position,
          company: job.company,
          companyAddress: job.companyAddress || `${job.location}, ${job.country}`,
          jobDescription: job.jobDescription,
          requiredSkills: job.requiredSkills,
          companyDescription: job.companyDescription,
          benefits: job.benefits,
          senderName, senderStreet, senderZip, senderCity, senderPhone,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const newResult: CoverLetterResult = await res.json();
      setVersions((prev) => [...prev, newResult]);
    } catch (e) {
      setGenError(e instanceof Error ? e.message : "Fehler beim Generieren");
    } finally {
      setGenerating(false);
    }
  };

  // Nach generate: immer zur neuesten Version springen
  const versionsLen = versions.length;
  useEffect(() => {
    if (versionsLen > 0) setVersionIdx(versionsLen - 1);
  }, [versionsLen]);

  const handleCopy = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!result) return;
    const blob = new Blob([result.fullText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Anschreiben_${job.company}_${job.position}_v${versionIdx + 1}.txt`.replace(/[^a-zA-Z0-9_.-]/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[95vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-linear-to-r from-indigo-700 to-blue-700 px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <PencilSquareIcon className="w-5 h-5" />
              KI-Anschreiben Generator
            </h2>
            <p className="text-xs text-white/70 mt-0.5">{job.position} · {job.company} · {job.companyAddress || job.location}</p>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden flex flex-col lg:flex-row min-h-0">
          {/* Linke Spalte: Formular */}
          <div className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-gray-200 overflow-y-auto p-5 space-y-4 bg-gray-50">

            {/* Bewerbungsart */}
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-2">📋 Bewerbungsart</p>
              <div className="grid grid-cols-2 gap-2">
                {(["DIREKT", "INITIATIV"] as CoverLetterMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`py-2.5 px-3 rounded-xl border-2 text-xs font-semibold transition-all text-left ${
                      mode === m
                        ? m === "DIREKT"
                          ? "bg-green-600 text-white border-green-600"
                          : "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    {m === "DIREKT" ? (
                      <><span className="block text-[10px] font-normal opacity-80">Auf Stellenanzeige</span>Direktbewerbung</>
                    ) : (
                      <><span className="block text-[10px] font-normal opacity-80">Eigeninitiative</span>Initiativbewerbung</>
                    )}
                  </button>
                ))}
              </div>
              {mode === "INITIATIV" && (
                <div className="mt-2">
                  <label htmlFor="cl-initiativ-pos" className="text-xs font-medium text-gray-500 block mb-1">
                    Gewünschter Bereich <span className="text-gray-400">(optional)</span>
                  </label>
                  <input
                    id="cl-initiativ-pos"
                    name="cl-initiativ-pos"
                    type="text"
                    value={initiativPosition}
                    onChange={(e) => setInitiativPosition(e.target.value)}
                    placeholder="z.B. IT-Support, Backend, DevOps…"
                    className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-400 bg-blue-50"
                  />
                </div>
              )}
              {mode === "DIREKT" && (
                <div className="mt-2 p-2 bg-green-50 rounded-lg">
                  <p className="text-[10px] text-green-700">Anschreiben wird direkt auf die ausgeschriebene Stelle <strong>{job.position}</strong> zugeschnitten.</p>
                </div>
              )}
              {mode === "INITIATIV" && (
                <div className="mt-2 p-2 bg-blue-50 rounded-lg">
                  <p className="text-[10px] text-blue-700">KI schreibt eine Initiativbewerbung — ohne Bezug auf eine konkrete Stellenanzeige.</p>
                </div>
              )}
            </div>

            {/* Muster-Anschreiben */}
            <div className="border border-amber-200 rounded-xl overflow-hidden">
              <button
                onClick={() => setShowSampleInput((v) => !v)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold transition-colors ${
                  hasSampleText
                    ? "bg-amber-500 text-white"
                    : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                }`}
              >
                <span className="flex items-center gap-2">
                  <DocumentTextIcon className="w-3.5 h-3.5 shrink-0" />
                  {hasSampleText
                    ? "✓ Muster-Anschreiben aktiv — KI adaptiert deinen Stil"
                    : "📄 Muster-Anschreiben verwenden (optional)"}
                </span>
                {showSampleInput
                  ? <ChevronUpIcon className="w-3.5 h-3.5 shrink-0" />
                  : <ChevronDownIcon className="w-3.5 h-3.5 shrink-0" />}
              </button>

              {showSampleInput && (
                <div className="p-3 bg-amber-50 space-y-2">
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    Füge ein vorhandenes Anschreiben ein. Die KI analysiert deinen persönlichen Schreibstil und schreibt es für <strong>{job.company}</strong> neu — zugeschnitten auf diese Stelle.
                  </p>

                  {/* Vorhandene Anschreiben als Hinweis */}
                  {coverLetterDocs.length > 0 && (
                    <div className="bg-white border border-amber-200 rounded-lg p-2">
                      <p className="text-[10px] font-semibold text-amber-700 mb-1.5">
                        💡 Deine gespeicherten Anschreiben:
                      </p>
                      {coverLetterDocs.map((doc) => (
                        <div key={doc.id} className="flex items-center gap-1.5 text-[10px] text-gray-600 py-0.5">
                          <DocumentTextIcon className="w-3 h-3 text-indigo-400 shrink-0" />
                          <span className="truncate">{doc.name}</span>
                          <span className="text-gray-400 shrink-0">→ Text kopieren & unten einfügen</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-1.5">
                    <textarea
                      value={sampleLetter}
                      onChange={(e) => setSampleLetter(e.target.value)}
                      placeholder={"Füge hier dein vorhandenes Anschreiben ein...\n\nBeispiel:\nSehr geehrte Damen und Herren,\nmit großem Interesse bewerbe ich mich auf..."}
                      rows={6}
                      className="flex-1 bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs text-gray-800 outline-none focus:ring-2 focus:ring-amber-400 placeholder-gray-400 resize-y min-h-24"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => void pasteFromClipboard()}
                      className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium border border-amber-300 bg-white text-amber-700 rounded-lg hover:bg-amber-50 transition-colors"
                    >
                      <ClipboardDocumentIcon className="w-3.5 h-3.5" />
                      Aus Zwischenablage einfügen
                    </button>
                    {sampleLetter && (
                      <button
                        onClick={() => setSampleLetter("")}
                        className="px-2.5 py-1.5 text-[11px] text-red-500 hover:text-red-700 border border-red-200 bg-white rounded-lg hover:bg-red-50 transition-colors"
                        title="Muster löschen"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {hasSampleText && (
                    <p className="text-[10px] text-green-700 bg-green-50 border border-green-200 rounded-lg px-2 py-1.5">
                      ✓ {sampleLetter.trim().split(/\s+/).length} Wörter · KI übernimmt deinen Schreibstil beim nächsten Generieren
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Stelleninfo */}
            <div className="bg-white border border-gray-200 rounded-xl p-3 text-xs space-y-1">
              <p className="font-semibold text-gray-700">{job.position}</p>
              <p className="text-gray-500">{job.company}</p>
              {job.companyAddress && <p className="text-gray-400">{job.companyAddress}</p>}
              {job.applyUrl && (
                <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-600 hover:underline mt-1">
                  <LinkIcon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{job.applyUrl}</span>
                </a>
              )}
              <div className="flex flex-wrap gap-1 mt-2">
                {job.requiredSkills.slice(0, 5).map((s) => (
                  <span key={s} className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[10px] font-medium">{s}</span>
                ))}
              </div>
            </div>

            <h3 className="font-semibold text-gray-800 text-sm">📬 Deine Absender-Daten</h3>

            {([
              { label: "Vor- und Nachname *", id: "cl-sender-name",   value: senderName,   set: setSenderName,   placeholder: "Max Mustermann" },
              { label: "Straße & Hausnummer *", id: "cl-sender-street", value: senderStreet, set: setSenderStreet, placeholder: "Musterstraße 42" },
              { label: "PLZ *",                 id: "cl-sender-zip",   value: senderZip,    set: setSenderZip,    placeholder: "12345" },
              { label: "Ort *",                 id: "cl-sender-city",  value: senderCity,   set: setSenderCity,   placeholder: "Berlin" },
              { label: "Telefon",               id: "cl-sender-phone", value: senderPhone,  set: setSenderPhone,  placeholder: "+49 151 12345678" },
            ] as { label: string; id: string; value: string; set: (v: string) => void; placeholder: string }[]).map(({ label, id, value, set, placeholder }) => (
              <div key={id}>
                <label htmlFor={id} className="text-xs font-medium text-gray-500 block mb-1">{label}</label>
                <input
                  id={id}
                  name={id}
                  type="text"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  placeholder={placeholder}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
            ))}

            {genError && <p className="text-xs text-red-600">{genError}</p>}

            <button
              onClick={generate}
              disabled={generating}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {generating ? (
                <><ArrowPathIcon className="w-4 h-4 animate-spin" /> KI schreibt…</>
              ) : versions.length === 0 ? (
                <><PencilSquareIcon className="w-4 h-4" /> Anschreiben generieren</>
              ) : (
                <><ArrowPathIcon className="w-4 h-4" /> Neue Version generieren</>
              )}
            </button>

            {versions.length > 0 && (
              <p className="text-[10px] text-center text-gray-400">
                {versions.length} Version{versions.length > 1 ? "en" : ""} — KI schreibt jedes Mal einen anderen Stil
              </p>
            )}
          </div>

          {/* Rechte Spalte: Ergebnis */}
          <div className="flex-1 flex flex-col min-h-0 p-5">
            {!result ? (
              <div className="flex-1 flex items-center justify-center text-gray-400 text-sm text-center">
                <div>
                  <PencilSquareIcon className="w-12 h-12 mx-auto mb-3 text-gray-200" />
                  <p>Absender-Daten ausfüllen und<br />„Anschreiben generieren" klicken</p>
                </div>
              </div>
            ) : (
              <>
                {/* Toolbar */}
                <div className="flex items-center justify-between mb-3 shrink-0 flex-wrap gap-2">
                  {/* Versions-Navigation */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setVersionIdx((v) => Math.max(0, v - 1))}
                      disabled={versionIdx === 0}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-30 transition-colors"
                      title="Vorherige Version"
                    >
                      <ChevronUpIcon className="w-4 h-4 -rotate-90" />
                    </button>
                    <span className="text-xs font-medium text-gray-600 min-w-20 text-center">
                      Version {versionIdx + 1} / {versions.length}
                    </span>
                    <button
                      onClick={() => setVersionIdx((v) => Math.min(versions.length - 1, v + 1))}
                      disabled={versionIdx === versions.length - 1}
                      className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-30 transition-colors"
                      title="Nächste Version"
                    >
                      <ChevronDownIcon className="w-4 h-4 -rotate-90" />
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={handleCopy}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      <ClipboardDocumentIcon className="w-4 h-4" />
                      {copied ? "Kopiert!" : "Kopieren"}
                    </button>
                    <button
                      onClick={handleDownload}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
                    >
                      <ArrowDownTrayIcon className="w-4 h-4" />
                      Download
                    </button>
                  </div>
                </div>

                {/* Brief-Vorschau im DIN-5008 Layout */}
                <div className="flex-1 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-inner">
                  <div className="max-w-2xl mx-auto p-8 text-sm text-gray-800 leading-relaxed font-sans">
                    {/* Absender */}
                    <div className="text-xs text-gray-500 mb-8 whitespace-pre-line border-b border-gray-100 pb-4">{result.senderBlock}</div>
                    {/* Empfänger */}
                    <div className="text-sm text-gray-800 mb-6 whitespace-pre-line font-medium">{result.recipientBlock}</div>
                    {/* Datum */}
                    <div className="text-right text-sm text-gray-600 mb-6">{result.date}</div>
                    {/* Betreff */}
                    <div className="font-bold text-gray-900 mb-6 text-base">{result.subject}</div>
                    {/* Anrede */}
                    <div className="mb-4">{result.salutation}</div>
                    {/* Brieftext */}
                    <div className="mb-6 whitespace-pre-line leading-7">{result.body}</div>
                    {/* Grußformel */}
                    <div className="whitespace-pre-line text-gray-700">{result.closing}</div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Job-Karte ─────────────────────────────────────────────────────────────────

function JobCard({
  job,
  addedIds,
  onAdd,
  onGenerateLetter,
}: {
  job: JobMatch;
  addedIds: Set<string>;
  onAdd: (job: JobMatch) => void;
  onGenerateLetter: (job: JobMatch) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const added = addedIds.has(job.id);

  const handleAdd = async () => {
    if (added || adding) return;
    setAdding(true);
    await onAdd(job);
    setAdding(false);
  };

  return (
    <div
      className={`bg-white rounded-xl border-2 transition-all shadow-sm hover:shadow-md ${
        job.isHighPriority ? "border-green-200 hover:border-green-300" : "border-gray-200 hover:border-blue-200"
      }`}
    >
      {/* Card Header */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            {/* Match-Score + Badges */}
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <div className={`flex items-center gap-1 font-bold text-sm ${MATCH_COLOR(job.matchScore)}`}>
                {job.matchScore >= 85 ? (
                  <StarSolid className="w-4 h-4" />
                ) : (
                  <StarIcon className="w-4 h-4" />
                )}
                {job.matchScore}% Match
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${WORK_BADGE[job.workType] ?? "bg-gray-100 text-gray-700"}`}>
                {WORK_LABEL[job.workType] ?? job.workType}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-medium">
                {job.jobType}
              </span>
              {job.isHighPriority && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-semibold flex items-center gap-1">
                  <SparklesIcon className="w-3 h-3" /> Top-Match
                </span>
              )}
            </div>

            {/* Titel */}
            <h3 className="font-bold text-gray-900 text-base leading-tight">{job.position}</h3>

            {/* Firma */}
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <BuildingOffice2Icon className="w-4 h-4 text-gray-400 shrink-0" />
              <span className="text-sm text-gray-700 font-medium">{job.company}</span>
              <span className="text-xs text-gray-400">· {job.companySize}</span>
              {job.companyFounded && (
                <span className="text-xs text-gray-400">· gegr. {job.companyFounded}</span>
              )}
            </div>
            {/* Branche + Website-Links — immer sichtbar */}
            {(job.companyIndustry || job.companyWebsite || job.companyCareerUrl) && (
              <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                {job.companyIndustry && (
                  <span className="text-xs text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full border border-violet-100">
                    {job.companyIndustry}
                  </span>
                )}
                {job.companyWebsite && (
                  <a href={job.companyWebsite} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-500 hover:underline flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}>
                    <LinkIcon className="w-3 h-3" /> Website
                  </a>
                )}
                {job.companyCareerUrl && (
                  <a href={job.companyCareerUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-emerald-600 hover:underline flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}>
                    <LinkIcon className="w-3 h-3" /> Karriereseite
                  </a>
                )}
              </div>
            )}

            {/* Ort + Adresse + Gehalt */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-sm text-gray-500">
              <span className="flex items-center gap-1">
                <MapPinIcon className="w-3.5 h-3.5" />
                {job.location}
                {job.country !== "Deutschland" && (
                  <span className="ml-1 text-xs text-blue-600 font-medium">({job.country})</span>
                )}
              </span>
              {job.companyAddress && (
                <span className="text-xs text-gray-400 italic">{job.companyAddress}</span>
              )}
              <span className="flex items-center gap-1">
                <CurrencyEuroIcon className="w-3.5 h-3.5" />
                {job.salaryMin.toLocaleString("de")} – {job.salaryMax.toLocaleString("de")} {job.currency}/Jahr
              </span>
              <span className="text-xs text-gray-400">
                vor {job.postedDaysAgo} {job.postedDaysAgo === 1 ? "Tag" : "Tagen"}
              </span>
              {job.applyUrl && (
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline font-medium"
                  onClick={(e) => e.stopPropagation()}
                >
                  <LinkIcon className="w-3.5 h-3.5 shrink-0" />
                  Zur Stelle →
                </a>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-1.5 shrink-0">
            <button
              onClick={handleAdd}
              disabled={added || adding}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                added
                  ? "bg-green-100 text-green-700 border border-green-300 cursor-default"
                  : adding
                  ? "bg-blue-50 text-blue-400 border border-blue-200 cursor-wait"
                  : "bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
              }`}
            >
              {added ? (
                <>
                  <CheckCircleSolid className="w-3.5 h-3.5" />
                  Angelegt
                </>
              ) : adding ? (
                <>
                  <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                  Anlegen...
                </>
              ) : (
                <>
                  <PlusCircleIcon className="w-3.5 h-3.5" />
                  Bewerben
                </>
              )}
            </button>
            <button
              onClick={() => onGenerateLetter(job)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-all"
            >
              <PencilSquareIcon className="w-3.5 h-3.5" />
              Anschreiben
            </button>
          </div>
        </div>

        {/* Match-Score Bar */}
        <div className="mt-3">
          <div className="w-full bg-gray-100 rounded-full h-1.5">
            <div
              className={`h-1.5 rounded-full transition-all ${MATCH_BG(job.matchScore)}`}
              style={{ width: `${job.matchScore}%` }}
            />
          </div>
        </div>

        {/* Skills */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {job.matchedSkills.slice(0, 5).map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-0.5 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 font-medium"
            >
              <CheckCircleIcon className="w-3 h-3" />
              {skill}
            </span>
          ))}
          {job.missingSkills.slice(0, 3).map((skill) => (
            <span
              key={skill}
              className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200"
            >
              {skill}
            </span>
          ))}
          {job.missingSkills.length > 3 && (
            <span className="text-xs text-gray-400">+{job.missingSkills.length - 3} mehr</span>
          )}
        </div>

        {/* Expand Button */}
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-2.5 flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          {expanded ? <ChevronUpIcon className="w-3.5 h-3.5" /> : <ChevronDownIcon className="w-3.5 h-3.5" />}
          {expanded ? "Weniger" : "Details anzeigen"}
        </button>
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="px-4 pb-4 pt-0 border-t border-gray-100 mt-2 space-y-4">

          {/* Match-Gründe */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Warum passend</p>
            <ul className="space-y-1">
              {job.matchReasons.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-gray-700">
                  <CheckCircleSolid className="w-3.5 h-3.5 text-green-500 shrink-0" />
                  {r}
                </li>
              ))}
            </ul>
          </div>

          {/* Stellenbeschreibung */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Stellenbeschreibung</p>
            <p className="text-sm text-gray-700 leading-relaxed">{job.jobDescription}</p>
          </div>

          {/* Konditionen-Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {job.contractType && (
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-xs text-gray-400 mb-0.5">Vertragsart</p>
                <p className="text-xs font-medium text-gray-800">
                  {job.contractType === "PERMANENT" ? "Festanstellung" : job.contractType === "FREELANCE" ? "Freelance / Selbstständig" : job.contractType === "TEMP" ? "Zeitarbeit / Befristet" : "Praktikum / Werkstudent"}
                </p>
              </div>
            )}
            {job.remotePercent && (
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-xs text-gray-400 mb-0.5">Homeoffice</p>
                <p className="text-xs font-medium text-gray-800">{job.remotePercent}</p>
              </div>
            )}
            {job.teamSize && (
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-xs text-gray-400 mb-0.5">Teamgröße</p>
                <p className="text-xs font-medium text-gray-800">{job.teamSize}</p>
              </div>
            )}
            {job.languageRequirements && (
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-xs text-gray-400 mb-0.5">Sprachen</p>
                <p className="text-xs font-medium text-gray-800">{job.languageRequirements}</p>
              </div>
            )}
          </div>

          {/* Bewerbungsprozess */}
          {job.interviewSteps && (
            <div className="bg-indigo-50 rounded-lg px-3 py-2.5">
              <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wide mb-1">Bewerbungsprozess</p>
              <p className="text-xs text-indigo-800 leading-relaxed">{job.interviewSteps}</p>
            </div>
          )}

          {/* Benefits */}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Benefits</p>
            <div className="flex flex-wrap gap-1.5">
              {job.benefits.map((b) => (
                <span key={b} className="text-xs px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-100">
                  {b}
                </span>
              ))}
            </div>
          </div>

          {/* Unternehmen */}
          <div className="bg-gray-50 rounded-xl p-3 space-y-2.5">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Über {job.company}</p>
            {/* Meta-Info */}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
              {job.companyFounded && (
                <span>Gegründet: <strong className="text-gray-700">{job.companyFounded}</strong></span>
              )}
              {job.companyIndustry && (
                <span>Branche: <strong className="text-gray-700">{job.companyIndustry}</strong></span>
              )}
              <span>Größe: <strong className="text-gray-700">{job.companySize}</strong></span>
            </div>
            {/* Beschreibung */}
            <p className="text-xs text-gray-600 leading-relaxed">{job.companyDescription}</p>
            {/* Unternehmens-Tech-Stack */}
            {job.companyTech && job.companyTech.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Intern verwendete Technologien</p>
                <div className="flex flex-wrap gap-1">
                  {job.companyTech.map((t) => (
                    <span key={t} className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">{t}</span>
                  ))}
                </div>
              </div>
            )}
            {/* Kultur */}
            {job.workCulture && (
              <p className="text-xs text-gray-500 italic">💼 {job.workCulture}</p>
            )}
            {/* Links */}
            <div className="flex flex-wrap gap-2 pt-1">
              {job.companyWebsite && (
                <a href={job.companyWebsite} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-blue-600 hover:underline"
                  onClick={(e) => e.stopPropagation()}>
                  <LinkIcon className="w-3 h-3" /> Website
                </a>
              )}
              {job.companyCareerUrl && (
                <a href={job.companyCareerUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-emerald-600 hover:underline"
                  onClick={(e) => e.stopPropagation()}>
                  <LinkIcon className="w-3 h-3" /> Karriereseite
                </a>
              )}
            </div>
          </div>

          {/* Deadline */}
          {job.applicationDeadline && (
            <div className="flex items-center gap-2 text-xs text-orange-600 bg-orange-50 rounded-lg px-3 py-2">
              <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0" />
              Bewerbungsfrist: {new Date(job.applicationDeadline).toLocaleDateString("de-DE")}
            </div>
          )}

          {/* Unternehmens-/Stellen-Link */}
          {job.applyUrl && (
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <LinkIcon className="w-3.5 h-3.5" />
              Zur Stellenanzeige / Karriereseite →
            </a>
          )}

          {/* Echte Stellenbörsen-Suche */}
          <div>
            <p className="text-xs text-gray-400 mb-1.5">Aktuelle Stellen auf Jobportalen suchen:</p>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: "StepStone",
                  color: "bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100",
                  url: `https://www.stepstone.de/jobs/${encodeURIComponent(job.position)}/in-${encodeURIComponent(job.location.split(/[\s,/]/)[0])}.html`,
                },
                {
                  label: "LinkedIn Jobs",
                  color: "bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100",
                  url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(job.position + " " + job.company)}&location=${encodeURIComponent(job.location.split(/[\s,/]/)[0])}`,
                },
                {
                  label: "Indeed",
                  color: "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100",
                  url: `https://de.indeed.com/jobs?q=${encodeURIComponent(job.position + " " + job.company)}&l=${encodeURIComponent(job.location.split(/[\s,/]/)[0])}`,
                },
                {
                  label: "XING",
                  color: "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100",
                  url: `https://www.xing.com/jobs/search?keywords=${encodeURIComponent(job.position)}&location=${encodeURIComponent(job.location.split(/[\s,/]/)[0])}`,
                },
                ...(job.country === "Österreich" ? [{
                  label: "karriere.at",
                  color: "bg-red-50 text-red-700 border-red-200 hover:bg-red-100",
                  url: `https://www.karriere.at/jobs/${encodeURIComponent(job.position)}/${encodeURIComponent(job.location.split(/[\s,/]/)[0])}`,
                }] : []),
                ...(job.country === "Schweiz" ? [{
                  label: "jobs.ch",
                  color: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
                  url: `https://www.jobs.ch/de/stellen/?term=${encodeURIComponent(job.position)}&location=${encodeURIComponent(job.location.split(/[\s,/]/)[0])}`,
                }] : []),
              ].map((jb) => (
                <a key={jb.label} href={jb.url} target="_blank" rel="noopener noreferrer"
                  className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors ${jb.color}`}
                  onClick={(e) => e.stopPropagation()}>
                  {jb.label} →
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Haupt-Komponente ──────────────────────────────────────────────────────────

export default function JobSearchAgent({ onClose, onApplicationCreated }: Props) {
  // Settings
  const [location, setLocation] = useState("");
  const [workType, setWorkType] = useState<WorkType>("ANY");
  const [salaryMin, setSalaryMin] = useState(60000);
  const [salaryMax, setSalaryMax] = useState(120000);
  const [jobLevel, setJobLevel] = useState<JobLevel>("ANY");
  const [selectedJobTypes, setSelectedJobTypes] = useState<string[]>([]);
  const [techStackInput, setTechStackInput] = useState("");
  const [techStack, setTechStack] = useState<string[]>([]);
  const [searchCountries, setSearchCountries] = useState<string[]>(["Deutschland"]);
  const [selectedRegion, setSelectedRegion] = useState<string>("");

  // State
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobMatch[]>([]);
  const [profileAnalysis, setProfileAnalysis] = useState<ProfileAnalysis | null>(null);
  const [searchedWeb, setSearchedWeb] = useState(false);
  const [dataSource, setDataSource] = useState<string>("");
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>("matchScore");
  const [lastSearched, setLastSearched] = useState<Date | null>(null);

  // Dokumente
  const [documents, setDocuments] = useState<{ id: string; name: string; type: string; fileType: string }[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // URL-Scanner
  const [urlInput, setUrlInput] = useState("");
  const [urlScanning, setUrlScanning] = useState(false);
  const [urlScanError, setUrlScanError] = useState<string | null>(null);
  const [urlScanResult, setUrlScanResult] = useState<import("@/app/api/agents/url-scanner/route").ScanResult | null>(null);

  useEffect(() => {
    fetch("/api/documents")
      .then((r) => r.json())
      .then((d) => setDocuments(Array.isArray(d) ? d : (d.documents ?? [])))
      .catch(() => {});
  }, []);

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setUploadError(null);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase();
      const form = new FormData();
      form.append("file", file);
      form.append("name", file.name);
      // Typ automatisch erkennen
      const type =
        ext === "pdf" && file.name.toLowerCase().includes("lebenslauf") ? "CV"
        : ext === "pdf" && file.name.toLowerCase().includes("anschreiben") ? "COVER_LETTER"
        : file.name.toLowerCase().includes("zeugnis") || file.name.toLowerCase().includes("zertifikat") || file.name.toLowerCase().includes("certificate") ? "CERTIFICATE"
        : "OTHER";
      form.append("type", type);
      const res = await fetch("/api/documents", { method: "POST", body: form });
      if (!res.ok) throw new Error(await res.text());
      const newDoc = await res.json();
      setDocuments((prev) => [newDoc, ...prev]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload fehlgeschlagen");
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDocDelete = async (id: string) => {
    await fetch(`/api/documents/${id}`, { method: "DELETE" }).catch(() => {});
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  };

  // Tech-Stack Tag hinzufügen
  const addTechTag = () => {
    const tag = techStackInput.trim();
    if (tag && !techStack.includes(tag)) {
      setTechStack((prev) => [...prev, tag]);
    }
    setTechStackInput("");
  };

  const toggleCountry = (country: string) => {
    setSearchCountries((prev) => {
      const next = prev.includes(country) ? prev.filter((c) => c !== country) : [...prev, country];
      setSelectedRegion("");
      setLocation("");
      return next;
    });
  };

  // URL-Scanner
  const scanUrl = useCallback(async () => {
    const url = urlInput.trim();
    if (!url) return;
    setUrlScanning(true);
    setUrlScanError(null);
    setUrlScanResult(null);
    try {
      const res = await fetch("/api/agents/url-scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUrlScanError(data.error ?? "Scan fehlgeschlagen");
      } else {
        setUrlScanResult(data);
        // URL-Jobs in Hauptliste umwandeln und einfügen
        if (data.jobs?.length > 0) {
          const converted: JobMatch[] = data.jobs.map((j: import("@/app/api/agents/url-scanner/route").ScannedJob, i: number) => ({
            id: `url_${Date.now()}_${i}`,
            company: data.company ?? new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace("www.", ""),
            companySize: "Unbekannt",
            companyAddress: data.companyAddress ?? "",
            position: j.position,
            location: j.location ?? "Laut Website",
            country: "DACH",
            workType: (j.workType?.toUpperCase().includes("REMOTE") ? "REMOTE" : j.workType?.toUpperCase().includes("HYBRID") ? "HYBRID" : "ONSITE") as "REMOTE" | "HYBRID" | "ONSITE",
            salaryMin: 0,
            salaryMax: 0,
            currency: "EUR",
            matchScore: 75,
            matchReasons: ["Direkt von Unternehmens-Website gescannt", j.department ?? ""].filter(Boolean),
            requiredSkills: [],
            matchedSkills: [],
            missingSkills: [],
            jobType: j.department ?? "Allgemein",
            postedDaysAgo: 0,
            companyDescription: data.companyDescription ?? "",
            jobDescription: j.description ?? "",
            benefits: [],
            applyUrl: j.applyUrl ?? url,
            isHighPriority: false,
          }));
          setJobs((prev) => [...converted, ...prev.filter((j) => !j.id.startsWith("url_"))]);
        }
      }
    } catch {
      setUrlScanError("Verbindungsfehler beim Scannen der URL");
    } finally {
      setUrlScanning(false);
    }
  }, [urlInput]);

  // Suche starten
  const startSearch = useCallback(async () => {
    setSearching(true);
    setError(null);
    try {
      const res = await fetch("/api/agents/job-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location,
          workType,
          salaryMin,
          salaryMax,
          techStack,
          jobLevel,
          jobTypes: selectedJobTypes,
          countries: searchCountries,
        }),
      });
      if (!res.ok) throw new Error(`Fehler ${res.status}`);
      const data = await res.json();
      setJobs(data.jobs ?? []);
      setProfileAnalysis(data.profileAnalysis ?? null);
      setSearchedWeb(data.searchedWeb ?? false);
      setDataSource(data.dataSource ?? "");
      setLastSearched(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unbekannter Fehler");
    } finally {
      setSearching(false);
    }
  }, [location, workType, salaryMin, salaryMax, techStack, jobLevel, selectedJobTypes, searchCountries]);

  // Bewerbung anlegen
  const handleAddApplication = useCallback(async (job: JobMatch) => {
    try {
      const isInland = job.country === "Deutschland";
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: job.company,
          position: job.position,
          location: job.location,
          country: job.country,
          isInland,
          status: "SAVED",
          notes: `KI-Suche: ${job.matchScore}% Match · ${job.jobType} · Gehalt: ${job.salaryMin.toLocaleString("de")}–${job.salaryMax.toLocaleString("de")} ${job.currency}/Jahr\nGefundene Skills: ${job.matchedSkills.join(", ")}`,
          salary: `${job.salaryMin}–${job.salaryMax}`,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setAddedIds((prev) => new Set([...prev, job.id]));
      onApplicationCreated?.();
    } catch (e) {
      alert(`Fehler beim Anlegen: ${e instanceof Error ? e.message : "Unbekannt"}`);
    }
  }, [onApplicationCreated]);

  // Cover-Letter State
  const [coverLetterJob, setCoverLetterJob] = useState<JobMatch | null>(null);

  // Sortierung
  const sortedJobs = [...jobs].sort((a, b) => {
    if (sortKey === "matchScore") return b.matchScore - a.matchScore;
    if (sortKey === "salaryMax") return b.salaryMax - a.salaryMax;
    if (sortKey === "postedDaysAgo") return a.postedDaysAgo - b.postedDaysAgo;
    return 0;
  });

  const highMatches = jobs.filter((j) => j.matchScore >= 85).length;

  return (
    <>
    {coverLetterJob && (
      <CoverLetterModal
        job={coverLetterJob}
        onClose={() => setCoverLetterJob(null)}
        documents={documents}
      />
    )}
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4">
      <div className="bg-gray-50 rounded-2xl shadow-2xl w-full max-w-7xl h-[96vh] flex flex-col overflow-hidden">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="bg-linear-to-r from-violet-700 via-blue-700 to-indigo-700 px-4 sm:px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <CpuChipIcon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                🤖 KI Job-Suche Agent
              </h2>
              <p className="text-xs text-white/70">
                Personalisierte Stellensuche · IT & Tech · DACH-Raum
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {lastSearched && (
              <span className="text-xs text-white/50 hidden sm:block">
                Zuletzt: {lastSearched.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr
              </span>
            )}
            <button
              onClick={onClose}
              className="text-white/80 hover:text-white transition-colors"
            >
              <XMarkIcon className="w-6 h-6" />
            </button>
          </div>
        </div>

        {/* ── Body ───────────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-hidden flex flex-col lg:flex-row min-h-0">

          {/* ── Linke Spalte: Einstellungen ────────────────────────────── */}
          <div className="w-full lg:w-80 xl:w-96 shrink-0 overflow-y-auto border-b lg:border-b-0 lg:border-r border-gray-200 bg-white p-4 space-y-5">

            {/* ── Meine Unterlagen ──────────────────────────────────────── */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-blue-800 text-sm flex items-center gap-2">
                  <DocumentTextIcon className="w-4 h-4" />
                  Meine Unterlagen
                </h3>
                <Link
                  href="/documents"
                  target="_blank"
                  className="text-xs text-blue-600 hover:underline font-medium"
                >
                  Alle verwalten →
                </Link>
              </div>

              {/* Hochgeladene Dokumente */}
              {documents.length === 0 ? (
                <p className="text-xs text-blue-600 mb-3">
                  Noch keine Dokumente hochgeladen. Der Agent nutzt deine Unterlagen für bessere Treffer.
                </p>
              ) : (
                <ul className="space-y-1.5 mb-3">
                  {documents.map((doc) => (
                    <li key={doc.id} className="flex items-center gap-2 text-xs bg-white border border-blue-100 rounded-lg px-2 py-1.5">
                      <span className={`shrink-0 px-1.5 py-0.5 rounded text-white font-bold text-[10px] ${
                        doc.type === "CV" ? "bg-blue-600"
                        : doc.type === "COVER_LETTER" ? "bg-indigo-500"
                        : doc.type === "CERTIFICATE" ? "bg-green-600"
                        : doc.type === "PORTFOLIO" ? "bg-purple-600"
                        : "bg-gray-400"
                      }`}>
                        {doc.type === "CV" ? "CV"
                         : doc.type === "COVER_LETTER" ? "ABS"
                         : doc.type === "CERTIFICATE" ? "ZERT"
                         : doc.type === "PORTFOLIO" ? "PORT"
                         : "DOK"}
                      </span>
                      <span className="flex-1 truncate text-gray-700">{doc.name}</span>
                      <button
                        onClick={() => handleDocDelete(doc.id)}
                        className="text-red-400 hover:text-red-600 shrink-0"
                        title="Löschen"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Upload */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                className="hidden"
                onChange={handleDocUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingDoc}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-60"
              >
                <ArrowUpTrayIcon className="w-3.5 h-3.5" />
                {uploadingDoc ? "Wird hochgeladen…" : "Lebenslauf / Zertifikat hochladen"}
              </button>
              {uploadError && (
                <p className="text-xs text-red-600 mt-1.5">{uploadError}</p>
              )}
              <p className="text-[10px] text-blue-500 mt-2">
                PDF, DOC, DOCX, Bild · Der Agent analysiert deine Unterlagen automatisch bei der nächsten Suche.
              </p>
            </div>

            {/* ── Unternehmens-URL scannen ─────────────────────────────── */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
              <h3 className="font-semibold text-blue-800 text-sm flex items-center gap-2">
                <LinkIcon className="w-4 h-4" />
                Karriereseite scannen
              </h3>
              <p className="text-[11px] text-blue-600 leading-relaxed">
                Gib die URL einer Unternehmens-Karriereseite ein. Der Agent liest die Seite und extrahiert alle offenen Stellen automatisch.
              </p>
              <div className="flex gap-2">
                <input
                  id="url-scanner-input"
                  name="url-scanner-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void scanUrl(); } }}
                  placeholder="https://careers.beispiel.de"
                  className="flex-1 min-w-0 bg-white border border-blue-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-400 text-gray-800 placeholder-gray-400"
                />
                <button
                  onClick={() => void scanUrl()}
                  disabled={urlScanning || !urlInput.trim()}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1"
                >
                  {urlScanning ? (
                    <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MagnifyingGlassIcon className="w-3.5 h-3.5" />
                  )}
                  {urlScanning ? "Scannt…" : "Scan"}
                </button>
              </div>

              {urlScanError && (
                <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{urlScanError}</p>
              )}

              {urlScanResult && (
                <div className="bg-white border border-blue-200 rounded-lg p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-blue-800">{urlScanResult.company}</p>
                  {urlScanResult.companyAddress && (
                    <p className="text-[11px] text-gray-500">{urlScanResult.companyAddress}</p>
                  )}
                  <p className="text-[11px] text-green-700 font-medium">
                    ✓ {urlScanResult.jobs?.length ?? 0} Stellen gefunden — in Ergebnisliste eingefügt
                  </p>
                  {urlScanResult.companyDescription && (
                    <p className="text-[11px] text-gray-600 leading-relaxed">{urlScanResult.companyDescription}</p>
                  )}
                </div>
              )}
            </div>

            {/* Profil-Analyse */}
            {profileAnalysis && (
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-4">
                <h3 className="font-semibold text-violet-800 text-sm flex items-center gap-2 mb-3">
                  <SparklesIcon className="w-4 h-4" />
                  Profil-Analyse
                </h3>
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="text-gray-500 text-xs">Level erkannt:</span>
                    <p className="font-medium text-gray-800">{profileAnalysis.experienceLevel}</p>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs">Erkannte Skills:</span>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {profileAnalysis.detectedSkills.slice(0, 8).map((s) => (
                        <span key={s} className="text-xs px-1.5 py-0.5 bg-violet-100 text-violet-700 rounded font-medium">{s}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs">Stärken:</span>
                    <ul className="mt-1 space-y-0.5">
                      {profileAnalysis.strongAreas.map((a) => (
                        <li key={a} className="text-xs text-gray-700 flex items-center gap-1">
                          <CheckCircleSolid className="w-3 h-3 text-green-500 shrink-0" />{a}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {profileAnalysis.suggestions.length > 0 && (
                    <div className="bg-blue-50 border border-blue-100 rounded-lg p-2">
                      <p className="text-xs font-semibold text-blue-700 mb-1 flex items-center gap-1">
                        <InformationCircleIcon className="w-3.5 h-3.5" /> Empfehlungen
                      </p>
                      {profileAnalysis.suggestions.slice(0, 2).map((s, i) => (
                        <p key={i} className="text-xs text-blue-600">· {s}</p>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-gray-400">
                    {profileAnalysis.documentCount} Dok. · {profileAnalysis.applicationCount} Bewerbungen analysiert
                  </p>
                </div>
              </div>
            )}

            {/* Sucheinstellungen */}
            <div>
              <h3 className="font-semibold text-gray-800 text-sm mb-3 flex items-center gap-2">
                <MagnifyingGlassIcon className="w-4 h-4 text-blue-500" />
                Sucheinstellungen
              </h3>

              <div className="space-y-4">
                {/* Standort */}
                <div>
                  <label htmlFor="search-location" className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Standort / Stadt / Bundesland / Kanton
                  </label>
                  <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                    <MapPinIcon className="w-4 h-4 text-gray-400 shrink-0" />
                    <input
                      id="search-location"
                      name="search-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="z.B. Bayern, Wien, Kanton Zürich, Steiermark…"
                      className="flex-1 bg-transparent text-sm outline-none text-gray-800 placeholder-gray-400"
                    />
                  </div>
                </div>

                {/* Länder */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Länder
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {["Deutschland", "Österreich", "Schweiz"].map((country) => (
                      <button
                        key={country}
                        onClick={() => toggleCountry(country)}
                        className={`flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border font-medium transition-all ${
                          searchCountries.includes(country)
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-600 border-gray-200 hover:border-blue-300"
                        }`}
                      >
                        <GlobeAltIcon className="w-3 h-3" />
                        {country}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Region / Bundesland / Kanton */}
                {searchCountries.length > 0 && (
                  <div>
                    <label htmlFor="search-region" className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                      Bundesland / Kanton
                    </label>
                    <select
                      id="search-region"
                      name="search-region"
                      value={selectedRegion}
                      onChange={(e) => {
                        const region = e.target.value;
                        setSelectedRegion(region);
                        setLocation(region);
                      }}
                      className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-400"
                    >
                      <option value="">— Gesamtes Land (alle Regionen) —</option>
                      {searchCountries.flatMap((country) => {
                        const regions = REGION_OPTIONS[country] ?? [];
                        if (regions.length === 0) return [];
                        const flag = country === "Deutschland" ? "🇩🇪" : country === "Österreich" ? "🇦🇹" : "🇨🇭";
                        return [
                          <option key={`h_${country}`} disabled className="font-bold text-gray-800">
                            {flag} {country}
                          </option>,
                          ...regions.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          )),
                        ];
                      })}
                    </select>
                  </div>
                )}

                {/* Arbeitsmodell */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Arbeitsmodell
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(WORK_TYPE_LABELS) as WorkType[]).map((wt) => (
                      <button
                        key={wt}
                        onClick={() => setWorkType(wt)}
                        className={`text-xs py-2 px-2 rounded-lg border font-medium transition-all ${
                          workType === wt
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white text-gray-600 border-gray-200 hover:border-blue-300"
                        }`}
                      >
                        {WORK_TYPE_LABELS[wt]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Gehalt */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Gehaltsrahmen (€/Jahr)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="search-salary-min" className="text-xs text-gray-400 mb-1 block">Minimum</label>
                      <input
                        id="search-salary-min"
                        name="search-salary-min"
                        type="number"
                        value={salaryMin}
                        onChange={(e) => setSalaryMin(Number(e.target.value))}
                        step={5000}
                        className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-400"
                      />
                    </div>
                    <div>
                      <label htmlFor="search-salary-max" className="text-xs text-gray-400 mb-1 block">Maximum</label>
                      <input
                        id="search-salary-max"
                        name="search-salary-max"
                        type="number"
                        value={salaryMax}
                        onChange={(e) => setSalaryMax(Number(e.target.value))}
                        step={5000}
                        className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Level */}
                <div>
                  <label htmlFor="search-level" className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Erfahrungslevel
                  </label>
                  <select
                    id="search-level"
                    name="search-level"
                    value={jobLevel}
                    onChange={(e) => setJobLevel(e.target.value as JobLevel)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-400"
                  >
                    {(Object.entries(LEVEL_LABELS) as [JobLevel, string][]).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>

                {/* Job-Typen */}
                <div>
                  <label className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Bereiche (mehrere möglich)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {JOB_TYPE_OPTIONS.map((jt) => (
                      <button
                        key={jt}
                        onClick={() =>
                          setSelectedJobTypes((prev) =>
                            prev.includes(jt) ? prev.filter((x) => x !== jt) : [...prev, jt]
                          )
                        }
                        className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-all ${
                          selectedJobTypes.includes(jt)
                            ? "bg-violet-600 text-white border-violet-600"
                            : "bg-white text-gray-600 border-gray-200 hover:border-violet-300"
                        }`}
                      >
                        {jt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tech-Stack */}
                <div>
                  <label htmlFor="search-tech-stack" className="text-xs font-medium text-gray-500 uppercase tracking-wide block mb-1.5">
                    Mein Tech-Stack
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="search-tech-stack"
                      name="search-tech-stack"
                      type="text"
                      value={techStackInput}
                      onChange={(e) => setTechStackInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTechTag(); } }}
                      placeholder="z.B. React, Node.js..."
                      className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-400"
                    />
                    <button
                      onClick={addTechTag}
                      className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-semibold"
                    >
                      +
                    </button>
                  </div>
                  {techStack.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {techStack.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 text-xs px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-full"
                        >
                          {tag}
                          <button
                            onClick={() => setTechStack((prev) => prev.filter((t) => t !== tag))}
                            className="text-blue-400 hover:text-blue-700 leading-none"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Start-Button */}
            <button
              onClick={startSearch}
              disabled={searching}
              className="w-full py-3 bg-linear-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-60 disabled:cursor-wait"
            >
              {searching ? (
                <>
                  <ArrowPathIcon className="w-5 h-5 animate-spin" />
                  Agent sucht im Internet...
                </>
              ) : (
                <>
                  <MagnifyingGlassIcon className="w-5 h-5" />
                  {jobs.length > 0 ? "Erneut suchen" : "🚀 Agent starten"}
                </>
              )}
            </button>

            {error && (
              <div className="flex items-start gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
                {error}
              </div>
            )}

            {/* Hinweis */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
              <p className="text-xs text-blue-700 leading-relaxed">
                <strong>💡 So funktioniert es:</strong> Der KI-Agent analysiert dein Profil, deine hochgeladenen Dokumente (Lebenslauf, Zertifikate) und deine bisherigen Bewerbungen — und findet darauf basierend passende Stellen im DACH-Raum. Mit einem Klick auf „Bewerben" wird die Stelle direkt als Bewerbung in deiner Liste angelegt.
              </p>
            </div>
          </div>

          {/* ── Rechte Spalte: Ergebnisse ──────────────────────────────── */}
          <div className="flex-1 overflow-y-auto p-4">

            {/* Ergebnis-Header */}
            {jobs.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="font-bold text-gray-900 text-base">
                    {jobs.length} Stellen gefunden
                  </h3>
                  {["bundesagentur", "arbeitnow", "adzuna", "jobicy"].includes(dataSource) ? (
                    <span className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded-full font-medium border border-emerald-200">
                      ✅ Echte Stellen · Mehrere Job-Portale (BA, Arbeitnow, Adzuna, Jobicy, Remotive)
                    </span>
                  ) : dataSource === "web_search" ? (
                    <span className="text-xs px-2 py-1 bg-sky-100 text-sky-700 rounded-full font-medium border border-sky-200">
                      🌐 Echte Stellen · Internet-Suche
                    </span>
                  ) : dataSource === "mixed" ? (
                    <span className="text-xs px-2 py-1 bg-emerald-100 text-emerald-700 rounded-full font-medium border border-emerald-200">
                      ✅ Echte Stellen · DACH Job-Portale + KI-ergänzt
                    </span>
                  ) : dataSource === "ai_generated" ? (
                    <span className="text-xs px-2 py-1 bg-amber-50 text-amber-700 rounded-full font-medium border border-amber-200">
                      🤖 KI-generiert · Beispiel-Stellen
                    </span>
                  ) : searchedWeb ? (
                    <span className="text-xs px-2 py-1 bg-sky-100 text-sky-700 rounded-full font-medium border border-sky-200">
                      🌐 Internet durchsucht
                    </span>
                  ) : null}
                  {highMatches > 0 && (
                    <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium flex items-center gap-1">
                      <StarSolid className="w-3 h-3" />
                      {highMatches} Top-Match{highMatches !== 1 ? "es" : ""}
                    </span>
                  )}
                  {addedIds.size > 0 && (
                    <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full font-medium">
                      {addedIds.size} angelegt
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="search-sort" className="text-xs text-gray-500">Sortieren:</label>
                  <select
                    id="search-sort"
                    name="search-sort"
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as SortKey)}
                    className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white outline-none"
                  >
                    <option value="matchScore">Match-Score</option>
                    <option value="salaryMax">Gehalt (hoch)</option>
                    <option value="postedDaysAgo">Neueste zuerst</option>
                  </select>
                </div>
              </div>
            )}

            {/* Ergebnis-Liste */}
            {jobs.length === 0 && !searching && (
              <div className="h-full flex flex-col items-center justify-center text-center py-16 px-8">
                <div className="w-20 h-20 rounded-2xl bg-linear-to-br from-violet-100 to-blue-100 flex items-center justify-center mb-6">
                  <CpuChipIcon className="w-10 h-10 text-violet-500" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">Agent bereit</h3>
                <p className="text-gray-500 text-sm max-w-md leading-relaxed">
                  Konfiguriere deine Suchpräferenzen links und starte den KI-Agenten. Er analysiert dein Profil und sucht auf <strong>6 Job-Portalen</strong> (Bundesagentur, Arbeitnow, Adzuna, Jobicy, Remotive + Web-Suche) nach <strong>50 echten Stellenangeboten</strong> in Deutschland, Österreich und der Schweiz. Du kannst nach Städten, Bundesländern und Kantonen suchen.
                </p>
                <div className="mt-6 grid grid-cols-3 gap-4 text-center w-full max-w-sm">
                  {[
                    { icon: "🎯", label: "Profil-Analyse", sub: "Skills & Erfahrung" },
                    { icon: "🌐", label: "Web-Suche", sub: "Internet-Suche · Echte Treffer" },
                    { icon: "🔗", label: "URL-Scanner", sub: "Karriereseiten direkt lesen" },
                    { icon: "📊", label: "Match-Score", sub: "Passgenaue Vorschläge" },
                  ].map((item) => (
                    <div key={item.label} className="bg-white rounded-xl border border-gray-100 p-3">
                      <p className="text-2xl mb-1">{item.icon}</p>
                      <p className="text-xs font-semibold text-gray-700">{item.label}</p>
                      <p className="text-xs text-gray-400">{item.sub}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {searching && (
              <div className="h-full flex flex-col items-center justify-center text-center py-16">
                <div className="w-16 h-16 rounded-full bg-linear-to-br from-violet-500 to-blue-600 flex items-center justify-center mb-4 animate-pulse">
                  <MagnifyingGlassIcon className="w-8 h-8 text-white" />
                </div>
                <h3 className="text-lg font-bold text-gray-900 mb-2">Agent sucht...</h3>
                <div className="space-y-1 text-sm text-gray-500">
                  <p>🔍 Analysiere dein Benutzerprofil...</p>
                  <p>📄 Lese hochgeladene Dokumente...</p>
                  <p>🏛️ Bundesagentur für Arbeit — aktuelle DE-Stellen abrufen...</p>
                  <p>🌐 Arbeitnow, Jobicy, Remotive — DACH-Stellen suchen...</p>
                  <p>🇦🇹🇨🇭 Adzuna AT/CH — Österreich & Schweiz durchsuchen...</p>
                  <p>🎯 Berechne Match-Scores für bis zu 50 Stellen...</p>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {sortedJobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  addedIds={addedIds}
                  onAdd={handleAddApplication}
                  onGenerateLetter={(j) => setCoverLetterJob(j)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
