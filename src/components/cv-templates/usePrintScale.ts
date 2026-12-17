import { type RefObject, useCallback } from "react";
import { requestDocumentPrint } from "@/components/print/documentPrint";

/**
 * Kompatibilitätsadapter für ältere Templates. A4-Anpassung und Vorschau
 * übernimmt die zentrale Druckansicht, ohne das bearbeitete Dokument zu ändern.
 */
export function usePrintScale(
  docRef: RefObject<HTMLDivElement | null>,
  ..._legacyOptions: number[]
) {
  return useCallback(() => requestDocumentPrint(docRef.current), [docRef]);
}
