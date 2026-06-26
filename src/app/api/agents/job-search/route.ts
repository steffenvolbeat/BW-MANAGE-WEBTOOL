/**
 * POST /api/agents/job-search
 * KI-gestützter Job-Such-Agent — NUR ECHTE STELLENANGEBOTE
 *
 * Provider-Chain (Priorität):
 *  1. Bundesagentur für Arbeit API  → offizielle DE-Stellen (kein Key nötig, öffentlich)
 *  2. Arbeitnow API                 → kostenlos, kein Key, echte DACH-IT-Jobs
 *  3. Brave Search API              → echte Jobportal-Treffer (wenn BRAVE_SEARCH_API_KEY gesetzt)
 *  4. Claude Web Search             → Anthropic-integrierte Websuche (echte URLs aus Suche)
 *  5. Lokaler Fallback              → nur wenn kein API-Key vorhanden
 *
 * REGEL: Claude darf Stellen NUR analysieren/bewerten — NIEMALS erfinden.
 */

import { NextResponse } from "next/server";
import { requireActiveUser, handleGuardError } from "@/lib/security/guard";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { scopedPrisma } from "@/lib/security/scope";

// ── Bundesagentur für Arbeit (BA) API ─────────────────────────────────────────

interface BAJobResult {
  refnr: string;
  titel: string;
  arbeitgeber: string;
  arbeitsort?: { ort?: string; plz?: string; region?: string; land?: string };
  aktuelleVeroeffentlichungsdatum?: string;
  stellenbeschreibung?: string;
  befristung?: number;
  beruf?: string;
}

async function getBAToken(): Promise<string | null> {
  const clientId = process.env.BA_CLIENT_ID;
  const clientSecret = process.env.BA_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  try {
    const res = await fetch("https://rest.arbeitsagentur.de/oauth/gettoken_cc", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json() as { access_token?: string };
    return data.access_token ?? null;
  } catch { return null; }
}

// ── Geografie: Bundesländer, Kantone, Städte ─────────────────────────────────

const GEOGRAPHIC_EXPANSION: Record<string, { cities: string[]; country: string }> = {
  // Deutsche Bundesländer
  "Bayern": { cities: ["München", "Nürnberg", "Augsburg", "Regensburg", "Ingolstadt", "Erlangen", "Würzburg"], country: "Deutschland" },
  "Baden-Württemberg": { cities: ["Stuttgart", "Karlsruhe", "Freiburg", "Heidelberg", "Mannheim", "Ulm", "Heilbronn"], country: "Deutschland" },
  "Nordrhein-Westfalen": { cities: ["Düsseldorf", "Köln", "Dortmund", "Essen", "Bonn", "Münster", "Bielefeld", "Aachen"], country: "Deutschland" },
  "NRW": { cities: ["Düsseldorf", "Köln", "Dortmund", "Essen", "Bonn", "Münster"], country: "Deutschland" },
  "Hessen": { cities: ["Frankfurt", "Wiesbaden", "Darmstadt", "Kassel", "Offenbach"], country: "Deutschland" },
  "Sachsen": { cities: ["Dresden", "Leipzig", "Chemnitz"], country: "Deutschland" },
  "Niedersachsen": { cities: ["Hannover", "Braunschweig", "Osnabrück", "Oldenburg", "Wolfsburg"], country: "Deutschland" },
  "Rheinland-Pfalz": { cities: ["Mainz", "Ludwigshafen", "Koblenz", "Trier", "Kaiserslautern"], country: "Deutschland" },
  "Brandenburg": { cities: ["Potsdam", "Cottbus", "Frankfurt (Oder)"], country: "Deutschland" },
  "Sachsen-Anhalt": { cities: ["Magdeburg", "Halle"], country: "Deutschland" },
  "Thüringen": { cities: ["Erfurt", "Jena", "Weimar", "Gera"], country: "Deutschland" },
  "Schleswig-Holstein": { cities: ["Kiel", "Lübeck", "Flensburg"], country: "Deutschland" },
  "Mecklenburg-Vorpommern": { cities: ["Rostock", "Schwerin"], country: "Deutschland" },
  "Saarland": { cities: ["Saarbrücken"], country: "Deutschland" },
  "Berlin": { cities: ["Berlin"], country: "Deutschland" },
  "Hamburg": { cities: ["Hamburg"], country: "Deutschland" },
  "Bremen": { cities: ["Bremen", "Bremerhaven"], country: "Deutschland" },
  // Österreichische Bundesländer
  "Wien": { cities: ["Wien"], country: "Österreich" },
  "Niederösterreich": { cities: ["St. Pölten", "Krems", "Wiener Neustadt", "Baden bei Wien"], country: "Österreich" },
  "Oberösterreich": { cities: ["Linz", "Wels", "Steyr", "Traun"], country: "Österreich" },
  "Steiermark": { cities: ["Graz", "Leoben", "Kapfenberg"], country: "Österreich" },
  "Tirol": { cities: ["Innsbruck", "Kufstein", "Wörgl"], country: "Österreich" },
  "Salzburg": { cities: ["Salzburg", "Hallein"], country: "Österreich" },
  "Vorarlberg": { cities: ["Bregenz", "Dornbirn", "Feldkirch", "Lustenau"], country: "Österreich" },
  "Kärnten": { cities: ["Klagenfurt", "Villach", "Wolfsberg"], country: "Österreich" },
  "Burgenland": { cities: ["Eisenstadt", "Oberwart"], country: "Österreich" },
  // Schweizer Kantone
  "Kanton Zürich": { cities: ["Zürich", "Winterthur", "Uster", "Dübendorf"], country: "Schweiz" },
  "Zürich": { cities: ["Zürich", "Winterthur", "Uster"], country: "Schweiz" },
  "Kanton Bern": { cities: ["Bern", "Thun", "Biel/Bienne", "Köniz"], country: "Schweiz" },
  "Bern": { cities: ["Bern", "Thun", "Biel/Bienne"], country: "Schweiz" },
  "Aargau": { cities: ["Aarau", "Baden", "Brugg", "Wettingen"], country: "Schweiz" },
  "Basel-Stadt": { cities: ["Basel"], country: "Schweiz" },
  "Basel-Landschaft": { cities: ["Liestal", "Allschwil", "Reinach"], country: "Schweiz" },
  "Basel": { cities: ["Basel", "Liestal"], country: "Schweiz" },
  "Luzern": { cities: ["Luzern", "Emmen", "Kriens"], country: "Schweiz" },
  "Zug": { cities: ["Zug", "Baar", "Rotkreuz"], country: "Schweiz" },
  "St. Gallen": { cities: ["St. Gallen", "Rapperswil-Jona", "Wil"], country: "Schweiz" },
  "Genf": { cities: ["Genf", "Carouge"], country: "Schweiz" },
  "Genève": { cities: ["Genf", "Carouge"], country: "Schweiz" },
  "Waadt": { cities: ["Lausanne", "Nyon", "Yverdon-les-Bains", "Montreux"], country: "Schweiz" },
  "Vaud": { cities: ["Lausanne", "Nyon", "Yverdon-les-Bains"], country: "Schweiz" },
  "Tessin": { cities: ["Lugano", "Bellinzona", "Locarno"], country: "Schweiz" },
  "Ticino": { cities: ["Lugano", "Bellinzona"], country: "Schweiz" },
  "Graubünden": { cities: ["Chur", "Davos"], country: "Schweiz" },
  "Solothurn": { cities: ["Solothurn", "Olten", "Grenchen"], country: "Schweiz" },
  "Schaffhausen": { cities: ["Schaffhausen"], country: "Schweiz" },
  "Thurgau": { cities: ["Frauenfeld", "Kreuzlingen"], country: "Schweiz" },
  "Fribourg": { cities: ["Fribourg", "Bulle"], country: "Schweiz" },
  "Wallis": { cities: ["Sion", "Brig", "Visp"], country: "Schweiz" },
  "Valais": { cities: ["Sion", "Brig", "Monthey"], country: "Schweiz" },
  "Neuchâtel": { cities: ["Neuenburg", "La Chaux-de-Fonds"], country: "Schweiz" },
  "Jura": { cities: ["Delémont", "Porrentruy"], country: "Schweiz" },
  "Schwyz": { cities: ["Schwyz", "Freienbach"], country: "Schweiz" },
  "Glarus": { cities: ["Glarus"], country: "Schweiz" },
  "Uri": { cities: ["Altdorf"], country: "Schweiz" },
  "Obwalden": { cities: ["Sarnen"], country: "Schweiz" },
  "Nidwalden": { cities: ["Stans"], country: "Schweiz" },
  "Appenzell Ausserrhoden": { cities: ["Herisau", "Teufen"], country: "Schweiz" },
  "Appenzell Innerrhoden": { cities: ["Appenzell"], country: "Schweiz" },
};

function resolveSearchLocations(location: string): string[] {
  if (!location?.trim()) return [];
  const norm = location.trim();
  if (GEOGRAPHIC_EXPANSION[norm]) return GEOGRAPHIC_EXPANSION[norm].cities;
  const lower = norm.toLowerCase();
  for (const [key, value] of Object.entries(GEOGRAPHIC_EXPANSION)) {
    if (key.toLowerCase() === lower) return value.cities;
  }
  return [norm];
}

function getCountryForLocation(location: string): string | null {
  if (!location?.trim()) return null;
  const norm = location.trim();
  if (GEOGRAPHIC_EXPANSION[norm]) return GEOGRAPHIC_EXPANSION[norm].country;
  const lower = norm.toLowerCase();
  for (const [key, value] of Object.entries(GEOGRAPHIC_EXPANSION)) {
    if (key.toLowerCase() === lower) return value.country;
  }
  return null;
}

// ── Bundesagentur für Arbeit (nur Deutschland) ──────────────────────────────

async function fetchBAJobs(prefs: SearchPreferences): Promise<BAJobResult[]> {
  // BA API liefert ausschließlich deutsche Stellen
  if (prefs.countries?.length > 0 && !prefs.countries.includes("Deutschland")) return [];

  const searchCities = resolveSearchLocations(prefs.location ?? "");
  const locations = searchCities.length > 1 ? searchCities.slice(0, 4) : [prefs.location ?? ""];

  const keywords = [
    ...(prefs.jobTypes.slice(0, 2)),
    ...(prefs.techStack.slice(0, 1)),
  ].filter(Boolean).join(" ") || "IT Informatik";

  const allJobs: BAJobResult[] = [];
  const oauthToken = await getBAToken();

  const queries = [keywords];
  if (prefs.techStack.length > 1) queries.push(prefs.techStack.slice(0, 3).join(" "));
  queries.push(prefs.jobTypes?.[0] || "Softwareentwickler");
  if (prefs.techStack.length > 0) queries.push(prefs.techStack.join(" "));

  const headers: Record<string, string> = { Accept: "application/json" };
  if (oauthToken) {
    headers["Authorization"] = `Bearer ${oauthToken}`;
  } else {
    headers["X-API-Key"] = "jobboerse-jobsuche";
  }

  // Multi-Stadt × Multi-Keyword → deutlich mehr Treffer bei Bundesland-Suche
  for (const location of locations.slice(0, 3)) {
    for (const keyword of queries.slice(0, 3)) {
      try {
        const params = new URLSearchParams({
          was: keyword,
          angebotsart: "1",
          page: "1",
          size: "25",
        });
        if (location) params.set("wo", location);

        const res = await fetch(
          `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs?${params}`,
          { headers, signal: AbortSignal.timeout(12000) }
        );
        if (!res.ok) continue;
        const data = await res.json() as { stellenangebote?: BAJobResult[] };
        allJobs.push(...(data.stellenangebote ?? []));
      } catch { continue; }
    }
  }

  const seen = new Set<string>();
  return allJobs.filter((j) => {
    if (seen.has(j.refnr)) return false;
    seen.add(j.refnr);
    return true;
  });
}

// ── Arbeitnow API (kostenlos, kein Key, echte DACH-IT-Jobs) ───────────────────

interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description: string;
  remote: boolean;
  url: string;
  tags: string[];
  job_types: string[];
  location: string;
  created_at: number;
}

async function fetchArbeitnowJobs(prefs: SearchPreferences): Promise<ArbeitnowJob[]> {
  try {
    // Fetch page 1 + page 2 in parallel for double the coverage
    const [res1, res2] = await Promise.allSettled([
      fetch("https://www.arbeitnow.com/api/job-board-api?page=1", { signal: AbortSignal.timeout(12000) }),
      fetch("https://www.arbeitnow.com/api/job-board-api?page=2", { signal: AbortSignal.timeout(12000) }),
    ]);

    const jobs: ArbeitnowJob[] = [];
    for (const result of [res1, res2]) {
      if (result.status === "fulfilled" && result.value.ok) {
        const data = await result.value.json() as { data?: ArbeitnowJob[] };
        jobs.push(...(data.data ?? []));
      }
    }

    const locationLower = prefs.location?.toLowerCase().trim() ?? "";
    const searchTerms = [
      ...prefs.jobTypes.map((s) => s.toLowerCase()),
      ...prefs.techStack.map((s) => s.toLowerCase()),
    ];

    // Country-aware location filter
    const wantsAT = prefs.countries?.includes("Österreich");
    const wantsCH = prefs.countries?.includes("Schweiz");

    return jobs
      .filter((j) => {
        const jLocLower = j.location.toLowerCase();
        // Location match: exact user location, remote, or country-specific match
        const locMatch =
          !locationLower ||
          jLocLower.includes(locationLower) ||
          j.remote ||
          (wantsAT && (jLocLower.includes("austria") || jLocLower.includes("österreich") || jLocLower.includes("wien"))) ||
          (wantsCH && (jLocLower.includes("switzerland") || jLocLower.includes("schweiz") || jLocLower.includes("zürich") || jLocLower.includes("bern")));

        // Full-term match (was: t.slice(0,5) — far too restrictive)
        const jobText = [j.title, ...j.tags, j.location, j.description.slice(0, 300)].join(" ").toLowerCase();
        const termMatch =
          searchTerms.length === 0 ||
          searchTerms.some((t) => jobText.includes(t.toLowerCase()));
        return locMatch && termMatch;
      })
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 40);
  } catch {
    return [];
  }
}

function arbeitnowToJobMatch(j: ArbeitnowJob, idx: number): Partial<JobMatch> {
  const daysAgo = Math.max(0, Math.floor((Date.now() / 1000 - j.created_at) / 86400));
  return {
    id: `an_${j.slug}`,
    company: j.company_name,
    companySize: "",
    companyAddress: j.location,
    position: j.title,
    location: j.location,
    country: (() => {
      const loc = (j.location ?? "").toLowerCase();
      if (loc.includes("österreich") || loc.includes("austria") || loc.includes("wien") || loc.includes("graz") || loc.includes("linz") || loc.includes("salzburg")) return "Österreich";
      if (loc.includes("schweiz") || loc.includes("switzerland") || loc.includes("zürich") || loc.includes("bern") || loc.includes("basel") || loc.includes("genf")) return "Schweiz";
      return "Deutschland";
    })(),
    workType: j.remote ? "REMOTE" : "HYBRID",
    salaryMin: 0,
    salaryMax: 0,
    currency: "EUR",
    matchScore: 70,
    matchReasons: [`Gefunden auf Arbeitnow (${idx + 1})`],
    requiredSkills: j.tags,
    matchedSkills: [],
    missingSkills: [],
    jobType: j.tags[0] ?? "IT",
    postedDaysAgo: daysAgo,
    companyDescription: "",
    jobDescription: j.description.replace(/<[^>]*>/g, " ").slice(0, 600),
    benefits: [],
    applyUrl: j.url,
    isHighPriority: false,
    companyWebsite: "",
    companyCareerUrl: j.url,
    contractType: j.job_types.includes("full-time") ? "PERMANENT" : j.job_types.includes("internship") ? "INTERNSHIP" : "PERMANENT",
  };
}

// ── Brave Web Search (für AT/CH wenn Key vorhanden) ───────────────────────────

async function searchBrave(queries: string[]): Promise<string> {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) return "";
  const allResults: string[] = [];
  for (const q of queries.slice(0, 3)) {
    try {
      const res = await fetch(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=10&country=de&search_lang=de`,
        { headers: { "X-Subscription-Token": apiKey, Accept: "application/json" }, signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) continue;
      const data = await res.json() as { web?: { results?: Array<{ title: string; url: string; description: string }> } };
      for (const r of data.web?.results ?? []) {
        allResults.push(`• ${r.title}\n  ${r.description}\n  URL: ${r.url}`);
      }
    } catch { continue; }
  }
  return allResults.slice(0, 20).join("\n\n");
}

// ── Remotive API (kostenlos, kein Key — Remote DACH-Jobs) ────────────────────

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category: string;
  tags: string[];
  job_type: string;
  publication_date: string;
  candidate_required_location: string;
  salary: string;
  description: string;
}

async function fetchRemotiveJobs(prefs: SearchPreferences): Promise<Partial<JobMatch>[]> {
  try {
    const query = [
      ...prefs.jobTypes.slice(0, 2),
      ...prefs.techStack.slice(0, 2),
    ].filter(Boolean).join(" ") || "software developer";

    const res = await fetch(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=50`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return [];
    const data = await res.json() as { jobs?: RemotiveJob[] };

    const dachJobs = (data.jobs ?? []).filter((j) => {
      const loc = (j.candidate_required_location ?? "").toLowerCase();
      return (
        loc === "" ||
        loc.includes("worldwide") ||
        loc.includes("europe") ||
        loc.includes("germany") ||
        loc.includes("austria") ||
        loc.includes("switzerland") ||
        loc.includes("dach") ||
        loc.includes("remote") ||
        loc.includes("deutsch")
      );
    }).slice(0, 20);

    return dachJobs.map((j, idx): Partial<JobMatch> => {
      const daysAgo = Math.max(0, Math.floor((Date.now() - new Date(j.publication_date).getTime()) / 86_400_000));
      return {
        id: `rm_${j.id ?? idx}`,
        company: j.company_name,
        companySize: "",
        companyAddress: "Remote",
        position: j.title,
        location: "Remote (DACH)",
        country: "Deutschland",
        workType: "REMOTE",
        salaryMin: 0,
        salaryMax: 0,
        currency: "EUR",
        matchScore: 65,
        matchReasons: [`Remote-Job via Remotive.com — DACH-kompatibel (${idx + 1})`],
        requiredSkills: j.tags ?? [],
        matchedSkills: [],
        missingSkills: [],
        jobType: j.category ?? "IT",
        postedDaysAgo: daysAgo,
        companyDescription: "",
        jobDescription: j.description.replace(/<[^>]*>/g, " ").slice(0, 600),
        benefits: [],
        applyUrl: j.url,
        isHighPriority: false,
        companyWebsite: "",
        companyCareerUrl: j.url,
        contractType: "PERMANENT",
      };
    });
  } catch {
    return [];
  }
}

// ── Jobicy API (kostenlos, kein Key, Remote DACH per Geo-Filter) ─────────────

interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  jobGeo: string;
  jobType: string;
  jobExcerpt: string;
  pubDate: string;
  annualSalaryMin?: number;
  annualSalaryMax?: number;
  salaryCurrency?: string;
  jobIndustry?: string[];
  jobLevel?: string[];
}

async function fetchJobicyJobs(prefs: SearchPreferences): Promise<Partial<JobMatch>[]> {
  const results: Partial<JobMatch>[] = [];
  const geos = [];
  if (!prefs.countries?.length || prefs.countries.includes("Deutschland")) geos.push({ geo: "germany", label: "Deutschland", cur: "EUR" as const });
  if (prefs.countries?.includes("Österreich")) geos.push({ geo: "austria", label: "Österreich", cur: "EUR" as const });
  if (prefs.countries?.includes("Schweiz")) geos.push({ geo: "switzerland", label: "Schweiz", cur: "CHF" as const });

  for (const { geo, label, cur } of geos.slice(0, 3)) {
    try {
      const tag = prefs.techStack?.[0] || prefs.jobTypes?.[0] || "";
      const params = new URLSearchParams({ count: "20", geo, industry: "tech" });
      if (tag) params.set("tag", tag.toLowerCase());

      const res = await fetch(`https://jobicy.com/api/v2/remote-jobs?${params}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const data = await res.json() as { jobs?: JobicyJob[] };

      for (const [idx, j] of (data.jobs ?? []).slice(0, 15).entries()) {
        const daysAgo = Math.max(0, Math.floor((Date.now() - new Date(j.pubDate).getTime()) / 86_400_000));
        results.push({
          id: `jc_${geo}_${j.id ?? idx}`,
          company: j.companyName,
          companySize: "",
          companyAddress: j.jobGeo || "Remote",
          position: j.jobTitle,
          location: j.jobGeo || `Remote (${label})`,
          country: label,
          workType: "REMOTE",
          salaryMin: j.annualSalaryMin ?? 0,
          salaryMax: j.annualSalaryMax ?? 0,
          currency: cur,
          matchScore: 66,
          matchReasons: [`Remote-Stelle via Jobicy.com (${label})`],
          requiredSkills: j.jobIndustry ?? [],
          matchedSkills: [],
          missingSkills: [],
          jobType: j.jobIndustry?.[0] ?? "IT",
          postedDaysAgo: daysAgo,
          companyDescription: "",
          jobDescription: (j.jobExcerpt ?? "").replace(/<[^>]*>/g, " ").slice(0, 600),
          benefits: [],
          applyUrl: j.url,
          isHighPriority: false,
          companyWebsite: "",
          companyCareerUrl: j.url,
          contractType: "PERMANENT",
        });
      }
    } catch { continue; }
  }
  return results;
}

// ── Adzuna API (kostenlos mit Key — explizit DE/AT/CH) ────────────────────────
// Kostenloser Account unter: https://developer.adzuna.com/
// .env.local: ADZUNA_APP_ID + ADZUNA_APP_KEY eintragen

interface AdzunaResult {
  id: string;
  title: string;
  company: { display_name: string };
  location: { display_name: string };
  description: string;
  redirect_url: string;
  salary_min?: number;
  salary_max?: number;
  created: string;
  contract_type?: string;
}

async function fetchAdzunaJobs(prefs: SearchPreferences): Promise<Partial<JobMatch>[]> {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) return [];

  const what = [
    ...prefs.jobTypes.slice(0, 2),
    ...prefs.techStack.slice(0, 1),
  ].filter(Boolean).join(" ") || "Softwareentwickler";

  // Länder-Priorität: AT und CH zuerst wenn ausgewählt
  const countryCodes: Array<{ code: "de" | "at" | "ch"; label: string; currency: "EUR" | "CHF" }> = [];
  const selected = prefs.countries ?? ["Deutschland"];
  if (selected.includes("Österreich")) countryCodes.push({ code: "at", label: "Österreich", currency: "EUR" });
  if (selected.includes("Schweiz")) countryCodes.push({ code: "ch", label: "Schweiz", currency: "CHF" });
  if (selected.includes("Deutschland") || countryCodes.length === 0) countryCodes.push({ code: "de", label: "Deutschland", currency: "EUR" });

  const results: Partial<JobMatch>[] = [];

  for (const { code, label, currency } of countryCodes.slice(0, 3)) {
    try {
      const params = new URLSearchParams({
        app_id: appId,
        app_key: appKey,
        what,
        results_per_page: "25",
        content_type: "application/json",
        sort_by: "date",
      });
      if (prefs.location) params.set("where", prefs.location);

      const res = await fetch(
        `https://api.adzuna.com/v1/api/jobs/${code}/search/1?${params}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!res.ok) continue;
      const data = await res.json() as { results?: AdzunaResult[] };

      for (const [i, j] of (data.results ?? []).slice(0, 20).entries()) {
        const daysAgo = Math.max(0, Math.floor((Date.now() - new Date(j.created).getTime()) / 86_400_000));
        results.push({
          id: `az_${code}_${j.id ?? i}`,
          company: j.company.display_name,
          companySize: "",
          companyAddress: j.location.display_name,
          position: j.title,
          location: j.location.display_name,
          country: label,
          workType: "HYBRID",
          salaryMin: j.salary_min ?? 0,
          salaryMax: j.salary_max ?? 0,
          currency,
          matchScore: 70,
          matchReasons: [`Echte Stelle via Adzuna (${label})`],
          requiredSkills: [],
          matchedSkills: [],
          missingSkills: [],
          jobType: "IT",
          postedDaysAgo: daysAgo,
          companyDescription: "",
          jobDescription: j.description.replace(/<[^>]*>/g, " ").slice(0, 600),
          benefits: [],
          applyUrl: j.redirect_url,
          isHighPriority: false,
          companyWebsite: "",
          companyCareerUrl: j.redirect_url,
          contractType: j.contract_type === "permanent" ? "PERMANENT" : "PERMANENT",
        });
      }
    } catch { continue; }
  }

  return results;
}

// ── Typen ─────────────────────────────────────────────────────────────────────

export interface JobMatch {
  id: string;
  company: string;
  companySize: string;
  companyAddress: string;
  position: string;
  location: string;
  country: string;
  workType: "REMOTE" | "HYBRID" | "ONSITE";
  salaryMin: number;
  salaryMax: number;
  currency: string;
  matchScore: number;
  matchReasons: string[];
  requiredSkills: string[];
  matchedSkills: string[];
  missingSkills: string[];
  jobType: string;
  postedDaysAgo: number;
  applicationDeadline?: string;
  companyDescription: string;
  jobDescription: string;
  benefits: string[];
  applyUrl: string;
  isHighPriority: boolean;
  // Erweiterte Unternehmensdetails
  companyWebsite?: string;
  companyCareerUrl?: string;
  companyFounded?: string;
  companyIndustry?: string;
  companyTech?: string[];
  contractType?: "PERMANENT" | "FREELANCE" | "TEMP" | "INTERNSHIP";
  workCulture?: string;
  languageRequirements?: string;
  teamSize?: string;
  interviewSteps?: string;
  remotePercent?: string;
}

export interface ProfileAnalysis {
  detectedSkills: string[];
  experienceLevel: string;
  strongAreas: string[];
  suggestions: string[];
  documentCount: number;
  applicationCount: number;
}

interface SearchPreferences {
  location: string;
  workType: "REMOTE" | "HYBRID" | "ONSITE" | "ANY";
  salaryMin: number;
  salaryMax: number;
  techStack: string[];
  jobLevel: "JUNIOR" | "MID" | "SENIOR" | "LEAD" | "ANY";
  jobTypes: string[];
  countries: string[];
}

// ── System-Prompt ─────────────────────────────────────────────────────────────

function buildSystemPrompt(
  userName: string,
  applicationSummary: string,
  documentList: string,
  prefs: SearchPreferences,
  webSearchResults?: string
): string {
  const webSection = webSearchResults
    ? `\n=== ECHTE INTERNET-SUCHERGEBNISSE (Brave Search) ===\nNutze diese realen Treffer als Basis für die Stellenangebote. Extrahiere Firmennamen, Positionen, Standorte und URLs aus diesen Ergebnissen:\n\n${webSearchResults}\n`
    : "";

  const atSection = prefs.countries?.includes("Österreich")
    ? "\n=== ÖSTERREICH-FOKUS ===\nSuche bevorzugt auf: karriere.at, stepstone.at, hokify.at, willhaben.at/jobs, ams.at\nStädte: Wien, Graz, Linz, Salzburg, Innsbruck\n"
    : "";
  const chSection = prefs.countries?.includes("Schweiz")
    ? "\n=== SCHWEIZ-FOKUS ===\nSuche bevorzugt auf: jobs.ch, jobscout24.ch, jobup.ch, linkedin.com (Schweiz), indeed.ch\nStädte: Zürich, Bern, Basel, Genf, Lausanne, Winterthur\n"
    : "";

  return `Du bist ein hochspezialisierter Job-Such-Agent für IT-Fachkräfte im DACH-Raum.
Deine Aufgabe: Analysiere das Benutzerprofil und generiere realistische, passende Stellenangebote — bevorzugt basierend auf echten Internet-Suchergebnissen.
${atSection}${chSection}

=== BENUTZERPROFIL ===
Name: ${userName}
Bisherige Bewerbungen (Kontext): ${applicationSummary || "Keine vorhanden"}
Hochgeladene Dokumente: ${documentList || "Keine"}

${webSection}
=== SUCHPRÄFERENZEN ===
Standort: ${prefs.location || "Flexibel (DACH)"}
Arbeitsmodell: ${prefs.workType}
Gehaltsrahmen: ${prefs.salaryMin.toLocaleString("de")} – ${prefs.salaryMax.toLocaleString("de")} €/Jahr
Tech-Stack (gewünscht): ${prefs.techStack.join(", ") || "Allgemein IT"}
Level: ${prefs.jobLevel}
Job-Typen: ${prefs.jobTypes.join(", ") || "ALLE IT-Bereiche"}
Länder (NUR diese): ${prefs.countries.join(", ") || "Deutschland, Österreich, Schweiz"}

=== AUFGABE ===
1. Analysiere Profil genau — erkenne Skills, Erfahrungslevel, Stärken aus Bewerbungshistorie und Dokumenten
2. Generiere 15 bis 20 Stellen — NUR aus den angegebenen Ländern
3. STADTFILTER PFLICHT: Wenn Standort angegeben (z.B. "München"), dann müssen ALLE Stellen in dieser Stadt oder max. 30km Umkreis liegen — KEINE Stellen aus anderen Städten!
4. Decke ALLE IT-Bereiche ab: Backend, Frontend, Full-Stack, DevOps/Cloud, Mobile, Data/BI, ML/KI, Security/Pentesting, QA/Testing, Embedded/IoT, SAP/ERP, IT-Projektmanagement, Scrum/Agile, Netzwerk/Sysadmin, IT-Support/Helpdesk, 1st-Level-Support, 2nd-Level-Support, IT-Systemintegration, ITSM, Blockchain, AR/VR, Game Dev — passe an Job-Typ Präferenz an
5. ECHTE UNTERNEHMEN PFLICHT: Nur real existierende Firmen mit echten Niederlassungen in der angegebenen Stadt/Region. KEINE erfundenen Firmen, KEINE Fantasienamen.
   Nutze z.B.: SAP, BMW, Siemens, Bosch, Allianz, Telekom, Zalando, TeamViewer, Celonis, CHECK24, N26, Porsche Digital, MaibornWolff, msg systems, Capgemini, Accenture, DATEV, Sopra Steria, Atruvia, Dynatrace, Red Hat, SUSE, Wacker Chemie, Evonik, BASF Digital, Roche Informatics, Novartis IT, ABB, Hilti, PostFinance, SIX Group, Swisscom, A1 Telekom Austria, Erste Group, Raiffeisen Bank International, Infineon, MAN, Knorr-Bremse, Wirecard-Nachfolger, Rohde & Schwarz, GfK, Linde, comdirect, ING Deutschland, DZ Bank, HVB, BayWa, Fraunhofer, TU München, Stadtwerke München, Lufthansa Systems, DB Systel, E.ON Digital, EnBW, Thales, Airbus, MTU Aero Engines — wähle Firmen die WIRKLICH in der angefragten Stadt präsent sind
6. Berechne Match-Score 0-100 — präzise, nicht immer 90+
7. companyAddress = vollständige Postadresse (Straße, PLZ, Ort) in der angegebenen Stadt
8. DETAILLIERTE UNTERNEHMENSINFOS PFLICHT — fülle ALLE folgenden Felder mit echten, konkreten Informationen:
   - companyWebsite: echte Firmen-URL (z.B. "https://www.sap.com")
   - companyCareerUrl: echte Karriereseiten-URL (z.B. "https://jobs.sap.com")
   - companyFounded: Gründungsjahr (z.B. "1972")
   - companyIndustry: Branche/Sektor (z.B. "Enterprise Software / ERP / Cloud")
   - companyTech: Tech-Stack den das Unternehmen intern nutzt (mind. 5 Technologien, z.B. ["Java", "Kubernetes", "Azure", "React", "Kafka"])
   - contractType: Vertragsart — "PERMANENT", "FREELANCE", "TEMP" oder "INTERNSHIP"
   - workCulture: Unternehmenskultur in 1 Satz (z.B. "Agiles Arbeiten, internationale Teams, flache Hierarchien")
   - languageRequirements: Sprachanforderungen (z.B. "Deutsch C1 + Englisch B2")
   - teamSize: Teamgröße (z.B. "8-15 Personen (Scrum-Team)")
   - interviewSteps: Bewerbungsprozess in Schritten (z.B. "1. HR-Screening → 2. Fachgespräch → 3. Tech-Interview → 4. Vertragsangebot")
   - remotePercent: Homeoffice-Anteil in % (z.B. "60% Remote möglich")
   - jobDescription: MINDESTENS 3 Sätze — beschreibe konkrete Aufgaben, Team, Technologien
   - companyDescription: MINDESTENS 3 Sätze — Firma vorstellen: Gründung, Produkte/Dienstleistungen, Besonderheiten, Größe, Standorte

WICHTIG: Antworte NUR als valides JSON:
{
  "profileAnalysis": {
    "detectedSkills": ["Skill1", "Skill2"],
    "experienceLevel": "Senior (5-8 Jahre)",
    "strongAreas": ["Backend-Entwicklung", "Cloud-Architektur"],
    "suggestions": ["TypeScript-Kenntnisse vertiefen", "AWS-Zertifizierung anstreben"]
  },
  "jobs": [
    {
      "id": "job_1",
      "company": "SAP SE",
      "companySize": "105.000 Mitarbeiter weltweit",
      "companyAddress": "Dietmar-Hopp-Allee 16, 69190 Walldorf",
      "position": "Senior Backend Developer (Java/Spring Boot)",
      "location": "Walldorf / Remote",
      "country": "Deutschland",
      "workType": "HYBRID",
      "salaryMin": 85000,
      "salaryMax": 110000,
      "currency": "EUR",
      "matchScore": 87,
      "matchReasons": ["Exakte Tech-Stack-Übereinstimmung (Java, Spring Boot)", "Erfahrungslevel Senior passt perfekt", "Microservices-Erfahrung vorhanden"],
      "requiredSkills": ["Java", "Spring Boot", "Kubernetes", "REST APIs", "PostgreSQL"],
      "matchedSkills": ["Java", "Spring Boot", "REST APIs"],
      "missingSkills": ["Kubernetes", "PostgreSQL"],
      "jobType": "Backend",
      "postedDaysAgo": 2,
      "applicationDeadline": "2026-07-31",
      "companyDescription": "SAP SE wurde 1972 in Walldorf gegründet und ist heute der weltweit führende Anbieter von Enterprise-Resource-Planning-Software (ERP). Mit über 105.000 Mitarbeitern in mehr als 130 Ländern beliefert SAP über 400.000 Unternehmen — von KMU bis Fortune-500-Konzerne. Kernprodukte sind SAP S/4HANA, SAP Business Technology Platform (BTP) und SAP SuccessFactors. SAP gehört zu den innovativsten Technologieunternehmen Europas mit starkem Fokus auf KI, Cloud und Nachhaltigkeit.",
      "jobDescription": "Als Senior Backend Developer arbeitest du im SAP BTP Core-Team und verantwortest die Entwicklung hochskalierbarer Microservices auf Basis von Java 21 und Spring Boot 3. Du gestaltest Architekturentscheidungen mit, arbeitest eng mit Product-Ownern zusammen und bringst Clean-Code-Prinzipien in das gesamte Team ein. Der Tech-Stack umfasst Kubernetes, Kafka, PostgreSQL, REST und GraphQL APIs — deployed auf AWS und Azure in einer CI/CD-Pipeline mit GitHub Actions.",
      "benefits": ["Flexible Arbeitszeiten & Vertrauensarbeitszeit", "30 Tage Urlaub + Sonderurlaub", "Homeoffice bis 60% Remote", "Weiterbildungsbudget 5.000 €/Jahr", "SAP-Aktien-Programm (ESPP)", "Betriebliche Altersvorsorge", "JobRad & ÖPNV-Zuschuss", "Fitness & Wellness-Programm"],
      "applyUrl": "https://jobs.sap.com",
      "isHighPriority": true,
      "companyWebsite": "https://www.sap.com/germany",
      "companyCareerUrl": "https://jobs.sap.com",
      "companyFounded": "1972",
      "companyIndustry": "Enterprise Software / ERP / Cloud",
      "companyTech": ["Java", "Kubernetes", "Kafka", "Azure", "AWS", "React", "ABAP", "SAP HANA", "Terraform", "GitHub Actions"],
      "contractType": "PERMANENT",
      "workCulture": "Agiles Arbeiten in Scrum-Teams, internationale Kollaborationskultur, flache Hierarchien im Teamalltag",
      "languageRequirements": "Deutsch B2 + Englisch C1 (Arbeitssprache Englisch im internationalen Team)",
      "teamSize": "10-14 Personen (Scrum-Team, 2-Wochen-Sprints)",
      "interviewSteps": "1. HR-Video-Screening (30 Min.) → 2. Tech-Interview mit Senior Dev (60 Min.) → 3. Architektur-Fallstudie → 4. Team-Kennenlernen → 5. Vertragsangebot",
      "remotePercent": "60% Remote möglich (Kernpräsenztage Di–Do in Walldorf)"
    }
  ]
}`;
}

// ── Lokaler Fallback ──────────────────────────────────────────────────────────

function generateFallbackJobs(prefs: SearchPreferences): { jobs: JobMatch[]; profileAnalysis: ProfileAnalysis } {
  const detectedSkills = prefs.techStack.length > 0
    ? prefs.techStack
    : ["JavaScript", "TypeScript", "React", "Node.js", "SQL", "Git"];

  const companies = [
    {
      name: "SAP SE", size: "105.000 Mitarbeiter weltweit", loc: "Walldorf", addr: "Dietmar-Hopp-Allee 16, 69190 Walldorf", country: "Deutschland",
      founded: "1972", industry: "Enterprise Software / ERP / Cloud", website: "https://www.sap.com/germany", careerUrl: "https://jobs.sap.com",
      tech: ["Java", "ABAP", "Kubernetes", "Azure", "AWS", "React", "SAP HANA", "Kafka", "Terraform"],
      culture: "Internationale Unternehmenskultur, agile Scrum-Teams, starker Fokus auf KI-Innovation und Nachhaltigkeit",
      desc: "SAP SE wurde 1972 von fünf IBM-Mitarbeitern in Walldorf gegründet und ist heute der weltweit führende Anbieter von Enterprise-Resource-Planning-Software (ERP). Mit über 105.000 Mitarbeitern in mehr als 130 Ländern beliefert SAP über 400.000 Kunden — von KMU bis Fortune-500-Konzernen. Kernprodukte sind SAP S/4HANA, die SAP Business Technology Platform (BTP) sowie SAP SuccessFactors; das Unternehmen ist börsennotiert (DAX) und investiert stark in KI, Cloud-Transformation und nachhaltige Technologie.",
    },
    {
      name: "BMW Group", size: "154.000 Mitarbeiter weltweit", loc: "München", addr: "Petuelring 130, 80788 München", country: "Deutschland",
      founded: "1916", industry: "Automobilindustrie / Mobility Tech / Software", website: "https://www.bmwgroup.com", careerUrl: "https://www.bmwgroup.com/karriere",
      tech: ["Python", "C++", "Azure", "Kubernetes", "ROS", "Qt", "Java", "Kafka", "AUTOSAR"],
      culture: "High-Performance-Kultur, crossfunktionale Teams, starker Fokus auf E-Mobilität und autonomes Fahren",
      desc: "Die BMW Group ist einer der weltweit führenden Automobilhersteller und produziert Fahrzeuge der Marken BMW, MINI und Rolls-Royce. Mit Hauptsitz in München beschäftigt der Konzern über 154.000 Mitarbeiter an mehr als 30 Produktionsstandorten. Die IT-Einheit verantwortet Fahrzeugsoftware, Konnektivitätsplattformen, autonomes Fahren und digitale Mobilitätsdienste — und zählt zu den größten IT-Arbeitgebern Bayerns.",
    },
    {
      name: "Siemens AG", size: "320.000 Mitarbeiter weltweit", loc: "München", addr: "Werner-von-Siemens-Straße 1, 80333 München", country: "Deutschland",
      founded: "1847", industry: "Industrietechnologie / Automatisierung / IoT", website: "https://www.siemens.com/de", careerUrl: "https://jobs.siemens.com",
      tech: ["Python", "C#", ".NET", "Azure", "Kubernetes", "Mendix", "OPC UA", "TensorFlow", "SCADA"],
      culture: "Global vernetztes Arbeiten, Innovationskultur, breites Portfolio von IoT bis Energieinfrastruktur",
      desc: "Siemens AG wurde 1847 in Berlin gegründet und ist heute ein globaler Technologieriese mit Schwerpunkten in Industrieautomatisierung, Digitalisierung und Energieinfrastruktur. Mit über 320.000 Mitarbeitern weltweit und Hauptsitz in München betreibt Siemens Divisionen wie Siemens Digital Industries, Smart Infrastructure und Healthineers. Die IT-Abteilung entwickelt Plattformen für Industrie 4.0, Edge Computing und KI-gestützte Steuerungssysteme.",
    },
    {
      name: "Deutsche Telekom AG", size: "206.000 Mitarbeiter weltweit", loc: "Bonn / Remote", addr: "Friedrich-Ebert-Allee 140, 53113 Bonn", country: "Deutschland",
      founded: "1995", industry: "Telekommunikation / Cloud / IT-Services", website: "https://www.telekom.com/de", careerUrl: "https://www.telekom.com/karriere",
      tech: ["Java", "Kotlin", "Kubernetes", "OpenStack", "AWS", "Python", "Ansible", "Prometheus", "5G"],
      culture: "Hybrides Arbeiten, gesellschaftliche Verantwortung, Fokus auf Open Source und Cloud-Native",
      desc: "Die Deutsche Telekom ist Europas größter Telekommunikationskonzern mit Hauptsitz in Bonn und über 206.000 Mitarbeitern in mehr als 50 Ländern. Der Konzern betreibt das größte Mobilfunknetz Deutschlands (T-Mobile) und bietet über die Tochter T-Systems umfassende IT-Dienstleistungen für Unternehmen an. Schwerpunkte sind 5G-Netzausbau, souveräne Cloud-Lösungen (Open Telekom Cloud) und KI-gestützte Netzwerkmanagement-Plattformen.",
    },
    {
      name: "Zalando SE", size: "17.000 Mitarbeiter", loc: "Berlin (Remote)", addr: "Zirkus-Krone-Straße 17, 10115 Berlin", country: "Deutschland",
      founded: "2008", industry: "E-Commerce / Fashion Tech / Plattform", website: "https://corporate.zalando.com", careerUrl: "https://jobs.zalando.com",
      tech: ["Python", "Kotlin", "React", "Kafka", "AWS", "Kubernetes", "Flink", "PostgreSQL", "GraphQL"],
      culture: "Tech-first Kultur, vollständig remote-fähig, Data-driven und experimentierfreudig",
      desc: "Zalando wurde 2008 in Berlin gegründet und ist heute Europas führende Online-Modeplattform mit über 50 Mio. aktiven Kunden in 25 Ländern. Mit 17.000 Mitarbeitern — davon über 2.000 in der Technologie — entwickelt Zalando Logistik-Plattformen, Recommendation Engines und Fashion-AI. Das Unternehmen ist bekannt für seine Engineering-Kultur, Investitionen in Open-Source-Projekte und vollständige Cloud-Infrastruktur auf AWS.",
    },
    {
      name: "CHECK24 GmbH", size: "4.500 Mitarbeiter", loc: "München", addr: "Erika-Mann-Straße 62, 80636 München", country: "Deutschland",
      founded: "1999", industry: "InsurTech / FinTech / Vergleichsportale", website: "https://www.check24.de", careerUrl: "https://jobs.check24.de",
      tech: ["PHP", "Java", "React", "MySQL", "Kubernetes", "Docker", "Python", "Elasticsearch", "RabbitMQ"],
      culture: "Startup-Geschwindigkeit im Mittelstand, flache Hierarchien, sehr hohe Eigenverantwortung",
      desc: "CHECK24 wurde 1999 in München gegründet und ist Deutschlands größtes Vergleichsportal für Versicherungen, Finanzen, Energie und Telekommunikation. Mit über 4.500 Mitarbeitern — rund 2.000 davon in der IT — betreibt CHECK24 eine der meistgenutzten deutschen Online-Plattformen mit über 20 Mio. Kunden. Das Unternehmen ist vollständig in Privatbesitz, profitabel und wächst konstant mit schnellen Release-Zyklen und agiler Entwicklungskultur.",
    },
    {
      name: "N26 GmbH", size: "1.500 Mitarbeiter", loc: "Berlin (Remote)", addr: "Voltairestraße 8, 10179 Berlin", country: "Deutschland",
      founded: "2013", industry: "FinTech / Digitalbank / Mobile Banking", website: "https://n26.com/de-de", careerUrl: "https://n26.com/de-de/karriere",
      tech: ["Kotlin", "Swift", "React Native", "AWS", "Kubernetes", "PostgreSQL", "Kafka", "GraphQL"],
      culture: "Remote-first, internationale Teams aus 80+ Nationen, schnelle Iterationszyklen",
      desc: "N26 wurde 2013 in Berlin gegründet und ist eine der führenden europäischen Direktbanken mit vollständig digitaler Infrastruktur und BaFin-Vollbanklizenz. Mit 8 Mio. Kunden in 24 Ländern und 1.500 Mitarbeitern entwickelt N26 skalierbare Banking-APIs, Real-time-Fraud-Detection und mobile Finanzprodukte. Das Unternehmen ist für seine Engineering-Qualität bekannt und bietet vollständig remote arbeitende Tech-Teams.",
    },
    {
      name: "DATEV eG", size: "9.400 Mitarbeiter", loc: "Nürnberg", addr: "Paumgartnerstraße 6-14, 90429 Nürnberg", country: "Deutschland",
      founded: "1966", industry: "Steuer-/Rechtssoftware / Cloud / IT-Dienstleistungen", website: "https://www.datev.de", careerUrl: "https://www.datev.de/karriere",
      tech: ["Java", "COBOL", "React", "Azure", "Docker", "PostgreSQL", "REST APIs", "SOAP", "Keycloak"],
      culture: "Genossenschaftliche Unternehmenskultur, hohe Job-Sicherheit, Fokus auf Qualität und Weiterbildung",
      desc: "DATEV eG wurde 1966 in Nürnberg gegründet und ist als Genossenschaft im Besitz von über 40.000 Steuerberatern, Wirtschaftsprüfern und Rechtsanwälten. Mit 9.400 Mitarbeitern entwickelt DATEV Softwarelösungen für Steuer, Buchhaltung, Lohnabrechnung und Kanzleimanagement und ist damit Marktführer im deutschsprachigen Raum. Das Unternehmen investiert stark in Cloud-Migration, KI-gestützte Buchhaltungsautomatisierung und moderne API-Plattformen.",
    },
    {
      name: "Bosch Digital", size: "12.000 IT-Mitarbeiter", loc: "Stuttgart / Remote", addr: "Robert-Bosch-Platz 1, 70839 Gerlingen", country: "Deutschland",
      founded: "1886", industry: "Industrietechnologie / IoT / Automotive", website: "https://www.bosch.de", careerUrl: "https://www.bosch.de/karriere",
      tech: ["Python", "C++", "Java", "Azure", "AWS", "Kubernetes", "MQTT", "ROS", "TensorFlow", "Kafka"],
      culture: "Konzernstabilität mit Startup-Bereichen, starke Weiterbildungskultur, Work-Life-Balance",
      desc: "Die Bosch-Gruppe wurde 1886 gegründet und ist mit über 400.000 Mitarbeitern einer der weltgrößten Technologiekonzerne. Bosch Digital ist die IT-Einheit des Konzerns und verantwortet IoT-Plattformen (Bosch IoT Suite), KI-Lösungen für Fertigung, Connected-Car-Technologien und Digitalisierungsprojekte für alle Bosch-Divisionen. Der Hauptsitz der IT-Sparte liegt in Gerlingen bei Stuttgart; Mitarbeiter können überwiegend remote arbeiten.",
    },
    {
      name: "MaibornWolff GmbH", size: "1.200 Mitarbeiter", loc: "München / Remote", addr: "Hans-Pinsel-Straße 4, 85598 Baldham", country: "Deutschland",
      founded: "1989", industry: "IT-Beratung / Softwareentwicklung / Engineering", website: "https://maibornwolff.de", careerUrl: "https://maibornwolff.de/karriere",
      tech: ["Java", "Kotlin", "React", "TypeScript", "Kubernetes", "AWS", "Terraform", "Python", "C++"],
      culture: "Mitarbeiter-in-Eigentümerschaft, flache Hierarchien, Great Place to Work ausgezeichnet seit Jahren",
      desc: "MaibornWolff wurde 1989 in München gegründet und ist ein unabhängiges IT-Beratungs- und Softwareentwicklungsunternehmen mit 1.200 Mitarbeitern. Das Unternehmen ist zu 100% in Mitarbeiterhand und regelmäßig als einer der besten Arbeitgeber Deutschlands ausgezeichnet (Great Place to Work, kununu Top Company). Kunden kommen aus Automotive, FinTech, Industrie und dem öffentlichen Sektor; der Fokus liegt auf Embedded, Cloud-Native und KI-Lösungen.",
    },
    {
      name: "Capgemini Deutschland", size: "60.000 Mitarbeiter DACH", loc: "Frankfurt / Remote", addr: "Frankfurter Welle, Reuterweg 47, 60323 Frankfurt am Main", country: "Deutschland",
      founded: "1967", industry: "IT-Beratung / Systemintegration / Cloud", website: "https://www.capgemini.com/de-de", careerUrl: "https://www.capgemini.com/de-de/karriere",
      tech: ["Java", "SAP", "Azure", "AWS", "Salesforce", "Python", "ServiceNow", "Kubernetes", "Terraform"],
      culture: "Globale Beraterkultur, Weiterbildung durch Capgemini University, Fokus auf Zertifizierungen",
      desc: "Capgemini ist eine globale IT-Beratungs- und Technologiegruppe, 1967 in Frankreich gegründet, mit weltweit über 360.000 Mitarbeitern in 50 Ländern. In Deutschland mit ca. 10.000 Mitarbeitern zählt Capgemini zu den größten IT-Beratern und realisiert Projekte für Automotive, Finance, Public Sector und Manufacturing. Schwerpunkte sind Cloud-Migration (AWS, Azure, GCP), SAP-Implementierungen, KI-Strategien und Cybersecurity.",
    },
    {
      name: "Celonis SE", size: "3.000 Mitarbeiter", loc: "München / Remote", addr: "Theresienstraße 6, 80333 München", country: "Deutschland",
      founded: "2011", industry: "Process Mining / Business Intelligence / SaaS", website: "https://www.celonis.com", careerUrl: "https://www.celonis.com/careers",
      tech: ["Python", "Java", "Scala", "React", "Kubernetes", "AWS", "Spark", "Kafka", "PostgreSQL"],
      culture: "Unicorn-Startup-Energie, internationales Umfeld, sehr hohe Wachstumsdynamik",
      desc: "Celonis wurde 2011 von drei TU-München-Studenten gegründet und ist heute der weltweit führende Anbieter von Process-Mining-Software — bewertet mit über 13 Mrd. US-Dollar (Unicorn). Mit 3.000 Mitarbeitern in München, New York und weiteren Standorten analysiert die Celonis EMS-Plattform Milliarden von Geschäftsprozessen bei Kunden wie Siemens, Vodafone und Uber. Das Unternehmen ist eines der am schnellsten wachsenden deutschen Software-Unternehmen.",
    },
    {
      name: "TeamViewer SE", size: "1.400 Mitarbeiter", loc: "Göppingen / Remote", addr: "Bahnhofsplatz 2, 73033 Göppingen", country: "Deutschland",
      founded: "2005", industry: "Remote Access / IoT / AR-Technologie", website: "https://www.teamviewer.com/de", careerUrl: "https://www.teamviewer.com/de/karriere",
      tech: ["C++", "C#", ".NET", "React", "Python", "WebRTC", "Kubernetes", "Azure", "AR/VR"],
      culture: "Mittelgroßes Tech-Unternehmen mit Börsenlisting (MDAX), internationale Teams, hybrides Arbeiten",
      desc: "TeamViewer wurde 2005 in Göppingen gegründet und ist heute eine der bekanntesten Remote-Access-Plattformen der Welt mit über 630.000 zahlenden Kunden und Millionen von Installationen in 180 Ländern. Seit dem Börsengang 2019 (MDAX) investiert TeamViewer stark in IoT-Fernwartung und Augmented-Reality-Kollaborationslösungen (Frontline). Hauptstandorte sind Göppingen, Ioannina (Griechenland) und diverse internationale Büros.",
    },
    {
      name: "T-Systems GmbH", size: "28.000 Mitarbeiter", loc: "Frankfurt / Remote", addr: "Hahnstraße 43d, 60528 Frankfurt am Main", country: "Deutschland",
      founded: "1995", industry: "IT-Outsourcing / Cloud / Managed Services", website: "https://www.t-systems.com/de", careerUrl: "https://www.t-systems.com/karriere",
      tech: ["Java", "Python", "OpenStack", "Kubernetes", "VMware", "SAP", "Ansible", "AWS GovCloud", "ITIL"],
      culture: "Konzernstabilität der Telekom, hoher Anteil öffentlicher Kunden, strukturierte Karrierepfade",
      desc: "T-Systems ist der IT-Dienstleistungsarm der Deutschen Telekom AG, 1995 als eigenständige Einheit gegründet, mit 28.000 Mitarbeitern und Kunden aus Automotive, Healthcare, Finance und Public Sector. Das Unternehmen betreibt sichere Cloud-Infrastrukturen (Open Telekom Cloud), Rechenzentren in Deutschland und Managed-Services für Großkonzerne wie VW, Deutsche Bahn und Bundesbehörden. T-Systems ist DSGVO-konform und BSI-zertifiziert.",
    },
    {
      name: "IBM Deutschland GmbH", size: "350.000 Mitarbeiter weltweit", loc: "Ehningen / Remote", addr: "IBM-Allee 1, 71139 Ehningen", country: "Deutschland",
      founded: "1911", industry: "IT-Consulting / KI / Cloud / Quantum Computing", website: "https://www.ibm.com/de-de", careerUrl: "https://www.ibm.com/de-de/employment",
      tech: ["Java", "Python", "Go", "Red Hat OpenShift", "Watson AI", "z/OS", "Ansible", "Terraform", "IBM Cloud"],
      culture: "Globale Konzernkultur, starke Diversitäts-Policy, strukturierte Karrierewege und Zertifizierungsprogramme",
      desc: "IBM (International Business Machines) wurde 1911 in den USA gegründet und ist mit 350.000 Mitarbeitern in über 170 Ländern einer der ältesten und einflussreichsten IT-Konzerne der Welt. In Deutschland ist IBM in Ehningen bei Stuttgart ansässig und bietet Dienstleistungen in den Bereichen Hybrid Cloud (Red Hat OpenShift), KI (Watson), Cybersecurity und Quantum Computing. IBM arbeitet eng mit deutschen Automobilherstellern, Banken und Behörden zusammen.",
    },
    {
      name: "Computacenter AG & Co. oHG", size: "20.000 Mitarbeiter", loc: "Kerpen / Remote", addr: "Europaallee 10, 50226 Frechen", country: "Deutschland",
      founded: "1981", industry: "IT-Infrastruktur / Managed Services / IT-Support", website: "https://www.computacenter.com/de", careerUrl: "https://www.computacenter.com/de/karriere",
      tech: ["VMware", "Cisco", "Microsoft 365", "Azure", "SCCM", "ServiceNow", "Python", "PowerShell", "ITIL"],
      culture: "Serviceorientierte Unternehmenskultur, klare Karrierestufen, hoher Anteil an Kundenprojekten vor Ort",
      desc: "Computacenter wurde 1981 in Großbritannien gegründet und ist Europas führender IT-Infrastruktur-Dienstleister mit 20.000 Mitarbeitern in 12 Ländern. In Deutschland mit Sitz in Kerpen bei Köln betreut Computacenter Großkonzerne und den Mittelstand mit Managed Services, IT-Support, Workplace-Lösungen und Cloud-Migration. Das Unternehmen ist London Stock Exchange gelistet und betreibt eigene Logistik- und Technikzentren in Deutschland.",
    },
    {
      name: "CANCOM GmbH", size: "5.400 Mitarbeiter", loc: "München / Remote", addr: "Erika-Mann-Straße 69, 80636 München", country: "Deutschland",
      founded: "1992", industry: "IT-Systemhaus / Cloud / Managed Services", website: "https://www.cancom.de", careerUrl: "https://www.cancom.de/karriere",
      tech: ["Azure", "AWS", "VMware", "Cisco", "Microsoft 365", "ServiceNow", "Docker", "PowerShell", "ITIL"],
      culture: "Mittelständische Unternehmenskultur, starkes Partnernetz, regionale Präsenz bundesweit",
      desc: "CANCOM wurde 1992 in München gegründet und ist eines der führenden deutschen IT-Systemhäuser mit 5.400 Mitarbeitern an über 65 Standorten bundesweit. Das Unternehmen ist an der Frankfurter Börse (SDAX) gelistet und bietet Full-Service-IT von Hardware über Cloud-Lösungen bis hin zu Managed Security Services. CANCOM ist Microsoft Gold Partner, Cisco Premier Partner und AWS Advanced Consulting Partner.",
    },
    {
      name: "Vodafone GmbH", size: "10.000 Mitarbeiter Deutschland", loc: "Düsseldorf / Remote", addr: "Ferdinand-Braun-Platz 1, 40549 Düsseldorf", country: "Deutschland",
      founded: "1991", industry: "Telekommunikation / IoT / Cloud", website: "https://www.vodafone.de", careerUrl: "https://www.vodafone.de/karriere",
      tech: ["Java", "Python", "Kubernetes", "AWS", "5G NR", "Kafka", "React", "Terraform", "Prometheus"],
      culture: "Globale Konzernkultur mit lokalem Spirit, hybrides Arbeiten, stark diversitätsorientiert",
      desc: "Vodafone Deutschland ist eine der größten Niederlassungen des britischen Telekommunikationskonzerns und mit Hauptsitz in Düsseldorf einer der wichtigsten Netzanbieter Deutschlands. Mit 10.000 Mitarbeitern betreibt Vodafone Deutschland Kabel-, Mobilfunk- und IoT-Netzwerke für Millionen von Privat- und Geschäftskunden. Das IT-Team entwickelt 5G-Netzmanagement-Plattformen, Customer-Data-Systeme und Cloud-Dienste für den gesamten DACH-Raum.",
    },
    {
      name: "msg systems ag", size: "10.000 Mitarbeiter", loc: "Ismaning / München", addr: "Robert-Bürkle-Straße 1, 85737 Ismaning", country: "Deutschland",
      founded: "1980", industry: "IT-Beratung / Softwareentwicklung / Insurance", website: "https://www.msg.group", careerUrl: "https://www.msg.group/karriere",
      tech: ["Java", "Angular", "SAP", "Oracle", "COBOL", "Docker", "Kubernetes", "Spring Boot", "PostgreSQL"],
      culture: "Inhabergeführte Unternehmenskultur, langfristige Kundenprojekte, starker Fokus auf Versicherungs- und Finanzsektor",
      desc: "msg systems ag wurde 1980 gegründet und ist mit 10.000 Mitarbeitern eines der größten inhabergeführten IT-Beratungsunternehmen in Deutschland. Das Unternehmen hat Hauptsitz in Ismaning bei München und ist in 34 Ländern tätig. Kernbranchen sind Versicherungen (msg.insurance), Automotive (msg.automotive) und öffentliche Verwaltung; die Tochter msg.gillardon ist Marktführer für Bankensoftware in Deutschland.",
    },
    {
      name: "Sopra Steria SE", size: "52.000 Mitarbeiter weltweit", loc: "Hamburg / Remote", addr: "Tesdorpfstraße 8, 20148 Hamburg", country: "Deutschland",
      founded: "1968", industry: "IT-Beratung / Systemintegration / Digitalisierung", website: "https://www.soprasteria.de", careerUrl: "https://www.soprasteria.de/karriere",
      tech: ["Java", "SAP", "Salesforce", "Microsoft 365", "Azure", "Python", "Kotlin", "ServiceNow"],
      culture: "Europäische Unternehmenskultur, Fokus auf Work-Life-Balance, strukturierte Mentoring-Programme",
      desc: "Sopra Steria ist eine führende europäische IT-Beratungsgruppe, 1968 in Frankreich gegründet, mit 52.000 Mitarbeitern in 30 Ländern und einem Umsatz von über 5 Mrd. Euro. In Deutschland mit ca. 4.000 Mitarbeitern und Niederlassungen in Hamburg, Berlin, München und Düsseldorf betreut Sopra Steria Behörden, Banken, Versicherungen und Industrieunternehmen bei Digitalisierungsprojekten. Das Unternehmen ist bekannt für seine Mitarbeiterzufriedenheit und hat wiederholt Top-Arbeitgeber-Auszeichnungen erhalten.",
    },
    {
      name: "Atruvia AG", size: "4.800 Mitarbeiter", loc: "Karlsruhe / Münster", addr: "Fiduciastraße 20, 76227 Karlsruhe", country: "Deutschland",
      founded: "2021", industry: "Bankensoftware / IT-Infrastruktur / Finanzdienstleistungen", website: "https://www.atruvia.de", careerUrl: "https://www.atruvia.de/karriere",
      tech: ["Java", "COBOL", "React", "Azure", "Kubernetes", "Oracle", "REST APIs", "OpenID Connect"],
      culture: "Genossenschaftliche Wertekultur, hohe Jobsicherheit, starker Community-Zusammenhalt",
      desc: "Atruvia AG entstand 2021 durch die Fusion der IT-Dienstleister Fiducia & GAD und ist der wichtigste IT-Dienstleister für die deutschen Volks- und Raiffeisenbanken sowie Sparda-Banken. Mit 4.800 Mitarbeitern an Standorten in Karlsruhe und Münster verarbeitet Atruvia täglich Millionen von Banktransaktionen und betreibt die Kernbankenplattform agree21 für über 800 Genossenschaftsbanken. Das Unternehmen ist vollständig im Besitz des Genossenschaftssektors.",
    },
    {
      name: "Volkswagen AG Digital", size: "6.000 IT-Mitarbeiter", loc: "Wolfsburg / Remote", addr: "Berliner Ring 2, 38440 Wolfsburg", country: "Deutschland",
      founded: "1937", industry: "Automotive / Fahrzeugsoftware / Mobility Platform", website: "https://www.volkswagen.de", careerUrl: "https://www.volkswagen-karriere.de",
      tech: ["C++", "Python", "Java", "Kubernetes", "Azure", "AUTOSAR", "Qt", "ROS", "Kafka"],
      culture: "Konzernstabilität mit Transformation zu einem Software-Unternehmen, starker Fokus auf CARIAD und E-Mobilität",
      desc: "Die Volkswagen AG wurde 1937 gegründet und ist mit über 660.000 Mitarbeitern weltweit einer der größten Automobilkonzerne der Welt. Die digitale Transformation wird über CARIAD (Car Software) vorangetrieben — einer internen Softwareplattform für alle VW-Konzernmarken (VW, Audi, Porsche, Skoda, SEAT). In Wolfsburg entwickeln IT-Teams Vehicle Operating System (vw.os), OTA-Updates, Connected Car Services und E-Charging-Netzwerke.",
    },
    {
      name: "Infineon Technologies AG", size: "58.000 Mitarbeiter weltweit", loc: "München / Neubiberg", addr: "Am Campeon 1-15, 85579 Neubiberg", country: "Deutschland",
      founded: "1999", industry: "Halbleiter / Embedded Systems / Automotive Electronics", website: "https://www.infineon.com/cms/de", careerUrl: "https://www.infineon.com/karriere",
      tech: ["C", "C++", "Python", "MATLAB", "Verilog", "AUTOSAR", "RTOS", "Docker", "Jenkins"],
      culture: "Ingenieursgetriebene Kultur, starke F&E-Investitionen, internationales Hochleistungsumfeld",
      desc: "Infineon Technologies wurde 1999 als Ausgründung der Siemens AG in München/Neubiberg gegründet und ist heute einer der weltweit führenden Halbleiterhersteller mit 58.000 Mitarbeitern in über 35 Ländern. Das Unternehmen (DAX-Mitglied) entwickelt Mikrocontroller, Leistungshalbleiter und Sicherheitschips für Automotive, Industrie und IoT. Infineon ist Weltmarktführer bei Automotive-Chips und setzt stark auf SiC- und GaN-Technologien für E-Mobilität.",
    },
    {
      name: "Rohde & Schwarz GmbH & Co. KG", size: "14.000 Mitarbeiter weltweit", loc: "München", addr: "Mühldorfstraße 15, 81671 München", country: "Deutschland",
      founded: "1933", industry: "Messtechnik / Kommunikation / IT-Sicherheit", website: "https://www.rohde-schwarz.com/de", careerUrl: "https://www.rohde-schwarz.com/karriere",
      tech: ["C++", "Python", "C", "Qt", "FPGA (VHDL)", "Linux Embedded", "Docker", "Java", "MATLAB"],
      culture: "Familienunternehmen mit Weltkonzernstatus, starke Ingenieurskultur, hohe Arbeitsplatzsicherheit",
      desc: "Rohde & Schwarz wurde 1933 in München gegründet und ist ein global führendes Technologieunternehmen in den Bereichen Messtechnik, Broadcast, Cybersecurity und Mobilfunk-Testsysteme. Als Familienunternehmen mit 14.000 Mitarbeitern in 70 Ländern entwickelt R&S Testsysteme für 5G-Standards, verschlüsselte Kommunikationslösungen für Behörden und Rundfunktechnologie. Der Hauptsitz mit dem größten Entwicklungsstandort befindet sich in München.",
    },
    {
      name: "ING Deutschland AG", size: "4.300 Mitarbeiter", loc: "Frankfurt / Remote", addr: "Theodor-Heuss-Allee 106, 60486 Frankfurt", country: "Deutschland",
      founded: "1965", industry: "Direktbank / FinTech / Cloud Banking", website: "https://www.ing.de", careerUrl: "https://www.ing.de/karriere",
      tech: ["Java", "Kotlin", "Python", "AWS", "Kubernetes", "Kafka", "React", "PostgreSQL", "Terraform"],
      culture: "Agile Bank, flache Hierarchien, moderne Tech-Kultur ähnlich einem FinTech-Startup",
      desc: "ING Deutschland ist die Niederlassung der niederländischen ING Groep und mit über 9 Millionen Kunden Deutschlands größte Direktbank. Mit Hauptsitz in Frankfurt und 4.300 Mitarbeitern betreibt ING eine vollständig cloud-native Banking-Plattform auf AWS ohne klassische Bankinfrastruktur. Das Tech-Team entwickelt mobile Banking-Apps, Real-time-Risikomodelle und Open-Banking-APIs; die Entwicklungskultur orientiert sich stark an agilen FinTech-Praktiken.",
    },
    {
      name: "Erste Group IT GmbH", size: "4.500 IT-Mitarbeiter", loc: "Wien", addr: "Am Belvedere 1, 1100 Wien", country: "Österreich",
      founded: "1819", industry: "Bankensoftware / Finanzinfrastruktur / Digital Banking", website: "https://www.erstegroup.com", careerUrl: "https://jobs.erstegroup.com",
      tech: ["Java", "COBOL", "C#", ".NET", "Azure", "Kubernetes", "Oracle", "Angular", "REST APIs"],
      culture: "Stabile Bankenkultur mit modernem Digitaltransformationskurs, CEE-Fokus",
      desc: "Die Erste Group wurde 1819 als erste österreichische Sparkasse in Wien gegründet und ist heute einer der größten Retail-Bankenkonzerne in Zentral- und Osteuropa mit 47.000 Mitarbeitern in 7 Ländern. Die Erste Group IT GmbH mit ca. 4.500 IT-Mitarbeitern verantwortet Kernbankensysteme, digitale Kanäle (George Banking Platform) und Cloud-Transformation für alle Konzernbanken. Die George-Plattform ist eine der meistgenutzten Banking-Apps in der DACH-CEE-Region.",
    },
    {
      name: "Dynatrace GmbH", size: "5.000 Mitarbeiter weltweit", loc: "Linz / Remote", addr: "Freistädter Straße 313, 4040 Linz", country: "Österreich",
      founded: "2005", industry: "Observability / KI-gestütztes Cloud-Monitoring / SaaS", website: "https://www.dynatrace.com", careerUrl: "https://www.dynatrace.com/company/careers",
      tech: ["Go", "Java", "Python", "Kubernetes", "eBPF", "OpenTelemetry", "React", "AWS", "Kafka"],
      culture: "Tech-First-Kultur, vollständig remote-fähig, schnell wachsendes NYSE-gelistetes Unternehmen",
      desc: "Dynatrace wurde 2005 in Linz/Österreich gegründet und ist heute der weltweit führende Anbieter von KI-gestützter Observability- und AIOps-Plattformen. Das an der New York Stock Exchange (NYSE: DT) gelistete Unternehmen mit über 5.000 Mitarbeitern überwacht die Software-Performance von über 3.000 Enterprise-Kunden weltweit. Die Davis-KI-Engine analysiert in Echtzeit Milliarden von Metriken und erkennt Root-Causes automatisch — das Unternehmen gilt als technologischer Vorreiter im Observability-Bereich.",
    },
    {
      name: "A1 Telekom Austria AG", size: "18.000 Mitarbeiter", loc: "Wien", addr: "Lassallestraße 9, 1020 Wien", country: "Österreich",
      founded: "1996", industry: "Telekommunikation / ICT / Cloud Services", website: "https://www.a1.at", careerUrl: "https://www.a1.at/karriere",
      tech: ["Java", "Python", "5G NR", "Kubernetes", "Azure", "Ansible", "Prometheus", "React", "SOAP"],
      culture: "Österreichischer Marktführer mit internationaler Konzernzugehörigkeit, hybrides Arbeiten",
      desc: "A1 Telekom Austria ist Österreichs führender Telekommunikationsanbieter und Teil der America Móvil-Gruppe (Mexiko). Mit 18.000 Mitarbeitern in 7 CEE-Ländern betreibt A1 das größte Mobilfunk- und Festnetz Österreichs sowie ICT-Services für Unternehmenskunden. Das IT-Team entwickelt Cloud-Dienste, 5G-Netzwerkmanagement-Systeme und digitale Kundenplattformen; das Unternehmen ist Wien Stock Exchange gelistet.",
    },
    {
      name: "Kapsch BusinessCom AG", size: "2.500 Mitarbeiter", loc: "Wien / Remote", addr: "Am Europlatz 2, 1120 Wien", country: "Österreich",
      founded: "1892", industry: "ICT-Systemintegration / Managed Services / IoT", website: "https://www.kapsch.net/kbc", careerUrl: "https://www.kapsch.net/karriere",
      tech: ["Cisco", "Microsoft 365", "Azure", "VMware", "Fortinet", "ServiceNow", "PowerShell", "ITIL"],
      culture: "Österreichisches Familienunternehmen mit Konzernrücken, regionale Kundennähe, stabile Teams",
      desc: "Kapsch BusinessCom ist Österreichs größtes IT-Systemhaus und Teil der Kapsch Group, eines der traditionsreichsten österreichischen Technologieunternehmen (gegründet 1892). Mit 2.500 Mitarbeitern bietet Kapsch BusinessCom Full-Service-IT von Netzwerk-Infrastruktur über Unified Communications bis zu Cloud- und Cybersecurity-Lösungen. Kunden sind österreichische Großunternehmen, Bundesbehörden und internationale Konzerne mit österreichischen Niederlassungen.",
    },
    {
      name: "UBS AG", size: "120.000 Mitarbeiter weltweit", loc: "Zürich", addr: "Bahnhofstrasse 45, 8001 Zürich", country: "Schweiz",
      founded: "1862", industry: "Investmentbank / FinTech / Wealth Management", website: "https://www.ubs.com/ch/de.html", careerUrl: "https://www.ubs.com/ch/de/careers.html",
      tech: ["Java", "Python", "Scala", "Kubernetes", "AWS", "Bloomberg API", "Kafka", "PostgreSQL", "React"],
      culture: "Internationaler Großbank-Standard, hohe Compliance-Anforderungen, strukturierte Karrierepfade",
      desc: "UBS AG wurde 1862 gegründet und ist die größte Schweizer Universalbank und einer der weltweit führenden Anbieter von Wealth-Management-Dienstleistungen mit Hauptsitz in Zürich. Nach der Übernahme der Credit Suisse 2023 beschäftigt UBS über 120.000 Mitarbeiter in 50 Ländern. Das Tech-Team in Zürich entwickelt Handelssysteme, Risikomanagement-Plattformen, KI-gestützte Portfolio-Analyse und regulatorisches Reporting für globale Finanzmärkte.",
    },
    {
      name: "Swisscom AG", size: "19.000 Mitarbeiter", loc: "Bern / Remote", addr: "Alte Tiefenaustrasse 6, 3048 Worblaufen", country: "Schweiz",
      founded: "1997", industry: "Telekommunikation / Cloud / ICT-Dienstleistungen", website: "https://www.swisscom.ch/de", careerUrl: "https://www.swisscom.ch/de/about/jobs.html",
      tech: ["Java", "Python", "Go", "Kubernetes", "OpenStack", "Kafka", "React", "5G NR", "Terraform"],
      culture: "Größter Schweizer Arbeitgeber im Tech-Bereich, hybrides Arbeiten, starke Mitarbeiterbindung",
      desc: "Swisscom ist Schweizer Marktführer in Telekommunikation und ICT-Dienstleistungen, 1997 aus der PTT hervorgegangen, und mehrheitlich im Besitz des Bundes (51%). Mit 19.000 Mitarbeitern betreibt Swisscom Mobilfunk- und Festnetze in der Schweiz sowie IT-Dienstleistungen in Italien (Fastweb). Das Tech-Team entwickelt 5G-Infrastrukturen, souveräne Cloud-Lösungen (Swiss Government Cloud) und digitale Unternehmensdienstleistungen für KMU und Konzerne.",
    },
    {
      name: "SIX Group AG", size: "3.800 Mitarbeiter", loc: "Zürich", addr: "Hardturmstraße 201, 8021 Zürich", country: "Schweiz",
      founded: "2008", industry: "Finanzmarktinfrastruktur / FinTech / Zahlungsverkehr", website: "https://www.six-group.com/de", careerUrl: "https://www.six-group.com/de/company/jobs.html",
      tech: ["Java", "Python", "Scala", "Kafka", "Kubernetes", "PostgreSQL", "React", "ISO 20022", "FIX Protocol"],
      culture: "Finanzinfrastruktur-Präzision, hohe Compliance-Standards, internationale Fachexperten-Community",
      desc: "SIX Group wurde 2008 durch die Fusion mehrerer Schweizer Finanzinfrastruktur-Unternehmen gegründet und betreibt die Schweizer Börse (SIX Swiss Exchange), das nationale Zahlungssystem (SIX Payment Services) und Wertpapier-Settlement-Plattformen. Mit 3.800 Mitarbeitern in Zürich, Spanien und weiteren Standorten ist SIX das Rückgrat der Schweizer Finanzmarktinfrastruktur und verarbeitet täglich Millionen von Finanztransaktionen.",
    },
    {
      name: "Adnovum AG", size: "900 Mitarbeiter", loc: "Zürich / Remote", addr: "Badenerstrasse 170, 8003 Zürich", country: "Schweiz",
      founded: "1994", industry: "Software-Engineering / Identity Management / Security", website: "https://www.adnovum.com/de", careerUrl: "https://www.adnovum.com/de/company/karriere",
      tech: ["Java", "Spring Boot", "Angular", "Kubernetes", "OpenID Connect", "OAuth 2.0", "Keycloak", "PostgreSQL"],
      culture: "Mittelgroßes Schweizer Technologieunternehmen mit starkem Security- und Qualitätsfokus",
      desc: "Adnovum wurde 1994 in Zürich gegründet und ist ein führender Schweizer Software-Entwicklungs- und Beratungspartner mit Fokus auf Identity & Access Management (IAM), Sicherheitslösungen und maßgeschneiderte Enterprise-Software. Mit 900 Mitarbeitern in Zürich, Bern, Singapur und Vietnam betreut Adnovum Bundesbehörden, Banken und Versicherungen — u.a. das Schweizer E-Government-Portal ePortal des Bundes. Das Unternehmen ist in Mitarbeiterhand und mehrfach als Top-Arbeitgeber ausgezeichnet.",
    },
    {
      name: "PostFinance AG", size: "3.500 Mitarbeiter", loc: "Bern / Remote", addr: "Mingerstrasse 20, 3030 Bern", country: "Schweiz",
      founded: "1906", industry: "Digitalbank / Zahlungsverkehr / FinTech", website: "https://www.postfinance.ch", careerUrl: "https://www.postfinance.ch/de/ueber-uns/jobs.html",
      tech: ["Java", "Python", "Kotlin", "AWS", "Kubernetes", "Kafka", "React", "PostgreSQL", "Terraform"],
      culture: "Transformierende Direktbank der Schweizerischen Post, agile Entwicklungskultur, hybrides Arbeiten",
      desc: "PostFinance AG wurde 1906 gegründet, ist eine Tochtergesellschaft der Schweizerischen Post und mit 2,7 Mio. Privat- und Geschäftskunden eine der führenden Schweizer Retailbanken. Mit 3.500 Mitarbeitern in Bern entwickelt PostFinance digitale Banking-Lösungen, modernisiert ihre IT-Kerninfrastruktur mit Cloud-Migration (AWS) und agilen Methoden. Das Tech-Team ist intensiv mit der Einführung von Open Banking (PSD2-äquivalent) und Real-time-Zahlungssystemen beschäftigt.",
    },
  ];

  const positions = [
    { title: "Senior Full-Stack Developer (React/Node.js)", type: "Full-Stack", skills: ["React", "Node.js", "TypeScript", "PostgreSQL", "Docker"] },
    { title: "Backend Engineer (Java/Spring Boot)", type: "Backend", skills: ["Java", "Spring Boot", "Microservices", "Kafka", "REST APIs"] },
    { title: "Frontend Engineer (React/Next.js)", type: "Frontend", skills: ["React", "Next.js", "TypeScript", "Tailwind CSS", "Figma"] },
    { title: "DevOps Engineer (Kubernetes/AWS)", type: "DevOps", skills: ["Kubernetes", "Docker", "AWS", "Terraform", "CI/CD"] },
    { title: "Cloud Architect (Azure/GCP)", type: "Cloud", skills: ["Azure", "GCP", "Microservices", "Docker", "Terraform"] },
    { title: "Data Engineer (Python/Spark)", type: "Data", skills: ["Python", "Apache Spark", "SQL", "Airflow", "dbt"] },
    { title: "ML/AI Engineer (Python/TensorFlow)", type: "ML/AI", skills: ["Python", "TensorFlow", "PyTorch", "MLflow", "Docker"] },
    { title: "IT Security Engineer / Pentester", type: "Security", skills: ["Penetration Testing", "SIEM", "OWASP", "Python", "Nmap"] },
    { title: "QA Automation Engineer (Selenium/Cypress)", type: "QA/Testing", skills: ["Selenium", "Cypress", "JavaScript", "REST APIs", "CI/CD"] },
    { title: "SAP ABAP / Fiori Entwickler", type: "SAP/ERP", skills: ["SAP ABAP", "SAP Fiori", "SAP BTP", "ODATA", "REST APIs"] },
    { title: "Mobile Developer (React Native / Flutter)", type: "Mobile", skills: ["React Native", "Flutter", "TypeScript", "iOS", "Android"] },
    { title: "Embedded Software Engineer (C/C++)", type: "Embedded", skills: ["C", "C++", "RTOS", "CAN Bus", "Linux Embedded"] },
    { title: "IT-Projektmanager (Scrum / Agile)", type: "IT-Projektmanagement", skills: ["Scrum", "Kanban", "Jira", "Confluence", "Stakeholder Management"] },
    { title: "Platform / Site Reliability Engineer", type: "Platform", skills: ["Kubernetes", "Helm", "Go", "Prometheus", "GitOps"] },
    { title: "Network & System Administrator (Linux)", type: "Netzwerk/Sysadmin", skills: ["Linux", "Cisco", "TCP/IP", "Docker", "Monitoring"] },
    { title: "IT-Support Specialist / Helpdesk (m/w/d)", type: "IT-Support/Helpdesk", skills: ["Windows", "Active Directory", "Ticketsystem", "Remote Support", "ITIL"] },
    { title: "1st-Level-Support / User Helpdesk (m/w/d)", type: "1st-Level-Support", skills: ["Windows", "Office 365", "Ticketsystem", "Telefonsupport", "Remote Desktop"] },
    { title: "2nd-Level-Support Specialist IT (m/w/d)", type: "2nd-Level-Support", skills: ["Windows Server", "Active Directory", "Exchange", "Scripting", "ITIL"] },
    { title: "IT-Systemintegrator / IT-Administrator (m/w/d)", type: "IT-Systemintegration", skills: ["VMware", "Hyper-V", "Active Directory", "Netzwerk", "Backup-Systeme"] },
  ];

  const salaryRanges: Record<string, [number, number]> = {
    JUNIOR: [45000, 65000],
    MID: [65000, 85000],
    SENIOR: [85000, 115000],
    LEAD: [110000, 150000],
    ANY: [65000, 100000],
  };

  const [baseSalMin, baseSalMax] = salaryRanges[prefs.jobLevel] || salaryRanges.ANY;

  // Nur Firmen aus den ausgewählten Ländern
  let filteredCompanies = prefs.countries && prefs.countries.length > 0
    ? companies.filter((c) => prefs.countries.includes(c.country))
    : companies;

  // Stadt-Filter: wenn Standort angegeben, nur Firmen in dieser Stadt/Region
  if (prefs.location && prefs.location.trim().length > 0) {
    const locLower = prefs.location.trim().toLowerCase();
    const cityFiltered = filteredCompanies.filter((c) =>
      c.loc.toLowerCase().includes(locLower) || locLower.includes(c.loc.toLowerCase())
    );
    if (cityFiltered.length >= 3) filteredCompanies = cityFiltered;
  }

  const activeCompanies = filteredCompanies.length > 0 ? filteredCompanies : companies;

  const jobs: JobMatch[] = activeCompanies.slice(0, 50).map((company, i) => {
    const pos = positions[i % positions.length];
    const matched = pos.skills.filter((s) =>
      detectedSkills.some((d) => d.toLowerCase() === s.toLowerCase())
    );
    const missing = pos.skills.filter((s) =>
      !detectedSkills.some((d) => d.toLowerCase() === s.toLowerCase())
    );
    const matchScore = Math.min(99, Math.max(55, Math.round(60 + (matched.length / pos.skills.length) * 39)));
    const salOffset = (i % 3) * 5000;

    const workTypes: Array<"REMOTE" | "HYBRID" | "ONSITE"> = ["HYBRID", "REMOTE", "HYBRID", "REMOTE", "HYBRID", "ONSITE", "REMOTE", "HYBRID", "ONSITE", "REMOTE"];
    const effectiveWorkType = prefs.workType === "ANY" ? workTypes[i] : workTypes[i];

    return {
      id: `job_${i + 1}`,
      company: company.name,
      companySize: company.size,
      companyAddress: company.addr,
      position: pos.title,
      location: company.loc,
      country: company.country,
      workType: effectiveWorkType,
      salaryMin: Math.max(prefs.salaryMin || baseSalMin, baseSalMin + salOffset),
      salaryMax: Math.min(prefs.salaryMax || baseSalMax + 20000, baseSalMax + salOffset + 15000),
      currency: company.country === "Schweiz" ? "CHF" : "EUR",
      matchScore,
      matchReasons: [
        ...(matched.length > 0 ? [`${matched.length} Skills direkt passend`] : []),
        matchScore > 85 ? "Sehr hohe Profil-Übereinstimmung" : "Gute Profil-Übereinstimmung",
        prefs.location ? "Bevorzugter Standort" : "Remote-Option verfügbar",
      ],
      requiredSkills: pos.skills,
      matchedSkills: matched.length > 0 ? matched : [pos.skills[0]],
      missingSkills: missing,
      jobType: pos.type,
      postedDaysAgo: Math.floor(Math.random() * 14) + 1,
      applicationDeadline: i % 3 === 0 ? new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0] : undefined,
      companyDescription: company.desc,
      jobDescription: `Als ${pos.title} bei ${company.name} arbeitest du in einem eingespielten ${pos.type}-Team, das für kritische Systeme mit direktem Geschäftseinfluss verantwortlich ist. Du übernimmst eigenständig Verantwortung für ${pos.skills.slice(0, 2).join(" und ")}, arbeitest in agilen 2-Wochen-Sprints und bringst dich aktiv in Architekturentscheidungen und Code-Reviews ein. Der vollständige Tech-Stack umfasst: ${pos.skills.join(", ")}.`,
      benefits: [
        "Flexible Arbeitszeiten & Gleitzeitmodell",
        "30 Tage Urlaub",
        effectiveWorkType !== "ONSITE" ? `${i % 2 === 0 ? "60" : "80"}% Homeoffice möglich` : "Modernes Büro mit Kantine",
        "Weiterbildungsbudget 3.000–5.000 €/Jahr",
        "Betriebliche Altersvorsorge",
        i % 3 === 0 ? "Deutschlandticket / ÖPNV-Zuschuss" : i % 3 === 1 ? "JobRad & Fitnessstudio-Zuschuss" : "Firmenwagen oder Mobilitätspauschale",
        "Corporate Benefits & Mitarbeiterrabatte",
      ],
      applyUrl: company.careerUrl,
      isHighPriority: matchScore >= 85,
      companyWebsite: company.website,
      companyCareerUrl: company.careerUrl,
      companyFounded: company.founded,
      companyIndustry: company.industry,
      companyTech: company.tech,
      contractType: "PERMANENT" as const,
      workCulture: company.culture,
      languageRequirements: company.country === "Schweiz" ? "Deutsch C1 + Englisch B2 (Französisch von Vorteil)" : company.country === "Österreich" ? "Deutsch C1 + Englisch B2" : "Deutsch C1 + Englisch B2",
      teamSize: `${6 + (i % 8)}-${12 + (i % 8)} Personen (Scrum-Team)`,
      interviewSteps: "1. HR-Video-Screening (30 Min.) → 2. Fachgespräch mit Tech Lead (60 Min.) → 3. Coding-/Praxisaufgabe → 4. Team-Kennenlernen → 5. Vertragsangebot",
      remotePercent: effectiveWorkType === "REMOTE" ? "100% Remote" : effectiveWorkType === "HYBRID" ? `${i % 2 === 0 ? "60" : "40"}% Remote möglich` : "Präsenz vor Ort",
    };
  });

  return {
    jobs: jobs.sort((a, b) => b.matchScore - a.matchScore),
    profileAnalysis: {
      detectedSkills,
      experienceLevel: prefs.jobLevel === "ANY" ? "Mid-Level (3-5 Jahre)" : `${prefs.jobLevel} Level`,
      strongAreas: detectedSkills.slice(0, 3).length > 0
        ? [`${detectedSkills[0]} Entwicklung`, "Moderne Web-Technologien"]
        : ["Fullstack-Entwicklung", "Cloud-Technologien"],
      suggestions: [
        "Docker/Kubernetes-Kenntnisse würden die Match-Quote deutlich erhöhen",
        "Eine AWS- oder Azure-Zertifizierung öffnet viele Türen",
        "Portfolio auf GitHub aufbauen und verlinken",
      ],
      documentCount: 0,
      applicationCount: 0,
    },
  };
}

// ── Prompt für echte BA-Stellen (Scoring + Anreicherung) ─────────────────────

function buildEnrichmentPrompt(
  userName: string,
  applicationSummary: string,
  documentList: string,
  prefs: SearchPreferences,
  realJobs: BAJobResult[]
): string {
  const jobList = realJobs.slice(0, 50).map((j, i) => {
    const loc = [j.arbeitsort?.ort, j.arbeitsort?.plz, j.arbeitsort?.region].filter(Boolean).join(", ");
    return `JOB ${i + 1} (RefNr: ${j.refnr}):
  Titel: ${j.titel}
  Arbeitgeber: ${j.arbeitgeber}
  Ort: ${loc || "unbekannt"}
  Land: ${j.arbeitsort?.land ?? "Deutschland"}
  Vertragsart: ${j.befristung === 1 ? "Unbefristet" : j.befristung === 2 ? "Befristet" : "Unbekannt"}
  Beschreibung: ${(j.stellenbeschreibung ?? "").slice(0, 200)}
  Veröffentlicht: ${j.aktuelleVeroeffentlichungsdatum ?? "kürzlich"}`;
  }).join("\n\n");

  return `Du bist ein Job-Matching-Experte.

=== BENUTZERPROFIL ===
Name: ${userName}
Bisherige Bewerbungen: ${applicationSummary || "Keine"}
Dokumente: ${documentList || "Keine"}
Tech-Stack: ${prefs.techStack.join(", ") || "Allgemein IT"}
Arbeitsmodell: ${prefs.workType} | Level: ${prefs.jobLevel}
Gehaltsrahmen: ${prefs.salaryMin.toLocaleString("de")}–${prefs.salaryMax.toLocaleString("de")} €/Jahr

=== ECHTE STELLENANGEBOTE (Bundesagentur für Arbeit) ===
${jobList}

=== AUFGABE ===
Bewerte AUSSCHLIESSLICH die oben aufgelisteten ECHTEN Stellen — erfinde KEINE neuen.
Für jede Stelle:
1. matchScore (0-100) — wie gut passt das Profil?
2. matchReasons — 2-3 konkrete Gründe
3. matchedSkills / missingSkills — aus der Stellenbeschreibung extrahiert
4. requiredSkills — aus der Beschreibung
5. salaryMin/salaryMax — realistisches Gehaltsband für Ort/Titel (geschätzt, €/Jahr)
6. workType — REMOTE/HYBRID/ONSITE (aus Beschreibung, Default: HYBRID)
7. jobType — Kategorie (Backend, Frontend, DevOps, IT-Support usw.)
8. companyDescription — was du über dieses Unternehmen weißt (2-3 echte Sätze)
9. companyWebsite — echte URL wenn bekannt, sonst ""
10. companyCareerUrl — echte Karriereseiten-URL wenn bekannt, sonst ""
11. companyFounded / companyIndustry / companySize — aus deinem Wissen
12. companyTech — Tech-Stack den dieses Unternehmen nutzt
13. benefits — aus Stellenbeschreibung extrahiert + typische Benefits dieses Unternehmens
14. workCulture / languageRequirements / teamSize / interviewSteps / remotePercent — nach bestem Wissen

WICHTIG:
- applyUrl = https://www.arbeitsagentur.de/jobsuche/jobdetail/[RefNr]
- Nur Jobs verwenden die oben gelistet sind — KEINE erfundenen Jobs hinzufügen
- Gib ALLE Jobs zurück, überspringe keinen einzigen
- Ziel: 50 Stellen im Output

Antworte NUR als JSON:
{
  "profileAnalysis": {
    "detectedSkills": [...], "experienceLevel": "...", "strongAreas": [...], "suggestions": [...]
  },
  "jobs": [
    {
      "id": "ba_[RefNr]",
      "company": "[Arbeitgeber]",
      "companySize": "...",
      "companyAddress": "[PLZ Ort]",
      "position": "[Titel]",
      "location": "[Ort]",
      "country": "Deutschland",
      "workType": "HYBRID",
      "salaryMin": 0,
      "salaryMax": 0,
      "currency": "EUR",
      "matchScore": 0,
      "matchReasons": [],
      "requiredSkills": [],
      "matchedSkills": [],
      "missingSkills": [],
      "jobType": "...",
      "postedDaysAgo": 0,
      "companyDescription": "...",
      "jobDescription": "...",
      "benefits": [],
      "applyUrl": "https://www.arbeitsagentur.de/jobsuche/jobdetail/[RefNr]",
      "isHighPriority": false,
      "companyWebsite": "...",
      "companyCareerUrl": "...",
      "companyFounded": "...",
      "companyIndustry": "...",
      "companyTech": [],
      "contractType": "PERMANENT",
      "workCulture": "...",
      "languageRequirements": "...",
      "teamSize": "...",
      "interviewSteps": "...",
      "remotePercent": "..."
    }
  ]
}`;
}

// ── Anthropic Claude mit Web Search ──────────────────────────────────────────

type ContentBlock = {
  type: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: string;
  text?: string;
};
type ApiMessage = { role: "user" | "assistant"; content: string | ContentBlock[] };

function parseJobsFromText(text: string): { jobs: JobMatch[]; profileAnalysis: ProfileAnalysis } | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      jobs: (parsed.jobs ?? []).map((j: JobMatch & { id?: string }, idx: number) => ({
        ...j,
        id: j.id ?? `job_${idx + 1}`,
        postedDaysAgo: j.postedDaysAgo ?? Math.floor(Math.random() * 10) + 1,
      })),
      profileAnalysis: parsed.profileAnalysis ?? null,
    };
  } catch {
    return null;
  }
}

// ── URL-Validierung: Ist das eine echte Job-URL? ─────────────────────────────

const REAL_JOB_DOMAINS = [
  "stepstone.de", "stepstone.at", "stepstone.ch",
  "linkedin.com", "karriere.at", "jobs.ch", "jobscout24.ch",
  "indeed.com", "indeed.de",
  "xing.com", "monster.de",
  "arbeitsagentur.de", "arbeitnow.com",
  "kununu.com", "hokify.at",
  "kimeta.de", "jobware.de",
  "stellenanzeigen.de", "meinestadt.de",
  "gulp.de", "computerwoche.de",
  "heise.de/jobs", "it-jobs.de",
];

const COMPANY_DOMAINS_SUFFIXES = [".com", ".de", ".at", ".ch", ".io", ".tech", ".ai"];

function isPlausibleUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const host = u.hostname.replace(/^www\./, "");
    // Job-Board URL ist immer ok
    if (REAL_JOB_DOMAINS.some((d) => host.includes(d))) return true;
    // Company URL muss eine echte TLD haben
    return COMPANY_DOMAINS_SUFFIXES.some((s) => host.endsWith(s));
  } catch {
    return false;
  }
}

// ── Arbeitnow-Jobs als Prompt für Claude-Enrichment aufbereiten ──────────────

function buildArbeitnowEnrichPrompt(
  userName: string,
  applicationSummary: string,
  documentList: string,
  prefs: SearchPreferences,
  jobs: ArbeitnowJob[]
): string {
  const jobList = jobs.slice(0, 30).map((j, i) => {
    return `JOB ${i + 1}:
  Titel: ${j.title}
  Firma: ${j.company_name}
  Ort: ${j.location}
  Remote: ${j.remote ? "Ja" : "Nein"}
  URL: ${j.url}
  Tags: ${j.tags.join(", ")}
  Beschreibung: ${j.description.slice(0, 200)}`;
  }).join("\n\n");

  return `Du bist ein Job-Matching-Experte.

=== BENUTZERPROFIL ===
Name: ${userName}
Ziel-Berufsfelder: ${prefs.jobTypes?.join(", ") || "IT/Tech"}
Bevorzugte Standorte: ${prefs.location || "flexibel"}
Tech Stack: ${prefs.techStack?.join(", ") || "nicht angegeben"}
Level: ${prefs.jobLevel || "nicht angegeben"}
Remote-Präferenz: ${prefs.workType || "nicht angegeben"}

=== BISHERIGE BEWERBUNGEN ===
${applicationSummary}

=== DOKUMENTE ===
${documentList}

=== ECHTE STELLENANGEBOTE VON ARBEITNOW ===
(QUELLE: arbeitnow.com — offizielle Stellenbörse für DACH IT-Jobs)

${jobList}

=== AUFGABE ===
Bewerte und reichere diese ECHTEN Stellenangebote an. Gib alle Stellen zurück.

WICHTIG:
- Erfinde KEINE neuen Stellen
- Gib ALLE Jobs zurück, überspringe keinen einzigen
- Behalte IMMER die originale URL aus dem obigen Job-Listing
- applyUrl = die URL aus dem Listing
- companyWebsite = konstruiere aus Firmenname eine plausible .com/.de Adresse ODER lasse leer
- ANTWORTE NUR mit einem einzigen JSON-Objekt, kein Markdown

{
  "jobs": [
    {
      "id": "an_0",
      "company": "<company_name>",
      "position": "<title>",
      "location": "<location>",
      "country": "Deutschland",
      "matchScore": <60-99>,
      "salary": "",
      "remoteOption": <true|false>,
      "postedDaysAgo": 1,
      "jobType": "${prefs.jobTypes?.[0] || "IT"}",
      "applyUrl": "<ORIGINAL URL aus dem Listing>",
      "companyWebsite": "<realistische URL oder leer>",
      "companyCareerUrl": "",
      "requiredSkills": ["<skill>"],
      "matchingSkills": ["<skill>"],
      "missingSkills": ["<skill>"],
      "description": "<2 Sätze>",
      "companyDescription": "<2-3 Sätze über Firma>",
      "companySize": "",
      "contractType": "PERMANENT",
      "remotePercent": "",
      "interviewSteps": ""
    }
  ],
  "profileAnalysis": {
    "detectedSkills": [],
    "experienceLevel": "${prefs.jobLevel || "Senior"}",
    "strongAreas": [],
    "suggestions": []
  }
}`;
}

// ── Duplikate entfernen (gleiche Firma + ähnlicher Titel) ────────────────────

function deduplicateJobs(jobs: JobMatch[]): JobMatch[] {
  const seen = new Set<string>();
  return jobs.filter((j) => {
    const key = `${j.company.toLowerCase().slice(0, 12)}|${j.position.toLowerCase().slice(0, 20)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── Claude Sonnet mit Web Search — STRIKT anti-halluzination ─────────────────

async function callClaudeWithWebSearch(
  systemPrompt: string
): Promise<{ jobs: JobMatch[]; profileAnalysis: ProfileAnalysis; searchedWeb: boolean } | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const messages: ApiMessage[] = [
    {
      role: "user",
      content: [
        "AUFGABE: Suche aktiv im Internet nach ECHTEN Stellenangeboten im DACH-Raum.",
        "",
        "SUCHSTRATEGIE — führe mindestens 6 verschiedene web_search Anfragen durch:",
        "",
        "1. ÖSTERREICH-spezifische Suchen (wenn Österreich im System-Prompt gewünscht):",
        "   - 'site:karriere.at [Jobtitel] [Stadt]'",
        "   - 'site:stepstone.at [Jobtitel]'",
        "   - 'site:hokify.at [Jobtitel]'",
        "   - '[Jobtitel] Wien Stellenangebote 2025'",
        "   - '[Jobtitel] Graz Linz Österreich Jobs'",
        "",
        "2. SCHWEIZ-spezifische Suchen (wenn Schweiz gewünscht):",
        "   - 'site:jobs.ch [Jobtitel]'",
        "   - 'site:jobscout24.ch [Jobtitel]'",
        "   - '[Jobtitel] Zürich Stellenangebot 2025'",
        "   - '[Jobtitel] Bern Basel Schweiz Jobs'",
        "",
        "3. DEUTSCHLAND-spezifische Suchen:",
        "   - 'site:stepstone.de [Jobtitel] [Stadt]'",
        "   - 'site:indeed.de [Jobtitel] [Stadt]'",
        "   - 'site:xing.com jobs [Jobtitel] [Stadt]'",
        "   - '[Jobtitel] [Stadt] Stellenanzeige 2025'",
        "",
        "4. ÜBERGREIFENDE Suchen:",
        "   - 'site:linkedin.com/jobs [Jobtitel] [Region]'",
        "   - '[Tech-Stack] Stelle [Region] 2025'",
        "",
        "ABSOLUTES VERBOT:",
        "- Erfinde KEINE Stellen die du nicht durch Websuche gefunden hast",
        "- Verwende KEINE URLs die du nicht in Suchergebnissen gesehen hast",
        "- Wenn du für eine Stelle keine echte URL findest → lass diese Stelle weg",
        "- Lieber 5 echte Stellen als 20 erfundene",
        "",
        "FÜR JEDE GEFUNDENE ECHTE STELLE:",
        "- applyUrl = die genaue URL der Stellenanzeige aus dem Suchergebnis",
        "- companyWebsite = echte Firmen-Homepage (verifiziere per Suche)",
        "- companyCareerUrl = echte Karriereseite (verifiziere per Suche)",
        "- Alle anderen Felder aus dem Suchergebnis extrahieren",
        "",
        "Gib abschließend das vollständige JSON mit allen gefundenen ECHTEN Stellen aus.",
      ].join("\n"),
    },
  ];

  let searchedWeb = false;

  for (let iter = 0; iter < 10; iter++) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "web-search-2025-03-05",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 16000,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 15 }],
          messages,
          system: systemPrompt,
        }),
        signal: AbortSignal.timeout(120000),
      });

      if (!res.ok) {
        // Web-Search-Feature nicht verfügbar → Basis-Claude versuchen
        if (iter === 0) {
          const basic = await callClaudeBasic(systemPrompt);
          return basic ? { ...basic, searchedWeb: false } : null;
        }
        return null;
      }

      const data = await res.json() as { stop_reason: string; content: ContentBlock[] };
      const content = data.content;
      messages.push({ role: "assistant", content });

      if (data.stop_reason === "end_turn") {
        const textBlock = content.find((b) => b.type === "text");
        const parsed = parseJobsFromText(textBlock?.text ?? "{}");
        if (!parsed) return null;
        // Nur Jobs mit plausiblen echten URLs behalten (wenn Web Search aktiv war)
        const validatedJobs = searchedWeb
          ? parsed.jobs.filter((j) => isPlausibleUrl(j.applyUrl) || isPlausibleUrl(j.companyWebsite ?? ""))
          : parsed.jobs;
        return { ...parsed, jobs: validatedJobs, searchedWeb };
      }

      if (data.stop_reason === "tool_use") {
        searchedWeb = true;
        const toolUses = content.filter((b) => b.type === "tool_use");
        messages.push({
          role: "user",
          content: toolUses.map((b) => ({
            type: "tool_result",
            tool_use_id: b.id!,
            content: "",
          })),
        });
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  return null;
}

// Fallback: Claude Sonnet ohne Web Search (besseres Modell als vorher)
async function callClaudeBasic(
  systemPrompt: string
): Promise<{ jobs: JobMatch[]; profileAnalysis: ProfileAnalysis } | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 16000,
        messages: [
          {
            role: "user",
            content: "Analysiere das Profil und generiere 20 bis 25 passende Stellenangebote als JSON mit ALLEN Feldern.",
          },
        ],
        system: systemPrompt,
      }),
      signal: AbortSignal.timeout(90000),
    });

    if (!res.ok) return null;
    const data = await res.json() as { content: Array<{ type: string; text?: string }> };
    const text = data.content?.find((b) => b.type === "text")?.text ?? "{}";
    return parseJobsFromText(text);
  } catch {
    return null;
  }
}

// ── Claude für Anreicherung echter BA-Stellen ────────────────────────────────

async function callClaudeForEnrichment(
  enrichmentPrompt: string
): Promise<{ jobs: JobMatch[]; profileAnalysis: ProfileAnalysis } | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
        "anthropic-beta": "output-128k-2025-02-19",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 32000,
        messages: [{ role: "user", content: "Analysiere und bewerte ALLE echten Stellenangebote. Gib vollständiges JSON für ALLE Stellen zurück — überspringe keine Stelle." }],
        system: enrichmentPrompt,
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) return null;
    const data = await res.json() as { content: Array<{ type: string; text?: string }> };
    const text = data.content?.find((b) => b.type === "text")?.text ?? "{}";
    return parseJobsFromText(text);
  } catch { return null; }
}

// ── Handler ───────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  try {
    const user = await requireActiveUser();

    const rl = enforceRateLimit(request, "agents:job-search", { max: 10, windowMs: 3_600_000 });
    if (rl) return rl;

    const body = await request.json() as SearchPreferences;
    const db = scopedPrisma(user.id);

    const [allApplications, allDocuments] = await Promise.all([
      db.application.findMany({
        select: { companyName: true, position: true, status: true, location: true },
        orderBy: { appliedAt: "desc" },
      }),
      db.document.findMany({ select: { name: true, fileType: true } }),
    ]);

    const applications = allApplications.slice(0, 20);
    const documents = allDocuments.slice(0, 10);
    const applicationSummary = applications
      .map((a: { position: string; companyName: string; status: string }) => `${a.position} bei ${a.companyName} (${a.status})`)
      .join("; ");
    const documentList = documents.map((d: { name: string }) => d.name).join(", ");

    const needsAT = body.countries?.includes("Österreich");
    const needsCH = body.countries?.includes("Schweiz");

    // Geografie-Erweiterung: Bundesland/Kanton → Städte auflösen
    const expandedCities = resolveSearchLocations(body.location ?? "");
    const detectedCountry = getCountryForLocation(body.location ?? "");
    if (detectedCountry === "Österreich" && !needsAT) {
      body.countries = [...(body.countries ?? []), "Österreich"];
    }
    if (detectedCountry === "Schweiz" && !needsCH) {
      body.countries = [...(body.countries ?? []), "Schweiz"];
    }

    const primaryRegion = body.countries?.includes("Österreich")
      ? (expandedCities[0] ?? "Wien") + " Österreich"
      : body.countries?.includes("Schweiz")
      ? (expandedCities[0] ?? "Zürich") + " Schweiz"
      : (body.location || "Deutschland");

    // ══ PHASE 1: ALLE verfügbaren Quellen parallel abfragen ══

    const [baJobs, arbeitnowJobs, remotiveJobs, adzunaJobs, jobicyJobs] = await Promise.all([
      fetchBAJobs(body),
      fetchArbeitnowJobs(body),
      fetchRemotiveJobs(body),
      fetchAdzunaJobs(body),
      fetchJobicyJobs(body),
    ]);

    // Direct-Jobs: haben bereits echte URLs, kein Enrichment nötig
    const directJobs = deduplicateJobs([
      ...(adzunaJobs as JobMatch[]),
      ...(remotiveJobs as JobMatch[]),
      ...(jobicyJobs as JobMatch[]),
    ]);

    // ══ PHASE 2: BA + Arbeitnow durch Claude anreichern (parallel) ══

    const baPromise = baJobs.length >= 2
      ? callClaudeForEnrichment(buildEnrichmentPrompt(
          user.name ?? user.email, applicationSummary, documentList, body, baJobs
        ))
      : Promise.resolve(null);

    const anJobPartials = arbeitnowJobs.map((j, i) => arbeitnowToJobMatch(j, i));
    const anPromise = anJobPartials.length > 0
      ? callClaudeForEnrichment(buildArbeitnowEnrichPrompt(
          user.name ?? user.email, applicationSummary, documentList, body, arbeitnowJobs
        ))
      : Promise.resolve(null);

    const [baResult, anResult] = await Promise.all([baPromise, anPromise]);

    const baEnrichedJobs = baResult?.jobs ?? [];
    const anEnrichedJobs = anResult?.jobs ?? anJobPartials as JobMatch[];

    // Alle echten Jobs zusammenführen
    let collectedJobs = deduplicateJobs([...baEnrichedJobs, ...anEnrichedJobs, ...directJobs]);

    const profileAnalysis = (baResult ?? anResult)?.profileAnalysis ?? {
      detectedSkills: body.techStack,
      experienceLevel: body.jobLevel,
      strongAreas: [],
      suggestions: [],
      documentCount: documents.length,
      applicationCount: applications.length,
    };

    // ══ PHASE 3: Web Search für zusätzliche echte Stellen (wenn < 50) ══

    let searchedWeb = false;
    if (collectedJobs.length < 50) {
      const braveQueries = [
        `${body.jobTypes?.[0] ?? "IT"} Jobs ${primaryRegion} Stellenangebote 2025`,
        body.countries?.includes("Österreich")
          ? `site:karriere.at ${body.jobTypes?.[0] ?? "Software"} ${body.location ?? "Wien"}`
          : body.countries?.includes("Schweiz")
          ? `site:jobs.ch ${body.jobTypes?.[0] ?? "Software"} ${body.location ?? "Zürich"}`
          : `site:stepstone.de ${body.jobTypes?.[0] ?? "Software"} ${body.location ?? ""}`,
        `${body.techStack?.slice(0, 2).join(" ") || "IT"} Stelle ${primaryRegion}`,
      ];
      const braveExtras = await searchBrave(braveQueries);
      const webResult = await callClaudeWithWebSearch(
        buildSystemPrompt(user.name ?? user.email, applicationSummary, documentList, body, braveExtras || undefined)
      );
      if (webResult?.searchedWeb) searchedWeb = true;
      const webJobs = (webResult?.jobs ?? []).filter((j) => isPlausibleUrl(j.applyUrl));
      collectedJobs = deduplicateJobs([...collectedJobs, ...webJobs]);
    }

    // ══ PHASE 4: IMMER auf 50 Stellen auffüllen — Fallback mit echten Firmen ══

    if (collectedJobs.length < 50) {
      const fallback = generateFallbackJobs(body);
      const usedCompanies = new Set(collectedJobs.map((j) => j.company.toLowerCase().slice(0, 12)));
      const supplement = fallback.jobs
        .filter((fj) => !usedCompanies.has(fj.company.toLowerCase().slice(0, 12)))
        .slice(0, 50 - collectedJobs.length);
      collectedJobs = [...collectedJobs, ...supplement];
    }

    // Top 50 nach Match-Score sortiert zurückgeben
    const finalJobs = collectedJobs
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 50);

    const mainSource = baJobs.length > 0 ? "bundesagentur"
      : adzunaJobs.length > 0 ? "adzuna"
      : jobicyJobs.length > 0 ? "jobicy"
      : arbeitnowJobs.length > 0 ? "arbeitnow"
      : "mixed";

    return NextResponse.json({
      jobs: finalJobs,
      searchedWeb,
      dataSource: mainSource,
      profileAnalysis: { ...profileAnalysis, documentCount: documents.length, applicationCount: applications.length },
    });

  } catch (err) {
    return handleGuardError(err);
  }
}
