"use client";

/**
 * FEATURE 19: PWA – SERVICE-WORKER-REGISTRIERUNG & INSTALLATIONS-PROMPT
 *
 * Bisher existierte public/sw.js, wurde aber nie registriert – der
 * Offline-Modus war damit wirkungslos. Diese Komponente:
 *  - registriert den Service Worker im Produktionsbetrieb über HTTPS/localhost
 *  - entfernt im Entwicklungsbetrieb alte App-Worker und deren Antwort-Caches
 *  - meldet verfügbare Updates und lädt nach Bestätigung neu
 *  - zeigt einen dezenten Installationshinweis (beforeinstallprompt)
 *  - blendet einen Offline-Banner ein
 */

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import {
  ArrowDownTrayIcon,
  XMarkIcon,
  ArrowPathIcon,
  SignalSlashIcon,
} from "@heroicons/react/24/outline";

/** Minimaltyp für das nicht-standardisierte beforeinstallprompt-Event. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "bw-manage-install-dismissed";
const DEV_RELOAD_KEY = "bw-manage-dev-worker-cleared-v12";
let developmentCleanup: Promise<boolean> | null = null;
let developmentReloadRequested = false;

function isAppWorker(worker: ServiceWorker | null | undefined) {
  if (!worker) return false;
  const url = new URL(worker.scriptURL, window.location.href);
  return url.origin === window.location.origin && url.pathname === "/sw.js";
}

async function removeDevelopmentWorker() {
  const controlledByApp = isAppWorker(navigator.serviceWorker.controller);
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter((registration) =>
    registration.scope === `${window.location.origin}/` &&
    [registration.active, registration.waiting, registration.installing].some(isAppWorker),
  ).map((registration) => registration.unregister()));
  // Only remove this application's disposable response caches. User documents,
  // localStorage, IndexedDB and the offline write queue are intentionally untouched.
  if ("caches" in window) {
    const names = await window.caches.keys();
    await Promise.all(names.filter((name) =>
      name.startsWith("bw-manage-static-") || name.startsWith("bw-manage-pages-"),
    ).map((name) => window.caches.delete(name)));
  }
  return controlledByApp;
}

function reloadDevelopmentPageOnce() {
  const bootstrap = window.__bwDevelopmentCacheCleanup;
  if (developmentReloadRequested || bootstrap?.reloadRequested || bootstrap?.refreshDeferred || bootstrap?.interacted) return false;
  try {
    if (sessionStorage.getItem(DEV_RELOAD_KEY) === "1") return false;
    sessionStorage.setItem(DEV_RELOAD_KEY, "1");
  } catch { /* A removed registration also prevents loops when storage is blocked. */ }
  developmentReloadRequested = true;
  if (bootstrap) bootstrap.reloadRequested = true;
  window.location.reload();
  return true;
}

function subscribeConnectivity(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

export default function PwaProvider() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [updateReady, setUpdateReady] = useState<ServiceWorkerRegistration | null>(null);
  const offline = !useSyncExternalStore(subscribeConnectivity, () => navigator.onLine, () => true);
  const [developmentRefreshReady, setDevelopmentRefreshReady] = useState(false);

  // ── Service Worker registrieren ────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      let cancelled = false;
      let edited = false;
      const markEdited = () => { edited = true; };
      const editEvents = ["input", "change", "pointerdown", "keydown"];
      editEvents.forEach((event) => document.addEventListener(event, markEdited, true));
      developmentCleanup ??= removeDevelopmentWorker();
      void developmentCleanup.then((controlled) => {
        if (cancelled || !controlled) return;
        const editing = document.activeElement?.matches("input:not([type=search]), textarea, [contenteditable=true]");
        // Refresh an untouched controlled page once; never discard a form edit.
        if (edited || editing || window.__bwDevelopmentCacheCleanup?.refreshDeferred || !reloadDevelopmentPageOnce()) setDevelopmentRefreshReady(true);
      }).catch((err) => {
        console.warn("[pwa] Alter Entwicklungs-Cache konnte nicht bereinigt werden:", err);
        developmentCleanup = null;
      });
      return () => {
        cancelled = true;
        editEvents.forEach((event) => document.removeEventListener(event, markEdited, true));
      };
    }

    // Service Worker brauchen einen sicheren Kontext
    const secure = window.isSecureContext || window.location.hostname === "localhost";
    if (!secure) return;

    let cancelled = false;

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        if (cancelled) return;

        // Update bereits wartend?
        if (reg.waiting && navigator.serviceWorker.controller) {
          setUpdateReady(reg);
        }

        reg.addEventListener("updatefound", () => {
          const incoming = reg.installing;
          if (!incoming) return;
          incoming.addEventListener("statechange", () => {
            if (incoming.state === "installed" && navigator.serviceWorker.controller) {
              setUpdateReady(reg);
            }
          });
        });
      } catch (err) {
        console.warn("[pwa] Service Worker konnte nicht registriert werden:", err);
      }
    };

    void register();

    // Nach dem Aktivieren eines neuen Workers einmalig neu laden
    let reloaded = false;
    const onControllerChange = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  // ── Installationshinweis ───────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (process.env.NODE_ENV !== "production") return;

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);

      // Bereits installiert? Dann nicht erneut fragen.
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as { standalone?: boolean }).standalone === true;

      let dismissed = false;
      try {
        dismissed = localStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        /* localStorage kann blockiert sein */
      }

      if (!standalone && !dismissed) setShowInstall(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const install = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      await installEvent.userChoice;
    } catch {
      /* Nutzer hat abgebrochen */
    } finally {
      setShowInstall(false);
      setInstallEvent(null);
    }
  }, [installEvent]);

  const dismissInstall = () => {
    setShowInstall(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignorieren */
    }
  };

  const applyUpdate = () => {
    if (developmentRefreshReady) {
      window.location.reload();
      return;
    }
    updateReady?.waiting?.postMessage({ type: "SKIP_WAITING" });
    setUpdateReady(null);
  };

  return (
    <>
      {/* Offline-Banner */}
      {offline && (
        <div className="fixed top-0 left-0 right-0 z-[60] bg-amber-500 text-amber-950 text-sm font-medium px-4 py-2 flex items-center justify-center gap-2 shadow">
          <SignalSlashIcon className="w-4 h-4" />
          Offline – Änderungen werden übertragen, sobald die Verbindung zurück ist.
        </div>
      )}

      {/* Update verfügbar */}
      {(updateReady || developmentRefreshReady) && (
        <div className="fixed bottom-4 left-4 z-[60] max-w-xs bg-(--card) border border-(--border) rounded-xl shadow-lg p-4">
          <div className="flex items-start gap-3">
            <ArrowPathIcon className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Update verfügbar</p>
              <p className="text-xs text-(--muted) mt-0.5 mb-2">
                Eine neue Version von BW-Manage ist bereit.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={applyUpdate}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  Jetzt laden
                </button>
                <button
                  onClick={() => { setUpdateReady(null); setDevelopmentRefreshReady(false); }}
                  className="px-3 py-1.5 text-xs font-semibold border border-(--border) rounded-lg hover:bg-(--surface)"
                >
                  Später
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Installationshinweis */}
      {showInstall && (
        <div className="fixed bottom-4 right-4 z-[60] max-w-xs bg-(--card) border border-(--border) rounded-xl shadow-lg p-4">
          <button
            onClick={dismissInstall}
            aria-label="Hinweis schließen"
            className="absolute top-2 right-2 p-1 text-(--muted) hover:text-foreground rounded"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
          <div className="flex items-start gap-3">
            <ArrowDownTrayIcon className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
            <div className="min-w-0 pr-4">
              <p className="text-sm font-semibold">Als App installieren</p>
              <p className="text-xs text-(--muted) mt-0.5 mb-2">
                BW-Manage auf dem Startbildschirm – mit Offline-Modus und eigenem Fenster.
              </p>
              <button
                onClick={install}
                className="px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg"
              >
                Installieren
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
