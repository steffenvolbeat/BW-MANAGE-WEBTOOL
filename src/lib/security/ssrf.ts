/**
 * SSRF-Schutz – zentrale Hostname-Blockliste.
 *
 * Wird von allen Stellen genutzt, die eine vom Nutzer gelieferte URL abrufen
 * (URL-Scanner, ausgehende Webhooks). Verhindert Zugriffe auf Loopback,
 * private Netze, Link-Local- und Cloud-Metadata-Endpunkte.
 */

/** Prüft, ob ein Hostname auf ein internes/privates Ziel zeigt. */
export function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  return (
    h === "localhost" ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h === "::" ||
    h === "metadata.google.internal" ||
    h.startsWith("127.") ||
    h.startsWith("10.") ||
    h.startsWith("192.168.") ||
    h.startsWith("169.254.") || // AWS/GCP/Azure Metadata-Endpunkt
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) || // Docker 172.16–172.31
    h.endsWith(".internal") ||
    h.endsWith(".local") ||
    h.endsWith(".localhost") ||
    h.startsWith("fd") || // IPv6 Unique-Local (fd00::/8)
    h.startsWith("fc") || // IPv6 Unique-Local (fc00::/7)
    h.startsWith("fe80:") // IPv6 Link-Local
  );
}

export interface UrlValidationResult {
  ok: boolean;
  url?: URL;
  error?: string;
}

/**
 * Validiert eine vom Nutzer gelieferte URL für ausgehende Requests.
 * Erlaubt ausschließlich http/https auf öffentliche Hosts.
 */
export function validateOutboundUrl(raw: string): UrlValidationResult {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "Ungültige URL" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Nur http:// und https:// sind erlaubt" };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: "Interne/private Adressen sind nicht erlaubt" };
  }

  return { ok: true, url: parsed };
}
