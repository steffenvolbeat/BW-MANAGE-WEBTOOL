"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowPathIcon, PrinterIcon, XMarkIcon } from "@heroicons/react/24/outline";
import {
  DEFAULT_PRINT_SETTINGS, DOCUMENT_PRINT_EVENT, calculatePrintLayout, captureDocumentSnapshot, findPrintDocument, renderPrintPreview, snapshotDocument,
  type DocumentSnapshot, type PrintLayout, type PrintSettings,
} from "./documentPrint";

const PREFERENCES_KEY = "bw-a4-print-settings-v1";
const controlClass = "w-full rounded-lg border border-(--border) bg-(--surface) px-3 py-2 text-sm text-foreground focus:outline-2 focus:outline-blue-500";

function loadSettings(): PrintSettings {
  try {
    const value = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "null");
    if (!value) return { ...DEFAULT_PRINT_SETTINGS, margins: { ...DEFAULT_PRINT_SETTINGS.margins } };
    const margin = (key: keyof PrintSettings["margins"]) => Math.max(0, Math.min(40, Number(value.margins?.[key]) || 0));
    return {
      orientation: value.orientation === "landscape" ? "landscape" : "portrait",
      mode: value.mode === "flow" ? "flow" : "fit",
      scalePercent: Math.max(10, Math.min(100, Number(value.scalePercent) || 100)),
      margins: { top: margin("top"), right: margin("right"), bottom: margin("bottom"), left: margin("left") },
      horizontal: value.horizontal === "left" || value.horizontal === "right" ? value.horizontal : "center",
      vertical: value.vertical === "center" ? "center" : "top",
      grayscale: value.grayscale === true,
    };
  } catch { return { ...DEFAULT_PRINT_SETTINGS, margins: { ...DEFAULT_PRINT_SETTINGS.margins } }; }
}

function PrintDialog({ snapshot, preparing, preparationError, onClose }: {
  snapshot: DocumentSnapshot | null;
  preparing: boolean;
  preparationError: string | null;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState(loadSettings);
  const [layout, setLayout] = useState<PrintLayout | null>(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewWidth, setPreviewWidth] = useState(750);
  const [printing, setPrinting] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const renderId = useRef(0);
  const printingRef = useRef(false);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const elements = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input, select, a[href]") ?? [])
        .filter((element) => element.getClientRects().length > 0);
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", keyDown);
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    if (previewRef.current) observer.observe(previewRef.current);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", keyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [onClose]);

  useEffect(() => {
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(settings)); } catch { /* Storage may be unavailable. */ }
    if (!snapshot || !frameRef.current) return;
    const frame = frameRef.current;
    const id = ++renderId.current;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setRendering(true);
      setError(null);
      try {
        const next = await renderPrintPreview(frame, snapshot, settings);
        if (!cancelled && id === renderId.current) { setLayout(next); setRendering(false); }
      } catch (cause) {
        if (!cancelled && id === renderId.current) {
          setError(cause instanceof Error ? cause.message : "Druckvorschau fehlgeschlagen.");
          setRendering(false);
        }
      }
    }, 100);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [snapshot, settings]);

  const change = (patch: Partial<PrintSettings>) => {
    setRendering(true);
    setSettings((previous) => ({ ...previous, ...patch }));
  };
  const print = useCallback(() => {
    const frame = frameRef.current?.contentWindow;
    if (!frame || !layout || rendering || preparing || error || printingRef.current) return;
    printingRef.current = true;
    setPrinting(true);
    let finished = false;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (fallback) clearTimeout(fallback);
      frame.removeEventListener("afterprint", finish);
      window.removeEventListener("focus", finish);
      printingRef.current = false;
      setPrinting(false);
      window.focus();
    };
    frame.addEventListener("afterprint", finish, { once: true });
    try {
      frame.focus();
      window.addEventListener("focus", finish, { once: true });
      frame.print();
      // Some browsers return without dispatching afterprint (including cancellation).
      if (!finished) fallback = setTimeout(finish, 2000);
    } catch {
      finish();
      setError("Der Druckdialog konnte nicht geöffnet werden. Bitte erneut versuchen.");
    }
  }, [layout, rendering, preparing, error]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") { event.preventDefault(); event.stopImmediatePropagation(); print(); }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [print]);

  const busy = preparing || rendering;
  const previewScale = layout ? Math.min(1, Math.max(0.1, (previewWidth - 32) / layout.pageWidth)) : 0.8;
  const frameHeight = layout ? layout.pages * layout.pageHeight + (layout.pages - 1) * 16 : 1123;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-5" style={{ width: "100vw", height: "100dvh" }} data-print-dialog onClick={(event) => { if (event.target === event.currentTarget && !printing) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="document-print-title" className="flex max-h-[96dvh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--card) text-foreground shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-(--border) px-4 py-4 sm:px-6">
          <div>
            <h2 id="document-print-title" className="text-lg font-semibold">Drucken & PDF · DIN A4</h2>
            <p className="mt-1 text-sm text-(--muted)">{snapshot?.title ?? "Dokument"} · Vorschau mit deinen Druckeinstellungen</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Druckvorschau schließen" onClick={onClose} disabled={printing} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-(--surface) focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40"><XMarkIcon className="h-5 w-5" /></button>
        </div>
        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[300px_minmax(0,1fr)] md:overflow-hidden">
          <div className="space-y-5 border-b border-(--border) p-4 md:overflow-y-auto md:border-r md:border-b-0 sm:p-5">
            <label className="block text-sm font-medium" htmlFor="print-mode">Seitenaufteilung
              <select id="print-mode" className={`${controlClass} mt-2`} value={settings.mode} onChange={(event) => change({ mode: event.target.value as PrintSettings["mode"] })}>
                <option value="fit">Alles auf eine A4-Seite einpassen</option>
                <option value="flow">Mehrseitig · Breite ausnutzen</option>
              </select>
            </label>
            <label className="block text-sm font-medium" htmlFor="print-orientation">Ausrichtung
              <select id="print-orientation" className={`${controlClass} mt-2`} value={settings.orientation} onChange={(event) => change({ orientation: event.target.value as PrintSettings["orientation"] })}>
                <option value="portrait">Hochformat · 210 × 297 mm</option><option value="landscape">Querformat · 297 × 210 mm</option>
              </select>
            </label>
            <fieldset>
              <legend className="text-sm font-medium">Seitenränder in mm</legend>
              <div className="mt-2 flex gap-2">{[0, 5, 8, 15].map((margin) => <button key={margin} type="button" aria-label={`Alle Seitenränder auf ${margin} Millimeter setzen`} onClick={() => change({ margins: { top: margin, right: margin, bottom: margin, left: margin } })} className="flex-1 rounded-lg border border-(--border) px-2 py-1.5 text-xs hover:bg-(--surface)">{margin} mm</button>)}</div>
              <div className="mt-3 grid grid-cols-2 gap-3">{([['top', 'Oben'], ['right', 'Rechts'], ['bottom', 'Unten'], ['left', 'Links']] as const).map(([key, label]) => <label key={key} htmlFor={`print-margin-${key}`} className="text-xs text-(--muted)">{label}<input id={`print-margin-${key}`} type="number" min={0} max={40} step={1} value={settings.margins[key]} onChange={(event) => change({ margins: { ...settings.margins, [key]: Math.max(0, Math.min(40, Number(event.target.value) || 0)) } })} className={`${controlClass} mt-1`} /></label>)}</div>
              <p className="mt-2 text-xs leading-5 text-(--muted)">8 mm sind ein guter Start für Drucker. 0 mm eignet sich für randlose PDFs und randlose Drucker.</p>
            </fieldset>
            <div>
              <div className="flex items-center justify-between gap-2"><label htmlFor="print-scale" className="text-sm font-medium">Größe im verfügbaren Platz</label><span className="text-sm tabular-nums">{settings.scalePercent} %</span></div>
              <input id="print-scale" type="range" min={10} max={100} step={1} value={settings.scalePercent} onChange={(event) => change({ scalePercent: Number(event.target.value) })} className="mt-3 w-full accent-blue-600" />
              <p className="text-xs leading-5 text-(--muted)">100 % nutzt den Platz optimal. Kleinere Werte lassen mehr Weißraum.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label htmlFor="print-horizontal" className="text-xs text-(--muted)">Horizontal<select id="print-horizontal" className={`${controlClass} mt-1`} value={settings.horizontal} onChange={(event) => change({ horizontal: event.target.value as PrintSettings["horizontal"] })}><option value="left">Links</option><option value="center">Mittig</option><option value="right">Rechts</option></select></label>
              <label htmlFor="print-vertical" className="text-xs text-(--muted)">Vertikal<select id="print-vertical" disabled={settings.mode === "flow"} className={`${controlClass} mt-1 disabled:opacity-50`} value={settings.vertical} onChange={(event) => change({ vertical: event.target.value as PrintSettings["vertical"] })}><option value="top">Oben</option><option value="center">Mittig</option></select></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.grayscale} onChange={(event) => change({ grayscale: event.target.checked })} className="h-4 w-4 accent-blue-600" />In Graustufen drucken</label>
            <button type="button" onClick={() => change({ ...DEFAULT_PRINT_SETTINGS, margins: { ...DEFAULT_PRINT_SETTINGS.margins } })} className="flex items-center gap-2 text-sm text-(--muted) underline underline-offset-4"><ArrowPathIcon className="h-4 w-4" />Druckeinstellungen zurücksetzen</button>
          </div>
          <div ref={previewRef} className="min-w-0 overflow-auto bg-slate-200/70 p-4 dark:bg-slate-950/40">
            <div role="status" aria-live="polite" className="mb-3 text-center text-xs text-(--muted)">
              {busy ? "Druckvorschau wird vorbereitet …" : layout ? `${layout.pages} ${layout.pages === 1 ? "A4-Seite" : "A4-Seiten"} · Inhalt vollständig · Originalgröße ${Math.round(layout.scale * 100)} %` : "Vorschau"}
            </div>
            {(error || preparationError) && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{preparationError || error}</p>}
            {layout && layout.scale < 0.55 && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">Der lange Inhalt wird stark verkleinert. Wähle „Mehrseitig“, kleinere Ränder oder kürze den Text. Zusammenhängende Textzeilen werden gemeinsam angepasst, damit sie vollständig bleiben.</p>}
            <div className="mx-auto bg-white shadow-lg" style={{ width: layout ? layout.pageWidth * previewScale : "100%", height: frameHeight * previewScale, visibility: snapshot ? "visible" : "hidden" }}>
              <iframe ref={frameRef} title="DIN-A4-Druckvorschau" tabIndex={-1} style={{ width: layout?.pageWidth ?? 794, height: frameHeight, border: 0, transform: `scale(${previewScale})`, transformOrigin: "top left", pointerEvents: "none", display: "block" }} />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-(--border) px-4 py-3 sm:px-6">
          <p className="max-w-2xl text-xs leading-5 text-(--muted)">Im Druckdialog: A4, Skalierung 100 %, Kopf-/Fußzeilen aus. Für farbige Designs Hintergrundgrafiken einschalten. Als Ziel kannst du deinen Drucker oder „Als PDF speichern“ wählen.</p>
          <button type="button" onClick={print} disabled={busy || !layout || !!error || !!preparationError || printing} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-wait disabled:opacity-50"><PrinterIcon className="h-5 w-5" />{printing ? "Druckdialog geöffnet …" : "Drucken / Als PDF speichern"}</button>
        </div>
      </div>
    </div>, document.body,
  );
}

export default function DocumentPrintProvider() {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<DocumentSnapshot | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const isOpen = useRef(false);
  const close = useCallback(() => { generation.current++; isOpen.current = false; setOpen(false); setSnapshot(null); }, []);

  useEffect(() => {
    const lifecycle = generation;
    const prepare = async (element: HTMLElement) => {
      const id = ++generation.current;
      isOpen.current = true;
      setOpen(true);
      setPreparing(true);
      setSnapshot(null);
      setError(null);
      try {
        const next = await snapshotDocument(element);
        if (id === generation.current) setSnapshot(next);
      } catch {
        if (id === generation.current) setError("Das Dokument konnte nicht für den Druck vorbereitet werden. Bitte schließe die Vorschau und versuche es erneut.");
      } finally { if (id === generation.current) setPreparing(false); }
    };
    const request = (event: Event) => {
      const element = (event as CustomEvent<{ element: HTMLElement }>).detail?.element;
      if (element?.isConnected) void prepare(element);
    };
    const key = (event: KeyboardEvent) => {
      if (isOpen.current || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "p") return;
      const element = findPrintDocument();
      if (element) { event.preventDefault(); void prepare(element); }
    };
    const clearNativePrint = () => {
      document.querySelectorAll("[data-native-print-ancestor], [data-native-print-document]").forEach((element) => {
        element.removeAttribute("data-native-print-ancestor");
        element.removeAttribute("data-native-print-document");
      });
      delete document.body.dataset.nativeDocumentPrint;
      document.querySelectorAll("[data-native-print-generated]").forEach((element) => element.remove());
      document.body.style.removeProperty("--native-print-width");
      document.body.style.removeProperty("--native-print-scale");
      document.getElementById("bw-native-print-page")?.remove();
    };
    const nativePrint = () => {
      clearNativePrint();
      const element = findPrintDocument();
      if (!element) return;
      const snapshot = captureDocumentSnapshot(element);
      const printable = document.createElement("div");
      printable.dataset.nativePrintGenerated = "true";
      printable.dataset.nativePrintDocument = "true";
      printable.style.width = `${snapshot.width}px`;
      printable.innerHTML = snapshot.markup;
      document.body.append(printable);
      const settings = loadSettings();
      const width = Math.max(printable.scrollWidth, snapshot.width);
      const height = Math.max(printable.scrollHeight, printable.offsetHeight) + 2;
      const layout = calculatePrintLayout(width, height, { ...settings, mode: "fit" });
      document.body.dataset.nativeDocumentPrint = "true";
      document.body.style.setProperty("--native-print-width", `${width}px`);
      document.body.style.setProperty("--native-print-scale", String(layout.scale));
      const style = document.createElement("style");
      style.id = "bw-native-print-page";
      style.textContent = `${snapshot.fontCss}\n@page { size: A4 ${settings.orientation}; margin: ${settings.margins.top}mm ${settings.margins.right}mm ${settings.margins.bottom}mm ${settings.margins.left}mm; }`;
      document.head.append(style);
    };
    window.addEventListener(DOCUMENT_PRINT_EVENT, request);
    document.addEventListener("keydown", key);
    window.addEventListener("beforeprint", nativePrint);
    window.addEventListener("afterprint", clearNativePrint);
    return () => { lifecycle.current++; window.removeEventListener(DOCUMENT_PRINT_EVENT, request); document.removeEventListener("keydown", key); window.removeEventListener("beforeprint", nativePrint); window.removeEventListener("afterprint", clearNativePrint); clearNativePrint(); };
  }, []);

  return open ? <PrintDialog snapshot={snapshot} preparing={preparing} preparationError={error} onClose={close} /> : null;
}
