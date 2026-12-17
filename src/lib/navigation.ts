import type { ComponentType, SVGProps } from "react";
import {
  HomeIcon,
  BriefcaseIcon,
  CalendarIcon,
  DocumentTextIcon,
  ChartBarIcon,
  GlobeAltIcon,
  VideoCameraIcon,
  DocumentPlusIcon,
  ShieldCheckIcon,
  CpuChipIcon,
  FolderOpenIcon,
  BoltIcon,
  PencilSquareIcon,
  BellAlertIcon,
  SparklesIcon,
  UsersIcon,
  PresentationChartLineIcon,
  DocumentMagnifyingGlassIcon,
  TrophyIcon,
  FaceSmileIcon,
  CurrencyEuroIcon,
  UserGroupIcon,
  GlobeEuropeAfricaIcon,
  ClockIcon,
  VideoCameraIcon as VideoIcon,
  QrCodeIcon,
  ArrowTrendingUpIcon,
  ExclamationTriangleIcon,
  AcademicCapIcon,
  RocketLaunchIcon,
  SignalIcon,
  ChartBarSquareIcon,
  LanguageIcon,
  EnvelopeOpenIcon,
  MicrophoneIcon,
  SpeakerWaveIcon,
  LinkIcon,
  ArrowPathIcon,
  PuzzlePieceIcon,
  ClipboardDocumentListIcon,
  ChatBubbleBottomCenterTextIcon,
} from "@heroicons/react/24/outline";

export interface NavigationItem {
  name: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  description: string;
  badge?: string;
  restricted?: boolean;
  adminOnly?: boolean;
  /** Nur für MANAGER und VERMITTLER sichtbar */
  observerOnly?: boolean;
}

export const navigation: NavigationItem[] = [
  {
    name: "Dashboard",
    href: "/dashboard",
    icon: HomeIcon,
    description: "Übersicht und Statistiken",
  },
  {
    name: "Bewerbungen",
    href: "/applications",
    icon: BriefcaseIcon,
    description: "Alle Bewerbungen verwalten",
  },
  {
    name: "Heatmap & Graph",
    href: "/applications/heatmap",
    icon: PresentationChartLineIcon,
    description: "Aktivität, Standorte & Netzwerk-Graph",
    badge: "NEU",
  },
  {
    name: "Kalender",
    href: "/calendar",
    icon: CalendarIcon,
    description: "Termine und Erinnerungen",
  },
  {
    name: "Dokumente",
    href: "/documents",
    icon: DocumentTextIcon,
    description: "Lebenslauf und Anschreiben",
  },
  {
    name: "Kontakte",
    href: "/contacts",
    icon: UsersIcon,
    description: "Recruiter und berufliche Kontakte verwalten",
  },
  {
    name: "Aktivitäten",
    href: "/activities",
    icon: ChartBarIcon,
    description: "Aktivitäten und Übersichten",
  },
  {
    name: "Web-Anbindungen",
    href: "/integrations/job-portals",
    icon: GlobeAltIcon,
    description: "Job-Portal Integrationen",
  },
  {
    name: "Job-Match-KI",
    href: "/ml/job-match",
    icon: CpuChipIcon,
    description: "KI-gestützte Job-Empfehlungen",
  },
  {
    name: "Meetings",
    href: "/meetings",
    icon: VideoCameraIcon,
    description: "Video-Calls und Termine",
  },
  {
    name: "Notizen",
    href: "/notes",
    icon: DocumentPlusIcon,
    description: "Persönliche Notizen",
  },
  {
    name: "JobCoach AI",
    href: "/ai/jobcoach",
    icon: SparklesIcon,
    description: "Persönlicher KI-Bewerbungsassistent",
    badge: "KI",
  },
  {
    name: "AVA Studio",
    href: "/ai/avatar",
    icon: CpuChipIcon,
    description: "Persönlicher KI-Coach mit animierter Figur, Gestik und lokaler Sprachausgabe",
    badge: "3D",
  },
  {
    name: "CV Scanner",
    href: "/ai/resume-parser",
    icon: DocumentMagnifyingGlassIcon,
    description: "PDF-CV scannen, Skills extrahieren & Gap-Analyse",
    badge: "KI",
  },
  {
    name: "KI-Interview",
    href: "/ai/interview-simulator",
    icon: VideoCameraIcon,
    description: "Interview-Training mit KI",
    badge: "NEU",
  },
  {
    name: "Vertrag-Analyse",
    href: "/legal/contract-analyzer",
    icon: DocumentTextIcon,
    description: "KI-Vertragsanalyse (lokal)",
    badge: "LEGAL",
  },
  {
    name: "Autonomer Agent",
    href: "/agents",
    icon: CpuChipIcon,
    description: "KI-Agent mit Human-in-the-Loop Genehmigung",
    badge: "AGENT",
  },
  {
    name: "Kanban-Board",
    href: "/kanban",
    icon: BriefcaseIcon,
    description: "Bewerbungen als Kanban-Board",
  },
  {
    name: "Kanban-Automationen",
    href: "/kanban/automations",
    icon: BoltIcon,
    description: "Automatisierungsregeln erstellen",
    badge: "AUTO",
  },
  {
    name: "Lebenslauf-Template",
    href: "/lebenslauf",
    icon: DocumentMagnifyingGlassIcon,
    description: "Lebenslauf gestalten, bearbeiten und drucken",
    badge: "NEU",
  },
  {
    name: "Anschreiben-Studio",
    href: "/anschreiben",
    icon: PencilSquareIcon,
    description: "DIN-5008 & Novoresume-Template",
    badge: "NEU",
  },
  {
    name: "DCI Classroom",
    href: "/classroom",
    icon: AcademicCapIcon,
    description: "12-Wochen ISP-Bewerbungsprogramm",
    badge: "NEU",
  },
  {
    name: "Datei-Browser",
    href: "/files",
    icon: FolderOpenIcon,
    description: "Hierarchische Ordnerstruktur",
  },
  {
    name: "Erinnerungen",
    href: "/reminders",
    icon: BellAlertIcon,
    description: "Erinnerungen und Aufgaben verwalten",
  },
  {
    name: "Gamification",
    href: "/gamification",
    icon: TrophyIcon,
    description: "Achievements, XP & Karriere-Level",
    badge: "NEU",
  },
  {
    name: "Stimmungs-Barometer",
    href: "/mood",
    icon: FaceSmileIcon,
    description: "Burnout-Früherkennung & Mood-Tracker",
    badge: "NEU",
  },
  {
    name: "Gehalts-Coach",
    href: "/salary-negotiation",
    icon: CurrencyEuroIcon,
    description: "KI-Gehaltsverhandlungs-Strategie",
    badge: "KI",
  },
  {
    name: "Bewerbungs-Autopilot",
    href: "/autopilot",
    icon: RocketLaunchIcon,
    description: "Anschreiben und Bewerbungen vorbereiten",
    badge: "KI",
  },
  {
    name: "Gehaltsradar",
    href: "/salary-radar",
    icon: SignalIcon,
    description: "Gehaltsrahmen für Position und Stadt einschätzen",
    badge: "KI",
  },
  {
    name: "Bewerbungs-Cockpit",
    href: "/cockpit",
    icon: ChartBarSquareIcon,
    description: "Prognose-KI & Conversion-Funnel",
    badge: "KI",
  },
  {
    name: "Multi-Sprachen",
    href: "/translate",
    icon: LanguageIcon,
    description: "CV & Anschreiben übersetzen + kulturell anpassen",
    badge: "KI",
  },
  {
    name: "E-Mail-Tracker",
    href: "/email-tracker",
    icon: EnvelopeOpenIcon,
    description: "E-Mails analysieren & Status auto-aktualisieren",
    badge: "KI",
  },
  {
    name: "Interview-Recorder",
    href: "/interview-recorder",
    icon: MicrophoneIcon,
    description: "Interview aufnehmen & KI-Analyse",
    badge: "KI",
  },
  {
    name: "Netzwerk-KI",
    href: "/network-ai",
    icon: LinkIcon,
    description: "KI-Kontaktempfehlungen & Nachrichten-Generator",
    badge: "KI",
  },
  {
    name: "Voice-Modus",
    href: "/voice",
    icon: SpeakerWaveIcon,
    description: "App per Sprache steuern",
    badge: "NEU",
  },
  {
    name: "LinkedIn / XING Sync",
    href: "/linkedin-sync",
    icon: ArrowPathIcon,
    description: "Profildaten & Jobs importieren, KI-Analyse",
    badge: "NEU",
  },
  {
    name: "Browser-Extension",
    href: "/browser-extension",
    icon: PuzzlePieceIcon,
    description: "Stelle auf beliebiger Website mit 1 Klick speichern",
    badge: "NEU",
  },
  {
    name: "Mentoring",
    href: "/mentoring",
    icon: UserGroupIcon,
    description: "Mentor-Marktplatz & Sessions",
    badge: "NEU",
  },
  {
    name: "Peer-Review",
    href: "/peer-reviews",
    icon: UsersIcon,
    description: "Anonymes Feedback vom Community",
    badge: "NEU",
  },
  {
    name: "Portfolio-Generator",
    href: "/portfolio",
    icon: GlobeEuropeAfricaIcon,
    description: "Öffentliche Karriere-Portfolio-Website",
    badge: "NEU",
  },
  {
    name: "Follow-up Timeline",
    href: "/follow-ups",
    icon: ClockIcon,
    description: "KI-Smart-Nachfass-Erinnerungen",
    badge: "KI",
  },
  {
    name: "Career Twin",
    href: "/career/twin",
    icon: CpuChipIcon,
    description: "Digitaler KI-Karriere-Zwilling",
    badge: "KI",
  },
  {
    name: "Video-Coach",
    href: "/ai/video-coach",
    icon: VideoIcon,
    description: "Körpersprache & Interview-Analyse",
    badge: "KI",
  },
  {
    name: "Visitenkarten-Scanner",
    href: "/ai/card-scanner",
    icon: QrCodeIcon,
    description: "AR-Scan & KI-Kontaktextraktion",
    badge: "KI",
  },
  {
    name: "Bias-Detektor",
    href: "/ai/bias-detector",
    icon: ExclamationTriangleIcon,
    description: "Bias-Erkennung in Stellenanzeigen",
    badge: "KI",
  },
  {
    name: "Fraud-Detektor",
    href: "/ai/fraud-detector",
    icon: ShieldCheckIcon,
    description: "Fake-Anzeigen-Erkennung",
    badge: "KI",
  },
  {
    name: "Absagen-Analyse",
    href: "/ai/rejection-analysis",
    icon: ArrowTrendingUpIcon,
    description: "Predictive Rejection Insights",
    badge: "KI",
  },
  {
    name: "Anomalie-Detection",
    href: "/admin/security",
    icon: ShieldCheckIcon,
    description: "Insider-Threat Detection",
    restricted: true,
    adminOnly: true,
  },
  {
    name: "Interview-Vorbereitung",
    href: "/interview-prep",
    icon: ClockIcon,
    description: "D-7 / D-3 / D-1 / D-0 Checkliste",
    badge: "NEU",
  },
  {
    name: "Ton-Analyse",
    href: "/ai/tone",
    icon: ChatBubbleBottomCenterTextIcon,
    description: "Anschreiben Satz für Satz prüfen – lokal",
    badge: "NEU",
  },
  {
    name: "Edge AI (Browser)",
    href: "/ai/edge",
    icon: CpuChipIcon,
    description: "Entitäten, Klassifikation & Embeddings on-device",
    badge: "NEU",
  },
  {
    name: "Webhooks",
    href: "/webhooks",
    icon: BoltIcon,
    description: "Zapier, n8n, Make & Slack verbinden",
    badge: "NEU",
  },
  {
    name: "Datenschutz-Center",
    href: "/privacy",
    icon: ShieldCheckIcon,
    description: "Datenexport, Audit-Log, Kontolöschung",
    badge: "DSGVO",
  },
  {
    name: "Berichte & Analytics",
    href: "/reports",
    icon: ChartBarSquareIcon,
    description: "KPI-Dashboard und Auswertungen",
  },
  {
    name: "Meine Teilnehmer",
    href: "/observer/targets",
    icon: UsersIcon,
    description: "Zugewiesene Teilnehmer einsehen",
    observerOnly: true,
  },
  {
    name: "Benutzerverwaltung",
    href: "/admin/users",
    icon: UsersIcon,
    description: "Rollen & Berechtigungen verwalten",
    adminOnly: true,
  },
  {
    name: "Lesezugriff verwalten",
    href: "/admin/view-access",
    icon: ShieldCheckIcon,
    description: "MANAGER / VERMITTLER Zugriffsrechte",
    adminOnly: true,
  },
  {
    name: "Audit-Log",
    href: "/admin/audit",
    icon: ClipboardDocumentListIcon,
    description: "Instanzweites Aktionsprotokoll",
    badge: "DSGVO",
    adminOnly: true,
  },
  {
    name: "Roadmap",
    href: "/admin/coming-soon",
    icon: SparklesIcon,
    description: "Features & Entwicklungs-Roadmap",
    badge: "NEU",
    adminOnly: true,
  },
];

export const quickAccessHrefs = ["/dashboard", "/applications", "/calendar"];

export const navigationGroups = [
  {
    id: "applications",
    name: "Bewerbungen & Jobs",
    hrefs: ["/kanban", "/autopilot", "/follow-ups", "/email-tracker", "/applications/heatmap", "/integrations/job-portals", "/ml/job-match", "/kanban/automations"],
  },
  {
    id: "documents",
    name: "Unterlagen & Vorlagen",
    hrefs: ["/anschreiben", "/lebenslauf", "/documents", "/files", "/ai/resume-parser", "/ai/tone", "/translate", "/portfolio", "/peer-reviews"],
  },
  {
    id: "interviews",
    name: "Termine & Interviews",
    hrefs: ["/meetings", "/interview-prep", "/ai/interview-simulator", "/interview-recorder", "/ai/video-coach", "/reminders"],
  },
  {
    id: "network",
    name: "Kontakte & Netzwerk",
    hrefs: ["/contacts", "/network-ai", "/linkedin-sync", "/ai/card-scanner", "/mentoring"],
  },
  {
    id: "career",
    name: "KI & Karriere",
    hrefs: ["/ai/jobcoach", "/ai/avatar", "/agents", "/career/twin", "/salary-radar", "/salary-negotiation", "/voice", "/ai/edge"],
  },
  {
    id: "progress",
    name: "Fortschritt & Lernen",
    hrefs: ["/cockpit", "/reports", "/activities", "/notes", "/classroom", "/gamification", "/mood", "/ai/rejection-analysis"],
  },
  {
    id: "settings",
    name: "Sicherheit & Verbindungen",
    hrefs: ["/privacy", "/legal/contract-analyzer", "/ai/bias-detector", "/ai/fraud-detector", "/browser-extension", "/webhooks"],
  },
  {
    id: "administration",
    name: "Verwaltung",
    hrefs: ["/observer/targets", "/admin/users", "/admin/view-access", "/admin/security", "/admin/audit", "/admin/coming-soon"],
  },
];

export function normalizeNavigationSearch(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("de-DE");
}

/** Applies the same role and participant visibility in every navigation surface. */
export function getVisibleNavigation(role?: string, viewAs?: string | null): NavigationItem[] {
  if (!role) return [];
  const readOnly = role === "MANAGER" || role === "VERMITTLER";
  return navigation.filter((item) => {
    if (item.adminOnly && role !== "ADMIN") return false;
    if (item.observerOnly && !readOnly) return false;
    return !(readOnly && !viewAs && !item.observerOnly);
  });
}

export function navigationHref(item: NavigationItem, role?: string, viewAs?: string | null): string {
  const readOnly = role === "MANAGER" || role === "VERMITTLER";
  return readOnly && viewAs && !item.observerOnly
    ? `${item.href}?${new URLSearchParams({ viewAs })}`
    : item.href;
}

export const navigationGroupDescriptions: Record<string, string> = {
  applications: "Stellen finden, Bewerbungen organisieren und nachfassen",
  documents: "Anschreiben, Lebenslauf und Bewerbungsunterlagen gestalten",
  interviews: "Gespräche planen, vorbereiten und trainieren",
  network: "Kontakte pflegen und dein berufliches Netzwerk ausbauen",
  career: "KI-Unterstützung für deine nächsten Karriereschritte",
  progress: "Fortschritt auswerten, lernen und Notizen sammeln",
  settings: "Datenschutz, Prüfwerkzeuge und Verbindungen verwalten",
  administration: "Benutzer, Zugriffsrechte und Systemeinstellungen",
};
