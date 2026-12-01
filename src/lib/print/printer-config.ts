// Per-workstation printer configuration stored in localStorage.
// Each computer picks which of its local printers is used for A5 documents
// (factures, journal de caisse) and which is the thermal 80mm printer
// (fiche monture, reçu paiement, carte de visite).

export type PrinterKind = "a5" | "thermal";

export type DocumentKind =
  | "facture"
  | "journal_caisse"
  | "fiche_monture"
  | "recu"
  | "carte_visite";

const KEYS: Record<PrinterKind, string> = {
  a5: "qz.printer.a5",
  thermal: "qz.printer.thermal",
};

export const DOC_TO_KIND: Record<DocumentKind, PrinterKind> = {
  facture: "a5",
  journal_caisse: "a5",
  fiche_monture: "thermal",
  recu: "thermal",
  carte_visite: "thermal",
};

export const DOC_WIDTH_MM: Record<DocumentKind, number> = {
  facture: 148, // A5 portrait width
  journal_caisse: 210, // A4 width (portrait) — printed at 100%
  fiche_monture: 80,
  recu: 80,
  carte_visite: 80,
};

export function getPrinter(kind: PrinterKind): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(KEYS[kind]);
  } catch {
    return null;
  }
}

export function setPrinter(kind: PrinterKind, name: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (name) window.localStorage.setItem(KEYS[kind], name);
    else window.localStorage.removeItem(KEYS[kind]);
  } catch {
    /* noop */
  }
}

export function getPrinterForDocument(doc: DocumentKind): string | null {
  return getPrinter(DOC_TO_KIND[doc]);
}