// BW-Manage Job Importer – Popup Script
"use strict";

/* ─── State ──────────────────────────────────────────────────────────────── */

let cfg = { apiToken: "", serverUrl: "" };
let jobData = null;

/* ─── DOM-Referenzen ─────────────────────────────────────────────────────── */

const $ = (id) => document.getElementById(id);

/* ─── Init ───────────────────────────────────────────────────────────────── */

document.addEventListener("DOMContentLoaded", async () => {
  cfg = await loadConfig();

  $("settings-btn").addEventListener("click", toggleSettings);
  $("cfg-save-btn").addEventListener("click", saveSettings);
  $("setup-save-btn").addEventListener("click", saveSetup);

  if (!cfg.apiToken || !cfg.serverUrl) {
    showSetup();
  } else {
    await startExtraction();
  }
});

/* ─── Config ─────────────────────────────────────────────────────────────── */

function loadConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(["apiToken", "serverUrl"], (res) => {
      resolve({
        apiToken: res.apiToken ?? "",
        serverUrl: res.serverUrl ?? "https://bw-manage-webtool.vercel.app",
      });
    });
  });
}

function saveConfig(newCfg) {
  return new Promise((resolve) => {
    chrome.storage.sync.set(newCfg, resolve);
  });
}

/* ─── Panels ─────────────────────────────────────────────────────────────── */

function showSetup() {
  $("loading").style.display = "none";
  $("main-panel").style.display = "none";
  $("settings-panel").classList.remove("visible");
  $("setup-screen").style.display = "block";
  $("setup-url").value = cfg.serverUrl;
}

function showMain() {
  $("loading").style.display = "none";
  $("setup-screen").style.display = "none";
  $("settings-panel").classList.remove("visible");
  $("main-panel").style.display = "block";
}

function toggleSettings() {
  const panel = $("settings-panel");
  const isVisible = panel.classList.contains("visible");
  if (isVisible) {
    panel.classList.remove("visible");
    $("main-panel").style.display = jobData ? "block" : "none";
    $("setup-screen").style.display = jobData ? "none" : (cfg.apiToken ? "none" : "block");
  } else {
    $("loading").style.display = "none";
    $("main-panel").style.display = "none";
    $("setup-screen").style.display = "none";
    panel.classList.add("visible");
    $("cfg-url").value = cfg.serverUrl;
    $("cfg-token").value = cfg.apiToken;
    const link = $("cfg-dashboard-link");
    if (link) link.href = (cfg.serverUrl || "https://bw-manage-webtool.vercel.app") + "/browser-extension";
  }
}

/* ─── Setup speichern ────────────────────────────────────────────────────── */

async function saveSetup() {
  const url = $("setup-url").value.trim().replace(/\/$/, "");
  const token = $("setup-token").value.trim();
  if (!url || !token) {
    alert("Bitte URL und Token eingeben.");
    return;
  }
  cfg = { serverUrl: url, apiToken: token };
  await saveConfig(cfg);
  await startExtraction();
}

async function saveSettings() {
  const url = $("cfg-url").value.trim().replace(/\/$/, "");
  const token = $("cfg-token").value.trim();
  if (!url || !token) {
    alert("Bitte URL und Token eingeben.");
    return;
  }
  cfg = { serverUrl: url, apiToken: token };
  await saveConfig(cfg);
  showStatus("ok", "Einstellungen gespeichert!");
  setTimeout(() => {
    $("settings-panel").classList.remove("visible");
    startExtraction();
  }, 1000);
}

/* ─── Job-Extraktion ─────────────────────────────────────────────────────── */

async function startExtraction() {
  $("loading").style.display = "flex";
  $("main-panel").style.display = "none";
  $("setup-screen").style.display = "none";
  $("settings-panel").classList.remove("visible");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Kein Tab gefunden");

    // Content-Script anfragen
    const response = await new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(tab.id, { action: "extractJob" }, (res) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(res);
        }
      });
    });

    if (!response?.success) {
      throw new Error(response?.error ?? "Extraktion fehlgeschlagen");
    }

    jobData = response.data;
    renderJobForm(jobData);
    showMain();
  } catch (e) {
    // Fallback: manuelles Formular
    jobData = {
      title: "", company: "", location: "", description: "",
      salary: "", jobType: "", applyUrl: "", sourceUrl: "", sourceSite: ""
    };
    renderJobForm(jobData);
    showMain();
    showStatus("warn", "Automatische Extraktion nicht möglich — bitte manuell ausfüllen.");
  }
}

/* ─── Job-Formular rendern ────────────────────────────────────────────────── */

function renderJobForm(data) {
  const form = $("job-form");

  const statusOptions = [
    { value: "SAVED", label: "⭐ Gemerkt" },
    { value: "APPLIED", label: "📤 Beworben" },
    { value: "OTHER", label: "📌 Wunschliste" },
  ];

  form.innerHTML = `
    <div class="job-card">
      ${data.sourceSite ? `<div class="job-source">🌐 ${data.sourceSite}</div>` : ""}

      <div class="field-group">
        <label>Jobtitel *</label>
        <input type="text" id="f-title" value="${esc(data.title)}" placeholder="z.B. Senior Developer" />
      </div>

      <div class="field-row">
        <div class="field-group">
          <label>Unternehmen *</label>
          <input type="text" id="f-company" value="${esc(data.company)}" placeholder="Firma GmbH" />
        </div>
        <div class="field-group">
          <label>Standort</label>
          <input type="text" id="f-location" value="${esc(data.location)}" placeholder="Berlin, Remote" />
        </div>
      </div>

      <div class="field-row">
        <div class="field-group">
          <label>Gehalt</label>
          <input type="text" id="f-salary" value="${esc(data.salary)}" placeholder="60.000 – 80.000 €" />
        </div>
        <div class="field-group">
          <label>Status</label>
          <select id="f-status">
            ${statusOptions.map((o) => `<option value="${o.value}">${o.label}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="field-group">
        <label>Beschreibung (Vorschau)</label>
        <textarea id="f-desc" rows="4">${esc(data.description.slice(0, 400))}</textarea>
      </div>

      ${data.applyUrl ? `
      <div class="field-group">
        <label>Bewerbungs-URL</label>
        <input type="url" id="f-url" value="${esc(data.applyUrl)}" />
      </div>` : ""}
    </div>

    <button class="btn btn-primary" id="save-btn">
      💾 In BW-Manage speichern
    </button>
  `;

  $("save-btn").addEventListener("click", importJob);
}

/* ─── Job speichern ──────────────────────────────────────────────────────── */

async function importJob() {
  const btn = $("save-btn");
  const title = $("f-title")?.value.trim();
  const company = $("f-company")?.value.trim();

  if (!title || !company) {
    showStatus("err", "Jobtitel und Unternehmen sind Pflichtfelder.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Wird gespeichert…";

  const payload = {
    action: "import-job",
    job: {
      title,
      company,
      location: $("f-location")?.value.trim() ?? "",
      description: $("f-desc")?.value.trim() ?? "",
      salary: $("f-salary")?.value.trim() ?? "",
      status: $("f-status")?.value ?? "SAVED",
      applyUrl: $("f-url")?.value.trim() ?? jobData?.applyUrl ?? "",
      sourceUrl: jobData?.sourceUrl ?? "",
      sourceSite: jobData?.sourceSite ?? "",
    },
  };

  try {
    const res = await fetch(`${cfg.serverUrl}/api/browser-extension`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error ?? `HTTP ${res.status}`);
    }

    showStatus("ok", `✅ Gespeichert! "${title}" bei ${company}`);
    btn.textContent = "✅ Gespeichert";
    btn.className = "btn btn-success";

    // Tab-Badge setzen
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.action.setBadgeText({ text: "✓", tabId: tab.id });
      chrome.action.setBadgeBackgroundColor({ color: "#16a34a", tabId: tab.id });
    }
  } catch (e) {
    showStatus("err", `Fehler: ${e.message}`);
    btn.disabled = false;
    btn.textContent = "💾 In BW-Manage speichern";
  }
}

/* ─── Status-Bar ─────────────────────────────────────────────────────────── */

function showStatus(type, msg) {
  const container = $("status-container");
  if (!container) return;
  const cls = type === "ok" ? "status-ok" : type === "warn" ? "status-warn" : "status-err";
  container.innerHTML = `<div class="status-bar ${cls}">${msg}</div>`;
  if (type === "ok") {
    setTimeout(() => { if (container) container.innerHTML = ""; }, 4000);
  }
}

/* ─── HTML-Escaping ──────────────────────────────────────────────────────── */

function esc(str) {
  return (str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
