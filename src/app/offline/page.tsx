"use client";

/**
 * FEATURE 19: PWA – OFFLINE-FALLBACK
 *
 * Diese Seite wird vom Service Worker (public/sw.js) vorab zwischengespeichert
 * und ausgeliefert, wenn keine Netzwerkverbindung besteht.
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  SignalSlashIcon,
  ArrowPathIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";

export default function OfflinePage() {
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const retry = () => {
    setChecking(true);
    // Beim Neuladen greift der Service Worker wieder auf das Netz zu
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-(--surface) text-foreground flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        <div
          className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-6 ${
            online
              ? "bg-green-100 dark:bg-green-900/30"
              : "bg-amber-100 dark:bg-amber-900/30"
          }`}
        >
          {online ? (
            <CheckCircleIcon className="w-10 h-10 text-green-600 dark:text-green-400" />
          ) : (
            <SignalSlashIcon className="w-10 h-10 text-amber-600 dark:text-amber-400" />
          )}
        </div>

        <h1 className="text-2xl font-bold mb-2">
          {online ? "Verbindung wiederhergestellt" : "Keine Internetverbindung"}
        </h1>

        <p className="text-(--muted) mb-6 leading-relaxed">
          {online
            ? "Du bist wieder online. Lade die Seite neu, um fortzufahren."
            : "BW-Manage läuft als installierte App weiter. Bereits geladene Seiten bleiben verfügbar; Änderungen werden synchronisiert, sobald du wieder online bist."}
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={retry}
            disabled={checking}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
          >
            {checking ? (
              <ArrowPathIcon className="w-5 h-5 animate-spin" />
            ) : (
              <ArrowPathIcon className="w-5 h-5" />
            )}
            Erneut versuchen
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-5 py-2.5 border border-(--border) rounded-lg font-medium hover:bg-(--card) transition-colors"
          >
            Zum Dashboard
          </Link>
        </div>

        <div className="mt-8 p-4 bg-(--card) border border-(--border) rounded-xl text-left">
          <p className="text-sm font-semibold mb-2">Offline verfügbar</p>
          <ul className="text-xs text-(--muted) space-y-1.5">
            <li>• Zuletzt besuchte Seiten aus dem Cache</li>
            <li>• Dashboard-Grundgerüst</li>
            <li>• Änderungen werden gepuffert und später übertragen</li>
          </ul>
        </div>

        <p className="mt-6 text-xs text-(--muted)">
          Status:{" "}
          <span className={online ? "text-green-500 font-medium" : "text-amber-500 font-medium"}>
            {online ? "online" : "offline"}
          </span>
        </p>
      </div>
    </div>
  );
}
