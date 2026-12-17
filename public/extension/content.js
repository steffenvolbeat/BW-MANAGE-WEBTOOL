// BW-Manage Job Importer – Content Script
// Läuft auf jeder Seite und extrahiert Stellenanzeigen-Daten

"use strict";

/* ─── DOM-Helfer ──────────────────────────────────────────────────────────── */

function q(selector, root) {
  return (root || document).querySelector(selector)?.innerText?.trim() ?? "";
}

function qa(selectors, root) {
  for (const s of selectors) {
    const t = q(s, root);
    if (t) return t;
  }
  return "";
}

function qAttr(selector, attr, root) {
  return (root || document).querySelector(selector)?.[attr]?.trim() ?? "";
}

/* ─── Extraktoren pro Plattform ───────────────────────────────────────────── */

function extractLinkedIn() {
  return {
    title: qa([
      ".job-details-jobs-unified-top-card__job-title h1",
      ".jobs-unified-top-card__job-title h1",
      ".topcard__title",
      "h1"
    ]),
    company: qa([
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".topcard__org-name-link",
      ".jobs-unified-top-card__company-name"
    ]),
    location: qa([
      ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
      ".jobs-unified-top-card__workplace-type",
      ".topcard__flavor--bullet",
      ".jobs-unified-top-card__bullet"
    ]),
    description: qa([
      ".jobs-description__content .jobs-box__html-content",
      ".show-more-less-html__markup",
      ".jobs-description-content__text"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractIndeed() {
  return {
    title: qa([
      'h1[data-testid="jobsearch-JobInfoHeader-title"]',
      "h1.jobsearch-JobInfoHeader-title",
      "h1"
    ]),
    company: qa([
      '[data-testid="inlineHeader-companyName"] a',
      ".icl-u-lg-mr--sm",
      '[data-testid="jobsearch-CompanyInfoContainer"] span'
    ]),
    location: qa([
      '[data-testid="job-location"]',
      '[data-testid="inlineHeader-companyLocation"]',
      ".jobsearch-JobInfoHeader-subtitle .css-1f5dv3m"
    ]),
    salary: qa(['[data-testid="attribute_snippet_testid"]', ".salary-snippet"]),
    description: qa([
      ".jobsearch-jobDescriptionText",
      "#jobDescriptionText",
      ".jobsearch-JobComponent-description"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractStepstone() {
  return {
    title: qa([
      'h1[data-testid="job-header-title"]',
      ".listing__header-title",
      "h1"
    ]),
    company: qa([
      '[data-testid="job-header-company-name"]',
      ".listing__header-company-name a",
      ".company-name"
    ]),
    location: qa([
      '[data-testid="job-header-location"]',
      ".listing__header-company-location",
      ".location"
    ]),
    description: qa([
      ".listing__description",
      ".job-description-content",
      "[data-testid='job-description']"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractXing() {
  return {
    title: qa([
      ".job-ad-display__header h1",
      'h1[data-xds="BodyCopy"]',
      ".jobs-job-list-item__title",
      "h1"
    ]),
    company: qa([
      ".job-ad-display__company-name",
      ".employer-name",
      ".jobs-job-list-item__company"
    ]),
    location: qa([
      ".job-ad-display__location",
      ".location-item",
      ".jobs-job-list-item__location"
    ]),
    description: qa([
      ".job-ad-display__description",
      ".description-content",
      ".job-description"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractMonster() {
  return {
    title: qa(["h1.title", '[data-testid="jobTitle"]', ".job-title", "h1"]),
    company: qa(['[data-testid="company"]', ".company", ".company-name"]),
    location: qa(['[data-testid="location"]', ".location", ".job-location"]),
    description: qa([".job-description", "#jobDescription", ".job-description-body"]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractGlassdoor() {
  return {
    title: qa(['[data-test="job-title"]', ".job-title h1", "h1"]),
    company: qa(['[data-test="employer-name"]', ".employer-name"]),
    location: qa(['[data-test="location"]', ".location"]),
    description: qa([
      '[data-test="description"]',
      ".jobDescriptionContent",
      ".desc"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractJobsDe() {
  return {
    title: q("h1.job-header__title") || q("h1"),
    company: q(".job-header__company") || q(".company-name"),
    location: q(".job-header__location") || q(".location"),
    description: q(".job-description__text").slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractArbeitsagentur() {
  return {
    title: qa(['h1[tabindex="-1"]', ".detail-stellenangebote--titel h1", "h1"]),
    company: qa([".detail-arbeitgeber--name", ".arbeitgeber-name"]),
    location: qa([".detail-arbeitgeber--ort", ".ort"]),
    description: qa([
      ".detail-infos--anzeige",
      ".anzeige-inhalt",
      ".jobdetails-bereich"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractKarriereAt() {
  return {
    title: qa(["h1.m-jobsDetail__jobTitle", ".jobTitle", "h1"]),
    company: qa([
      ".m-jobsDetail__company .m-jobsDetail__text",
      ".company-name",
      ".employer"
    ]),
    location: qa([".m-jobsDetail__location", ".location", ".job-location"]),
    description: qa([
      ".m-jobsDetail__content",
      ".job-description",
      ".jobDescriptionBlock"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

function extractJobagentCh() {
  return {
    title: qa(["h1.job-title", ".JobDetail__title h1", ".job-header h1", "h1"]),
    company: qa([".JobDetail__company", ".company-name", ".employer"]),
    location: qa([".JobDetail__location", ".location"]),
    description: qa([
      ".JobDetail__description",
      ".job-description",
      ".stellenbeschreibung"
    ]).slice(0, 2000),
    applyUrl: location.href,
  };
}

/* ─── JSON-LD / Strukturierte Daten ──────────────────────────────────────── */

function extractFromJsonLd() {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      let data = JSON.parse(script.textContent ?? "");
      if (Array.isArray(data)) data = data.find((d) => d["@type"] === "JobPosting") ?? {};
      if (data["@type"] === "JobPosting") {
        const loc = data.jobLocation;
        const address = Array.isArray(loc) ? loc[0]?.address : loc?.address;
        return {
          title: data.title ?? "",
          company: data.hiringOrganization?.name ?? "",
          location: [
            address?.addressLocality,
            address?.addressRegion,
            address?.addressCountry
          ].filter(Boolean).join(", "),
          description: (typeof data.description === "string"
            ? data.description.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
            : ""
          ).slice(0, 2000),
          salary: (() => {
            const sal = data.baseSalary;
            if (!sal) return "";
            const v = sal.value;
            if (v?.minValue && v?.maxValue) return `${v.minValue}–${v.maxValue} ${sal.currency ?? ""}`;
            if (v?.value) return `${v.value} ${sal.currency ?? ""}`;
            return "";
          })(),
          jobType: Array.isArray(data.employmentType) ? data.employmentType.join(", ") : (data.employmentType ?? ""),
          applyUrl: data.url ?? data.sameAs ?? location.href,
        };
      }
    } catch {
      // ignorieren
    }
  }
  return null;
}

/* ─── Generischer Fallback ────────────────────────────────────────────────── */

function extractGeneric() {
  const title =
    document.querySelector("h1")?.innerText?.trim() ??
    document.title.split(/[-|–|:]/)[0].trim();

  const mainEl =
    document.querySelector("main, article, [role='main'], .job, .position, .vacancy") ??
    document.body;

  const paragraphs = Array.from(mainEl.querySelectorAll("p, li, dd"))
    .map((el) => el.innerText?.trim())
    .filter((t) => t && t.length > 15)
    .slice(0, 25)
    .join("\n");

  return {
    title,
    company: "",
    location: "",
    description: paragraphs.slice(0, 2000),
    applyUrl: location.href,
  };
}

/* ─── Hauptfunktion ───────────────────────────────────────────────────────── */

const SITE_EXTRACTORS = {
  "linkedin.com": extractLinkedIn,
  "indeed.com": extractIndeed,
  "indeed.de": extractIndeed,
  "indeed.at": extractIndeed,
  "indeed.ch": extractIndeed,
  "stepstone.de": extractStepstone,
  "stepstone.at": extractStepstone,
  "stepstone.ch": extractStepstone,
  "xing.com": extractXing,
  "monster.de": extractMonster,
  "monster.com": extractMonster,
  "monster.at": extractMonster,
  "glassdoor.de": extractGlassdoor,
  "glassdoor.com": extractGlassdoor,
  "glassdoor.at": extractGlassdoor,
  "jobs.de": extractJobsDe,
  "arbeitsagentur.de": extractArbeitsagentur,
  "jobboerse.arbeitsagentur.de": extractArbeitsagentur,
  "karriere.at": extractKarriereAt,
  "jobagent.ch": extractJobagentCh,
  "jobs.ch": extractJobagentCh,
};

function extractJobData() {
  // 1. Versuch: JSON-LD strukturierte Daten
  const ldData = extractFromJsonLd();
  if (ldData && ldData.title && ldData.company) {
    return normalise(ldData);
  }

  // 2. Versuch: Plattform-spezifischer Extraktor
  const hostname = location.hostname.replace(/^www\./, "");
  const extractorKey = Object.keys(SITE_EXTRACTORS).find((k) => hostname.includes(k));
  const extracted = extractorKey ? SITE_EXTRACTORS[extractorKey]() : null;

  if (extracted && extracted.title) {
    // JSON-LD ergänzen wenn vorhanden
    if (ldData) {
      return normalise({
        ...extracted,
        company: extracted.company || ldData.company,
        location: extracted.location || ldData.location,
        salary: extracted.salary || ldData.salary || "",
        jobType: extracted.jobType || ldData.jobType || "",
      });
    }
    return normalise(extracted);
  }

  // 3. Generischer Fallback
  return normalise(ldData ?? extractGeneric());
}

function normalise(d) {
  return {
    title: (d.title ?? "").trim(),
    company: (d.company ?? "").trim(),
    location: (d.location ?? "").trim(),
    description: (d.description ?? "").trim(),
    requirements: (d.requirements ?? "").trim(),
    salary: (d.salary ?? "").trim(),
    jobType: (d.jobType ?? "").trim(),
    applyUrl: (d.applyUrl ?? location.href).trim(),
    sourceUrl: location.href,
    sourceSite: location.hostname.replace(/^www\./, ""),
  };
}

/* ─── Message-Listener ────────────────────────────────────────────────────── */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === "extractJob") {
    try {
      const data = extractJobData();
      sendResponse({ success: true, data });
    } catch (e) {
      sendResponse({ success: false, error: String(e) });
    }
  }
  return true;
});
