# BW-Manage Webtool

Revolutionäres KI-gestütztes Bewerbungsmanagement für IT-Profis im DACH-Raum.

**Live:** https://bw-manage-webtool.vercel.app
**Lokal:** http://localhost:5001

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- **Backend:** Next.js API Routes, Prisma ORM, PostgreSQL (Prisma Postgres Cloud)
- **KI:** Anthropic Claude (Sonnet 4.6 + Haiku 4.5), Web Search Beta
- **Auth:** JWT + MFA (TOTP) + WebAuthn/Passkeys + RBAC
- **Deployment:** Vercel (Auto-Deploy via Git Push), Vercel Blob Store
- **Desktop:** Linux Desktop-App (PWA via Chrome, Autostart-Script)

## Features (68 Seiten, 113 API-Routes)

### Bewerbungsmanagement
- Bewerbungsübersicht mit Filter, Suche, Heatmap & Netzwerk-Graph
- Kanban-Board mit Drag & Drop + Automatisierungen
- Duplikat-Erkennung & Merge (Jaro-Winkler + TF-IDF Fuzzy-Matching)
- Application-Timeline mit Kommentaren, Pins, Sharing & CSV-Export
- Follow-up Tracking mit KI-generiertem Textvorschlag

### KI Job-Such-Agent (6 Quellen)
- **Bundesagentur für Arbeit API** — offizielle DE-Stellen
- **Arbeitnow API** — kostenlose DACH IT-Jobs (2 Seiten)
- **Remotive API** — Remote DACH-Jobs
- **Jobicy API** — DE/AT/CH per Geo-Filter
- **Adzuna API** — explizit DE/AT/CH (mit Key)
- **Claude Web Search** — Echtzeit-Internetsuche
- **Bundesland/Kanton-Suche:** 16 DE-Bundesländer, 9 AT-Bundesländer, 26 CH-Kantone
- **Garantiert 50 Stellen** pro Suche

### KI-Module
- **AI-Bewerbungscoach** — Profil-Analyse & Verbesserungsvorschläge
- **3D AI-Avatar Bot** — Chat mit sprechendem 3D-Avatar (Three.js + TTS)
- **Interview-Simulator** — KI-gesteuertes Übungsgespräch
- **Video-Coach** — Tipps für Video-Interviews
- **CV-Parser** — PDF hochladen → Felder automatisch ausfüllen
- **Anschreiben-Generator** — KI-Entwurf mit 100+ Templates
- **Bias-Detektor** — Erkennt Diskriminierung in Stellenanzeigen
- **Fraud-Detektor** — Erkennt betrügerische Jobangebote
- **Absagen-Analyse** — KI analysiert Ablehnungsgründe
- **Gehaltsverhandlungs-Coach** — Vorbereitung auf Verhandlungen
- **Vertragsanalyse** — KI prüft Arbeitsverträge
- **Career Twin** — Digitaler Karriere-Zwilling
- **JobCoach** — Permanenter KI-Assistent (Sidebar-Drawer)
- **URL-Scanner** — Karriereseiten analysieren mit SSRF-Schutz

### Dokumente & Lebenslauf
- Dokumentenverwaltung mit Upload, Tags, Ordnerstruktur
- **100+ CV-Templates** (Amber, Arctic, Atomic, Aurora, Bamboo, Bauhaus, ...)
- **100+ Anschreiben-Templates** (passend zu jedem CV-Design)
- Lebenslauf-Editor mit Live-Preview & Print-Skalierung
- Gemeinsame A4-Druckvorschau für Lebenslauf und Anschreiben: automatische Ein-Seiten-Anpassung, mehrseitige Ausgabe, individuelle Seitenränder, Größe, Ausrichtung und Graustufen. Öffnen über „Drucken“ oder Strg/Cmd+P; anschließend Drucker oder „Als PDF speichern“ wählen.
- Übersichtliche Arbeitsbereiche im Dashboard und in der Sidebar mit Themen-Gruppen, Schnellzugriffen und Suche.

### Browser-Extension (Chrome/Firefox)
- **Manifest V3** — läuft in Chrome, Firefox, Edge, Brave, Opera
- **1-Klick-Import** — Stelle auf jeder Website speichern, Felder automatisch ausfüllen
- **10+ Plattform-Extraktoren** — LinkedIn, Indeed, StepStone, XING, Monster, Glassdoor, Arbeitsagentur, karriere.at, jobs.ch + JSON-LD + generischer Fallback
- **Bearer-Token-Auth** — sicherer API-Token, kein Cookie erforderlich
- **Direkt downloadbar** — alle Extension-Dateien unter `/extension/`, fertige PNG-Icons enthalten
- **Extension-Manager-Page** — Token generieren/widerrufen, Verbindung testen, Import-Historie

### LinkedIn / XING Profile Sync
- **LinkedIn Daten-Export Import** — CSV-Dateien (Profile, Positions, Education, Skills, Connections, SavedJobs) parsen
- **XING JSON Import** — XING-Export direkt importieren
- **Bulk Kontakt-Import** — bis zu 200 LinkedIn-Connections mit einem Klick in Kontakte importieren
- **Saved Jobs Import** — LinkedIn Saved Jobs als Bewerbungen speichern
- **KI-Profilanalyse** — Claude analysiert Profil: Score (1-100), Stärken, Schwächen, Quick Wins, optimierte Headline
- **Profil-URL Verknüpfung** — LinkedIn + XING URLs hinterlegen und direkt öffnen

### Kontakte & Networking
- Kontaktverwaltung (Recruiter, Ansprechpartner, Business-Kontakte)
- Duplikat-Erkennung & Merge für Kontakte
- Peer-Review System für Dokumente
- Mentoring-Plattform

### Kalender & Termine
- Intelligenter Kalender mit Event-Management
- **iCal-Export (RFC 5545)** — Termine, Meetings, Erinnerungen & Interview-Aufgaben als `.ics` für Google Calendar, Outlook und Apple Kalender (inkl. VALARM-Erinnerungen)
- Meeting-Management (Zoom, Teams, Loom Integration)
- Erinnerungen mit KI-Priorisierung

### Interview-Vorbereitungs-Timeline
- **Automatische Rückwärtsplanung** je Interview-Termin: D-7 Recherche, D-3 STAR-Storys & Rückfragen, D-1 Test-Call & Unterlagen, D-0 Checkliste
- 15 Aufgaben pro Interview inkl. typspezifischer Zusätze (Telefon / Video / Vor-Ort)
- Fortschrittsanzeige je Interview, Überfällig-Markierung, Export der Aufgaben als iCal

### Webhooks (Zapier / n8n / Make / Slack)
- **10 Ereignisse** — Bewerbung erstellt, Statuswechsel, Angebot erhalten, Absage, Interview terminiert, Termin angelegt, Erinnerung fällig, Follow-up, Kontakt, Dokument
- **HMAC-SHA256-Signatur** im Header `X-BWManage-Signature` + Zeitstempel gegen Replay-Angriffe
- **Zustellprotokoll** mit Statuscode, Dauer und Fehlermeldung je Versuch
- Testaufruf per Klick, 8s-Timeout, SSRF-Blockliste, Auto-Deaktivierung nach 10 Fehlschlägen

### Datenschutz & Audit (DSGVO)
- **Datenschutz-Center** (`/privacy`) — alle Betroffenenrechte an einer Stelle
- **Datenexport** (Art. 15 & 20) als ZIP mit `alle-daten.json`, CSV-Dateien pro Datensatztyp und README; alternativ reines JSON
- **Persönliches Aktionsprotokoll** (Art. 30) mit Zeitpunkt, IP-Adresse und Gerät — erkennt unbefugte Zugriffe
- **Kontolöschung** (Art. 17) — Anonymisierung oder endgültige Löschung, mit E-Mail-Bestätigung und Schutz des letzten Admins
- **Admin-Audit-Log** (`/admin/audit`) — instanzweites Protokoll mit Filter nach Kategorie, Aktion und Freitextsuche

### Analytics & Gamification
- Reports-Dashboard mit KPIs und Charts
- Gamification (XP, Achievements, Badges)
- Stimmungs-Tracker (Mood Tracking)
- Netzwerk-Analyse & Visualisierung

### Admin & Sicherheit
- Admin-Panel mit Benutzerverwaltung, Logs, Security-Settings
- RBAC: USER, ADMIN, MANAGER, VERMITTLER Rollen
- Rate-Limiting auf allen kritischen Endpoints (Sliding-Window + Account-Lockout)
- Field-Whitelisting gegen IDOR-Angriffe
- bcrypt Timing-Attack-Schutz (Dummy-Vergleich gegen E-Mail-Enumeration)
- Zentrale SSRF-Blocklist (`lib/security/ssrf.ts`) für URL-Scanner und Webhooks
- Content-Security-Policy, Permissions-Policy und Security-Header im Proxy
- Audit-Log über alle sicherheitsrelevanten Aktionen

### Portfolio & Classroom
- Portfolio-Profil-Manager mit öffentlichem Link
- DCI Classroom Integration
- Visitenkarten-Scanner (OCR)

### PWA / Desktop-App
- **Installierbar** als App (Chrome/Edge/Brave) mit eigenem Fenster und Startbildschirm-Icon
- **Offline-Modus** — Service Worker mit Cache-First für Assets, Network-First für Seiten, Offline-Seite als Fallback
- **Background Sync** — Schreibzugriffe werden offline in IndexedDB gepuffert und bei Verbindung nachgeholt
- **Update-Hinweis** und Offline-Banner direkt in der App
- Biometrische Anmeldung via WebAuthn/Passkeys

> **Hinweis:** Experimentelle Konzepte (quantenresistente Krypto, Self-Sovereign Identity,
> Federated Learning, IPFS-Speicher) stehen in der Roadmap unter `/admin/coming-soon`
> als *geplant* — sie sind noch nicht implementiert.

## Architektur

```
src/
├── proxy.ts              # Route-Schutz (JWT) + Security-Header (CSP etc.)
├── app/                  # 68 Next.js Pages (App Router)
│   ├── api/              # 113 API-Routes
│   ├── admin/            # Admin-Panel, Logs, Audit-Log, Users, Roadmap
│   ├── ai/               # KI-Module (Avatar, Coach, Scanner, etc.)
│   ├── agents/           # Job-Hunter, Chat Agent
│   ├── privacy/          # DSGVO-Center (Export, Audit, Löschung)
│   ├── webhooks/         # Webhook-Verwaltung
│   ├── interview-prep/   # Interview-Vorbereitungs-Timeline
│   ├── offline/          # PWA-Offline-Fallback
│   └── auth/             # Login, Register
├── components/           # 225 React-Komponenten
│   ├── cv-templates/     # 100+ CV & Cover Letter Templates
│   ├── ai/               # Avatar, JobCoach, ResumeParser
│   ├── pwa/              # PwaProvider (Service Worker, Install-Prompt)
│   ├── layout/           # Header, Sidebar, MainLayout
│   └── applications/     # JobSearchAgent, NetworkGraph
├── lib/                  # Services, Utils, Security
│   ├── security/         # guard.ts, rateLimit.ts, scope.ts, audit.ts, ssrf.ts
│   ├── webhooks/         # dispatch.ts (HMAC-Signatur, Zustellprotokoll)
│   ├── calendar/         # ics.ts (iCal-Export & -Import)
│   ├── ai/               # coach.ts, interviewSimulator.ts
│   ├── auth/             # jwt.ts, mfa.ts, webauthn.ts
│   ├── interviewPrep.ts  # Aufgaben-Vorlagen & Rückwärtsplanung
│   └── zip.ts            # ZIP-Writer + CSV-Export (ohne Abhängigkeiten)
└── prisma/               # 38 Datenbank-Models, 27 Migrationen
```

### Neue Datenmodelle

| Model | Zweck |
| ----- | ----- |
| `AuditLog` | Unveränderliches Aktionsprotokoll (DSGVO Art. 30) |
| `Webhook` | Ausgehende Webhooks inkl. Secret und abonnierten Ereignissen |
| `WebhookDelivery` | Zustellprotokoll je Auslösung (Status, Dauer, Fehler) |
| `InterviewPrepTask` | Vorbereitungsaufgaben mit D-Offset und Fälligkeit |

## Datenbank

Cloud PostgreSQL (Prisma Postgres) — gleiche DB für Local + Vercel.
Daten werden automatisch synchronisiert.

## Development

```bash
# Starten (Port 5001)
npm run dev -- --port 5001

# Oder via Desktop-App (Linux)
./start-app.sh

# TypeScript prüfen
npx tsc --noEmit

# A4-Geometrie und sichere Seitenumbrüche prüfen
npm run test:print

# Prisma Migrationen
npx prisma migrate deploy
npx prisma generate

# Git Push → Auto-Deploy auf Vercel
git push origin main
```

## Env-Variablen

| Variable | Beschreibung | Pflicht |
|----------|-------------|---------|
| `DATABASE_URL` | Prisma Postgres Connection String | Ja |
| `JWT_SECRET` | JWT Signing Secret | Ja |
| `ANTHROPIC_API_KEY` | Claude AI API Key | Ja (für KI) |
| `ADZUNA_APP_ID` + `ADZUNA_APP_KEY` | Adzuna Job-API (AT/CH/DE) | Optional |
| `BRAVE_SEARCH_API_KEY` | Brave Web Search | Optional |
| `BA_CLIENT_ID` + `BA_CLIENT_SECRET` | Bundesagentur OAuth | Optional |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob Store | Ja (Deployment) |
