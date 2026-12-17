"use client";

export const DOCUMENT_PRINT_EVENT = "bw:document-print";
export const PX_PER_MM = 96 / 25.4;

export interface PrintSettings {
  orientation: "portrait" | "landscape";
  mode: "fit" | "flow";
  scalePercent: number;
  margins: { top: number; right: number; bottom: number; left: number };
  horizontal: "left" | "center" | "right";
  vertical: "top" | "center";
  grayscale: boolean;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  orientation: "portrait",
  mode: "fit",
  scalePercent: 100,
  margins: { top: 8, right: 8, bottom: 8, left: 8 },
  horizontal: "center",
  vertical: "top",
  grayscale: false,
};

export interface DocumentSnapshot {
  markup: string;
  fontCss: string;
  title: string;
  baseUrl: string;
  width: number;
}

export interface PrintLayout {
  pageWidth: number;
  pageHeight: number;
  contentWidth: number;
  contentHeight: number;
  scale: number;
  pages: number;
}

export function findPrintDocument(): HTMLElement | null {
  const documents = Array.from(document.querySelectorAll<HTMLElement>("[data-print-document]"))
    .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
  return documents[documents.length - 1] ?? null;
}

/** Every template opens the same settings and preview, without changing its DOM. */
export function requestDocumentPrint(element?: HTMLElement | null) {
  const target = element ?? findPrintDocument();
  if (target) window.dispatchEvent(new CustomEvent(DOCUMENT_PRINT_EVENT, { detail: { element: target } }));
}

const STYLE_PROPERTIES = [
  "display", "position", "top", "right", "bottom", "left", "z-index", "box-sizing",
  "width", "min-width", "max-width", "min-height", "max-height", "aspect-ratio",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top", "border-right", "border-bottom", "border-left", "border-radius", "box-shadow", "border-image",
  "border-collapse", "border-spacing", "table-layout",
  "background-color", "background-image", "background-size", "background-position", "background-repeat", "background-clip", "background-origin", "-webkit-background-clip", "-webkit-text-fill-color",
  "color", "opacity", "font-family", "font-size", "font-weight", "font-style", "font-variant", "font-stretch",
  "line-height", "letter-spacing", "word-spacing", "text-align", "text-transform", "text-decoration",
  "text-indent", "text-shadow", "white-space", "word-break", "overflow-wrap", "vertical-align",
  "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "align-items", "align-self", "align-content",
  "justify-content", "justify-items", "justify-self", "order", "gap", "row-gap", "column-gap",
  "grid-template-columns", "grid-template-rows", "grid-auto-flow", "grid-auto-columns", "grid-auto-rows",
  "grid-column", "grid-row", "list-style-type", "list-style-position", "list-style-image",
  "object-fit", "object-position", "clip-path", "transform", "transform-origin", "zoom",
  "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "filter",
] as const;

function freezeStyle(source: Element, destination: Element, pseudo?: string) {
  const computed = getComputedStyle(source, pseudo);
  const style = (destination as HTMLElement | SVGElement).style;
  if (!style) return;
  style.cssText = "";
  for (const property of STYLE_PROPERTIES) style.setProperty(property, computed.getPropertyValue(property));
  // Preserve explicit artwork/photo sizes, but let text grow after editor conversion.
  if ((source as HTMLElement).style?.height || /^(IMG|SVG|CANVAS)$/.test(source.tagName)) {
    style.height = computed.height;
  }
  style.setProperty("overflow", !source.textContent?.trim() && source.querySelector("img") ? computed.overflow : "visible");
  style.setProperty("overflow-wrap", "anywhere");
  if (computed.whiteSpace === "nowrap") style.setProperty("white-space", "normal");
  style.setProperty("animation", "none");
  style.setProperty("transition", "none");
  style.setProperty("-webkit-print-color-adjust", "exact");
  style.setProperty("print-color-adjust", "exact");
}

function fontRules(): string {
  const rules: string[] = [];
  const visit = (sheet: CSSStyleSheet) => {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.type === CSSRule.FONT_FACE_RULE) rules.push(rule.cssText);
        if (rule.type === CSSRule.IMPORT_RULE) {
          const imported = rule as CSSImportRule;
          if (imported.href.includes("fonts.googleapis.com")) rules.push(rule.cssText);
          else if (imported.styleSheet) visit(imported.styleSheet);
        }
      }
    } catch { /* Cross-origin stylesheets cannot be inspected. */ }
  };
  Array.from(document.styleSheets).forEach(visit);
  // @imports must precede @font-face declarations.
  return [...new Set(rules)].sort((a, b) => Number(b.startsWith("@import")) - Number(a.startsWith("@import"))).join("\n");
}

export async function waitForDocumentAssets(doc: Document) {
  await Promise.race([doc.fonts.ready, new Promise((resolve) => setTimeout(resolve, 10000))]);
  if (doc.fonts.status === "loading") throw new Error("Schriftarten werden noch geladen. Bitte warte kurz und öffne die Druckvorschau erneut.");
  await Promise.all(Array.from(doc.images).map(async (image) => {
    if (image.complete) return;
    await Promise.race([
      image.decode().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 10000)),
    ]);
    if (!image.complete) throw new Error("Ein Bild wird noch geladen. Bitte warte kurz und öffne die Druckvorschau erneut.");
  }));
}

export async function snapshotDocument(element: HTMLElement): Promise<DocumentSnapshot> {
  await waitForDocumentAssets(element.ownerDocument);
  return captureDocumentSnapshot(element);
}

/** Synchronous counterpart for the browser's native beforeprint event. */
export function captureDocumentSnapshot(element: HTMLElement): DocumentSnapshot {
  const clone = element.cloneNode(true) as HTMLElement;
  const originals = [element, ...Array.from(element.querySelectorAll("*"))];
  const copies = [clone, ...Array.from(clone.querySelectorAll("*"))];
  const pseudoRules: string[] = [];

  originals.forEach((source, index) => {
    const copy = copies[index];
    freezeStyle(source, copy);
    for (const attribute of Array.from(copy.attributes)) {
      if (attribute.name.startsWith("on")) copy.removeAttribute(attribute.name);
    }
    copy.removeAttribute("autofocus");
    copy.removeAttribute("contenteditable");
    copy.setAttribute("data-print-node", String(index));
    for (const pseudo of ["::before", "::after"]) {
      const computed = getComputedStyle(source, pseudo);
      if (!computed.content || computed.content === "none" || computed.content === "normal") continue;
      const holder = document.createElement("span");
      freezeStyle(source, holder, pseudo);
      holder.style.height = computed.height;
      holder.style.setProperty("content", computed.content);
      pseudoRules.push(`[data-print-node="${index}"]${pseudo}{${holder.style.cssText}}`);
    }
    if (source instanceof HTMLInputElement || source instanceof HTMLTextAreaElement || source instanceof HTMLSelectElement) {
      if (source instanceof HTMLInputElement && ["file", "hidden", "button", "submit", "reset"].includes(source.type)) {
        copy.remove();
        return;
      }
      const text = document.createElement("span");
      text.style.cssText = (copy as HTMLElement).style.cssText;
      text.style.height = "auto";
      text.style.minHeight = "0";
      text.style.maxHeight = "none";
      text.style.whiteSpace = "pre-wrap";
      text.style.overflowWrap = "anywhere";
      text.style.border = "none";
      text.style.background = "transparent";
      text.style.boxShadow = "none";
      text.textContent = source instanceof HTMLSelectElement ? source.selectedOptions[0]?.text ?? source.value : source.value;
      copy.replaceWith(text);
    } else if (source instanceof HTMLImageElement) {
      (copy as HTMLImageElement).src = source.currentSrc || source.src;
      (copy as HTMLImageElement).loading = "eager";
    } else if (source instanceof HTMLCanvasElement) {
      try {
        const image = document.createElement("img");
        image.src = source.toDataURL();
        image.style.cssText = (copy as HTMLElement).style.cssText;
        copy.replaceWith(image);
      } catch { /* A cross-origin canvas cannot be exported. */ }
    }
  });
  clone.querySelectorAll("button, script, style, link, iframe, object, embed, .no-print, [data-print-ignore]").forEach((node) => node.remove());
  clone.removeAttribute("id");
  clone.style.position = "relative";
  clone.style.inset = "auto";
  clone.style.margin = "0";
  clone.style.zoom = "1";
  clone.style.transform = "none";
  clone.style.height = "auto";
  clone.style.minHeight = "0";
  clone.style.maxHeight = "none";
  clone.style.maxWidth = "none";
  clone.style.overflow = "visible";
  clone.style.boxShadow = "none";
  const width = element.offsetWidth || element.getBoundingClientRect().width;
  clone.style.width = `${width}px`;
  clone.style.boxSizing = "border-box";
  return {
    markup: clone.outerHTML,
    fontCss: `${fontRules()}\n${pseudoRules.join("\n")}`,
    title: element.dataset.printTitle || "Bewerbungsunterlagen",
    baseUrl: document.baseURI,
    width,
  };
}

export function calculatePrintLayout(width: number, height: number, settings: PrintSettings): PrintLayout {
  const pageWidth = (settings.orientation === "portrait" ? 210 : 297) * PX_PER_MM;
  const pageHeight = (settings.orientation === "portrait" ? 297 : 210) * PX_PER_MM;
  const contentWidth = pageWidth - (settings.margins.left + settings.margins.right) * PX_PER_MM;
  const contentHeight = pageHeight - (settings.margins.top + settings.margins.bottom) * PX_PER_MM;
  const fitWidth = contentWidth / Math.max(1, width);
  const scale = Math.max(Number.EPSILON, (settings.mode === "fit" ? Math.min(fitWidth, contentHeight / Math.max(1, height)) : fitWidth) * settings.scalePercent / 100);
  return { pageWidth, pageHeight, contentWidth, contentHeight, scale, pages: settings.mode === "fit" ? 1 : Math.max(1, Math.ceil(height * scale / contentHeight)) };
}

interface Line { top: number; bottom: number }

function mergeTextLines(lines: Line[]): Line[] {
  const merged: Line[] = [];
  for (const line of [...lines].sort((a, b) => a.top - b.top)) {
    const previous = merged[merged.length - 1];
    if (previous && line.top < previous.bottom) previous.bottom = Math.max(previous.bottom, line.bottom);
    else merged.push({ ...line });
  }
  return merged;
}

/** Move page cuts into line gaps so adjacent pages never lose half a text line. */
export function findPageBreaks(height: number, pageHeight: number, lines: Line[]): number[] {
  const blocks = mergeTextLines(lines);
  const breaks = [0];
  while (breaks[breaks.length - 1] < height) {
    const start = breaks[breaks.length - 1];
    let end = Math.min(height, start + pageHeight);
    if (end < height) {
      const crossing = blocks.find((line) => line.top < end && line.bottom > end);
      if (crossing) end = crossing.top;
      if (end <= start) throw new Error("Ein zusammenhängender Textblock ist zu hoch für diese Seitengröße.");
    }
    breaks.push(end);
  }
  return breaks;
}

export async function renderPrintPreview(frame: HTMLIFrameElement, snapshot: DocumentSnapshot, settings: PrintSettings): Promise<PrintLayout> {
  const doc = frame.contentDocument;
  if (!doc) throw new Error("Die Druckvorschau konnte nicht geöffnet werden.");
  doc.open();
  doc.write("<!doctype html><html lang='de'><head><meta charset='utf-8'></head><body></body></html>");
  doc.close();
  doc.title = snapshot.title;
  const base = doc.createElement("base");
  base.href = snapshot.baseUrl;
  doc.head.append(base);
  const fonts = doc.createElement("style");
  fonts.textContent = snapshot.fontCss;
  doc.head.append(fonts);
  const css = doc.createElement("style");
  css.textContent = `
    @page { size: A4 ${settings.orientation}; margin: 0; }
    html, body { padding: 0; margin: 0; background: transparent; }
    *, *::before, *::after { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bw-print-page { position: relative; box-sizing: border-box; overflow: hidden; background: white; margin: 0 0 16px; break-after: page; page-break-after: always; }
    .bw-print-page:last-child { break-after: auto; page-break-after: auto; margin-bottom: 0; }
    .bw-print-viewport { position: absolute; overflow: hidden; }
    .bw-print-document { position: absolute; top: 0; left: 0; transform-origin: 0 0; }
    @media print { .bw-print-page { margin: 0; } }
  `;
  doc.head.append(css);
  const stage = doc.createElement("div");
  stage.style.width = `${snapshot.width}px`;
  stage.innerHTML = snapshot.markup;
  doc.body.append(stage);
  // Trigger font selection before observing FontFaceSet.ready.
  void stage.offsetHeight;
  await waitForDocumentAssets(doc);
  if (frame.contentDocument !== doc || !stage.isConnected) throw new Error("PRINT_PREVIEW_REPLACED");
  const root = stage.firstElementChild as HTMLElement;
  const origin = root.getBoundingClientRect();
  const lines: Line[] = [];
  let leftEdge = 0;
  let rightEdge = snapshot.width;
  let topEdge = 0;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent?.trim()) continue;
    const range = doc.createRange();
    range.selectNodeContents(walker.currentNode);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.height > 0 && rect.width > 0) {
        lines.push({ top: rect.top - origin.top, bottom: rect.bottom - origin.top });
        leftEdge = Math.min(leftEdge, rect.left - origin.left);
        rightEdge = Math.max(rightEdge, rect.right - origin.left);
        topEdge = Math.min(topEdge, rect.top - origin.top);
      }
    }
  }
  for (const line of lines) { line.top -= topEdge; line.bottom -= topEdge; }
  const documentWidth = rightEdge - leftEdge + 1;
  const height = Math.max(root.scrollHeight - topEdge, origin.height - topEdge, ...lines.map((line) => line.bottom)) + 2;
  const layout = calculatePrintLayout(documentWidth, height, settings);
  if (settings.mode === "flow" && lines.length) {
    // Even an unusually large text line must remain intact.
    const tallestBlock = Math.max(...mergeTextLines(lines).map((line) => line.bottom - line.top));
    layout.scale = Math.min(layout.scale, layout.contentHeight / (tallestBlock + 2));
  }
  const breaks = settings.mode === "fit" ? [0, height] : findPageBreaks(height, layout.contentHeight / layout.scale, lines);
  layout.pages = breaks.length - 1;
  const align = settings.horizontal === "left" ? 0 : settings.horizontal === "right" ? 1 : 0.5;
  const left = settings.margins.left * PX_PER_MM + (layout.contentWidth - documentWidth * layout.scale) * align;
  const fragment = doc.createDocumentFragment();
  for (let index = 0; index < layout.pages; index++) {
    const page = doc.createElement("section");
    page.className = "bw-print-page";
    page.dataset.printPage = String(index + 1);
    page.style.width = `${layout.pageWidth}px`;
    page.style.height = `${layout.pageHeight}px`;
    if (settings.grayscale) page.style.filter = "grayscale(1)";
    const viewport = doc.createElement("div");
    viewport.className = "bw-print-viewport";
    const sliceHeight = (breaks[index + 1] - breaks[index]) * layout.scale;
    const vertical = settings.mode === "fit" && settings.vertical === "center" ? (layout.contentHeight - sliceHeight) / 2 : 0;
    Object.assign(viewport.style, { left: `${left}px`, top: `${settings.margins.top * PX_PER_MM + vertical}px`, width: `${documentWidth * layout.scale}px`, height: `${sliceHeight}px` });
    const document = doc.createElement("div");
    document.className = "bw-print-document";
    document.style.width = `${documentWidth}px`;
    document.style.paddingLeft = `${-leftEdge}px`;
    document.style.paddingTop = `${-topEdge}px`;
    document.style.boxSizing = "border-box";
    document.style.transform = `translateY(${-breaks[index] * layout.scale}px) scale(${layout.scale})`;
    document.append(root.cloneNode(true));
    viewport.append(document);
    page.append(viewport);
    fragment.append(page);
  }
  stage.remove();
  doc.body.append(fragment);
  return layout;
}
