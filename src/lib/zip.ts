/**
 * Minimaler ZIP-Writer (ohne externe Abhängigkeiten).
 *
 * Erzeugt ein gültiges ZIP-Archiv nach PKWARE-Spezifikation mit
 * Deflate-Komprimierung (Methode 8). Wird für den DSGVO-Datenexport
 * (Feature 23) genutzt, der mehrere JSON- und CSV-Dateien bündelt.
 *
 * Unterstützt: Dateien < 4 GB (kein ZIP64), UTF-8-Dateinamen.
 */

import { deflateRawSync } from "node:zlib";

export interface ZipEntry {
  /** Pfad im Archiv, z. B. "daten/bewerbungen.csv" */
  name: string;
  content: string | Buffer;
}

// ─── CRC-32 ────────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ─── DOS-Zeitstempel ──────────────────────────────────────────────────────────

function dosDateTime(d: Date): { time: number; date: number } {
  const time =
    (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date =
    ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/**
 * Baut ein ZIP-Archiv aus den übergebenen Einträgen.
 */
export function createZip(entries: ZipEntry[]): Buffer {
  const now = new Date();
  const { time: dosTime, date: dosDate } = dosDateTime(now);

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  let count = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const data =
      typeof entry.content === "string" ? Buffer.from(entry.content, "utf8") : entry.content;

    const crc = crc32(data);
    const compressed = deflateRawSync(data, { level: 9 });

    // Nur komprimiert speichern, wenn es tatsächlich kleiner ist
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;

    // ── Local File Header (30 Byte + Name) ──────────────────────────────────
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // Signatur
    local.writeUInt16LE(20, 4); // Version needed
    local.writeUInt16LE(0x0800, 6); // Flags: UTF-8 Dateiname
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // Extra-Feld-Länge

    localParts.push(local, nameBuf, payload);

    // ── Central Directory Header (46 Byte + Name) ───────────────────────────
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // Signatur
    central.writeUInt16LE(20, 4); // Version made by
    central.writeUInt16LE(20, 6); // Version needed
    central.writeUInt16LE(0x0800, 8); // Flags: UTF-8
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // Extra
    central.writeUInt16LE(0, 32); // Kommentar
    central.writeUInt16LE(0, 34); // Disk-Nummer
    central.writeUInt16LE(0, 36); // Interne Attribute
    central.writeUInt32LE(0, 38); // Externe Attribute
    central.writeUInt32LE(offset, 42); // Offset des Local Headers

    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + payload.length;
    count++;
  }

  const centralDir = Buffer.concat(centralParts);

  // ── End of Central Directory (22 Byte) ────────────────────────────────────
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // Signatur
  eocd.writeUInt16LE(0, 4); // Diese Disk
  eocd.writeUInt16LE(0, 6); // Start-Disk
  eocd.writeUInt16LE(count, 8); // Einträge auf dieser Disk
  eocd.writeUInt16LE(count, 10); // Einträge insgesamt
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // Kommentarlänge

  return Buffer.concat([...localParts, centralDir, eocd]);
}

// ─── CSV-Hilfsfunktion ────────────────────────────────────────────────────────

/**
 * Wandelt eine Objektliste in CSV um (Excel-kompatibel, mit BOM).
 */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "﻿";

  const columns = Array.from(
    rows.reduce<Set<string>>((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set())
  );

  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    let s: string;
    if (value instanceof Date) s = value.toISOString();
    else if (Array.isArray(value)) s = value.join("; ");
    else if (typeof value === "object") s = JSON.stringify(value);
    else s = String(value);
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const head = columns.map(cell).join(";");
  const body = rows.map((r) => columns.map((c) => cell(r[c])).join(";"));

  // BOM, damit Excel UTF-8 korrekt erkennt
  return "﻿" + [head, ...body].join("\r\n") + "\r\n";
}
