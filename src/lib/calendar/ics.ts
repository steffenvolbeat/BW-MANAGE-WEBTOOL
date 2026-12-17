/**
 * FEATURE 8: iCal-/ICS-Export für den Smart-Kalender
 *
 * Erzeugt RFC-5545-konforme .ics-Dateien aus Terminen, Erinnerungen und
 * Interview-Vorbereitungsaufgaben. Damit lassen sich alle Termine in Google
 * Calendar, Outlook, Apple Kalender und Thunderbird abonnieren bzw. importieren.
 */

export interface IcsEvent {
  uid: string;
  title: string;
  description?: string | null;
  location?: string | null;
  start: Date;
  /** Dauer in Minuten (Standard: 60) */
  durationMinutes?: number | null;
  /** Ganztägig – dann wird DATE statt DATE-TIME verwendet */
  allDay?: boolean;
  url?: string | null;
  /** Alarm X Minuten vorher (z. B. 60) */
  alarmMinutesBefore?: number | null;
  category?: string | null;
}

/** RFC 5545: Zeilen auf 75 Oktette falten. */
function fold(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 0) {
    parts.push(" " + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  return parts.join("\r\n");
}

/** RFC 5545: Sonderzeichen in TEXT-Werten maskieren. */
function esc(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function utc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function dateOnly(d: Date): string {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

/**
 * Baut ein vollständiges VCALENDAR-Dokument.
 * @param calendarName Anzeigename im Kalender-Client
 */
export function buildIcs(events: IcsEvent[], calendarName = "BW-Manage"): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BW-Manage//Bewerbungsmanagement//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calendarName)}`,
    "X-WR-TIMEZONE:Europe/Berlin",
    "X-PUBLISHED-TTL:PT1H",
  ];

  const stamp = utc(new Date());

  for (const ev of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${ev.uid}@bw-manage`);
    lines.push(`DTSTAMP:${stamp}`);

    if (ev.allDay) {
      const end = new Date(ev.start);
      end.setUTCDate(end.getUTCDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(ev.start)}`);
      lines.push(`DTEND;VALUE=DATE:${dateOnly(end)}`);
    } else {
      const end = new Date(ev.start.getTime() + (ev.durationMinutes ?? 60) * 60_000);
      lines.push(`DTSTART:${utc(ev.start)}`);
      lines.push(`DTEND:${utc(end)}`);
    }

    lines.push(`SUMMARY:${esc(ev.title)}`);
    if (ev.description) lines.push(`DESCRIPTION:${esc(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${esc(ev.location)}`);
    if (ev.url) lines.push(`URL:${esc(ev.url)}`);
    if (ev.category) lines.push(`CATEGORIES:${esc(ev.category)}`);
    lines.push("STATUS:CONFIRMED");
    lines.push("TRANSP:OPAQUE");

    if (ev.alarmMinutesBefore && ev.alarmMinutesBefore > 0) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${esc(ev.title)}`);
      lines.push(`TRIGGER:-PT${ev.alarmMinutesBefore}M`);
      lines.push("END:VALARM");
    }

    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Kombiniert Datum (DateTime) und Zeit-String ("14:30") zu einem Date.
 * Das Event-Modell speichert `date` und `time` getrennt.
 */
export function combineDateAndTime(date: Date, time?: string | null): Date {
  const out = new Date(date);
  if (time && /^\d{1,2}:\d{2}$/.test(time)) {
    const [h, m] = time.split(":").map(Number);
    out.setHours(h!, m!, 0, 0);
  }
  return out;
}

// ─── Minimaler ICS-Parser (Import) ──────────────────────────────────────────────

export interface ParsedIcsEvent {
  uid?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: Date;
  end?: Date;
}

/** Entfaltet gefaltete Zeilen (Fortsetzungszeilen beginnen mit Space/Tab). */
function unfold(text: string): string[] {
  const raw = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of raw) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else {
      out.push(line);
    }
  }
  return out;
}

function unesc(v: string): string {
  return v
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function parseIcsDate(value: string): Date | undefined {
  // Formate: 20261020T140000Z | 20261020T140000 | 20261020
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return undefined;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return new Date(Number(y), Number(mo) - 1, Number(d));
  return z
    ? new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)))
    : new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
}

/** Liest VEVENTs aus einem ICS-Text. */
export function parseIcs(text: string): ParsedIcsEvent[] {
  const events: ParsedIcsEvent[] = [];
  let current: ParsedIcsEvent | null = null;

  for (const line of unfold(text)) {
    if (line.startsWith("BEGIN:VEVENT")) {
      current = {};
      continue;
    }
    if (line.startsWith("END:VEVENT")) {
      if (current) events.push(current);
      current = null;
      continue;
    }
    if (!current) continue;

    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const rawKey = line.slice(0, sep);
    const value = line.slice(sep + 1);
    const key = rawKey.split(";")[0]!.toUpperCase();

    switch (key) {
      case "UID":
        current.uid = value.trim();
        break;
      case "SUMMARY":
        current.summary = unesc(value);
        break;
      case "DESCRIPTION":
        current.description = unesc(value);
        break;
      case "LOCATION":
        current.location = unesc(value);
        break;
      case "DTSTART":
        current.start = parseIcsDate(value);
        break;
      case "DTEND":
        current.end = parseIcsDate(value);
        break;
    }
  }

  return events.filter((e) => e.start instanceof Date && !isNaN(e.start.getTime()));
}
