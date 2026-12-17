/**
 * FEATURE 43: Transformers.js – On-Device-Inferenz
 *
 * Prüft die komplette Kette im echten Browser:
 *   Module-Worker → ESM-Import der lokalen transformers.min.js
 *   → WASM aus /vendor → Modell-Download vom HF-Hub → Inferenz → UI-Ausgabe
 *
 * Der erste Lauf lädt Modellgewichte (~25 MB), daher die großzügigen Timeouts.
 */

const SESSION_COOKIE = "bw_session";

describe("Edge AI – Zero-Server Inference", () => {
  beforeEach(() => {
    const token = Cypress.env("sessionToken");
    if (token) {
      cy.setCookie(SESSION_COOKIE, token);
    }
  });

  it("liefert die Worker- und WASM-Assets mit korrektem Content-Type aus", () => {
    cy.request("/workers/edge-ai.worker.js").then((res) => {
      expect(res.status).to.eq(200);
      expect(res.headers["content-type"]).to.contain("javascript");
      // Muss ein ESM-Modul sein (Module-Worker)
      expect(res.body).to.contain("import");
    });

    cy.request("/vendor/transformers/transformers.min.js").then((res) => {
      expect(res.status).to.eq(200);
      expect(res.headers["content-type"]).to.contain("javascript");
    });

    cy.request({
      url: "/vendor/transformers/ort-wasm-simd.wasm",
      encoding: "binary",
    }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.headers["content-type"]).to.contain("wasm");
    });
  });

  it("setzt eine CSP, die Worker, WASM und den HF-Hub erlaubt", () => {
    cy.request("/ai/edge").then((res) => {
      const csp = String(res.headers["content-security-policy"] ?? "");
      expect(csp, "worker-src").to.contain("worker-src");
      expect(csp, "Hugging-Face-Hub").to.contain("hf.co");
    });
  });

  it("startet den Worker und führt eine Stimmungsanalyse vollständig im Browser aus", () => {
    cy.visit("/ai/edge");

    cy.contains("h1", "Edge AI").should("be.visible");

    // Kleinstes Modell wählen (~25 MB)
    cy.contains("button", "Stimmungsanalyse").click();

    cy.get("textarea")
      .clear()
      .type("This position looks like an excellent opportunity for my career.");

    cy.contains("button", "Analysieren").click();

    // Modell-Download + Inferenz brauchen beim ersten Lauf Zeit
    cy.contains("h2", "Stimmung", { timeout: 300_000 }).should("be.visible");
    cy.contains(/Positiv|Negativ/).should("be.visible");
    cy.contains(/Konfidenz:\s*\d+%/).should("be.visible");

    // Beweist, dass die Berechnung lokal gemessen wurde
    cy.contains(/on-device/).should("exist");
  });

  it("erkennt Entitäten in einer deutschen Stellenanzeige", () => {
    cy.visit("/ai/edge");

    cy.contains("button", "Entitäten erkennen").click();

    cy.get("textarea")
      .clear()
      .type("Die Siemens AG sucht in München eine Cloud Engineerin.");

    cy.contains("button", "Analysieren").click();

    cy.contains("h2", /Erkannte Entitäten/, { timeout: 300_000 }).should("be.visible");
    // Organisation und Ort müssen gefunden werden
    cy.contains("Siemens").should("exist");
    cy.contains("München").should("exist");
  });
});
