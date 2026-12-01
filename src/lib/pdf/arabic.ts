// Arabic support for jsPDF exports.
//
// jsPDF's core fonts (Helvetica…) have no Arabic glyphs, so Arabic text comes
// out corrupted. We lazily embed Amiri (Latin + Arabic) and shape the text into
// presentation forms with a simple RTL reordering, because jsPDF applies
// neither the font's GSUB rules nor the bidi algorithm.

import type jsPDF from "jspdf";
import reshaperPkg from "arabic-persian-reshaper";
const { ArabicShaper } = reshaperPkg as any;

export const PDF_AR_FONT = "Amiri";

const AR_CHARS = "\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
const AR_RANGE = new RegExp(`[${AR_CHARS}]`);
const RUN_SPLIT = new RegExp(`[${AR_CHARS}\\s]+|[^${AR_CHARS}]+`, "g");

export function hasArabic(value: unknown): boolean {
  return typeof value === "string" && AR_RANGE.test(value);
}

/** Registers the Amiri font on the document. Safe to call multiple times. */
export async function ensureArabicFont(doc: jsPDF): Promise<boolean> {
  try {
    if ((doc.getFontList() as Record<string, unknown>)[PDF_AR_FONT]) {
      doc.setFont(PDF_AR_FONT, "normal");
      return true;
    }
    const { AMIRI_REGULAR_BASE64 } = await import("./amiri-font");
    doc.addFileToVFS("Amiri-Regular.ttf", AMIRI_REGULAR_BASE64);
    doc.addFont("Amiri-Regular.ttf", PDF_AR_FONT, "normal");
    doc.addFont("Amiri-Regular.ttf", PDF_AR_FONT, "bold");
    doc.setFont(PDF_AR_FONT, "normal");
    return true;
  } catch (err) {
    console.warn("[pdf] Arabic font unavailable:", err);
    return false;
  }
}

function reverseGraphemes(s: string) {
  return Array.from(s).reverse().join("");
}

/**
 * Converts Arabic letters to their contextual presentation forms and reorders
 * the string so it reads right-to-left once drawn LTR by jsPDF.
 */
export function shapeArabic(value: unknown): string {
  if (value == null) return "";
  const text = typeof value === "string" ? value : String(value);
  if (!AR_RANGE.test(text)) return text;

  let shaped = text;
  try {
    shaped = ArabicShaper.convertArabic(text);
  } catch {
    /* keep the raw text if shaping fails */
  }

  const runs = shaped.match(RUN_SPLIT);
  if (!runs) return shaped;

  const isRtl = (r: string) => AR_RANGE.test(r);
  const rtlLen = runs.filter(isRtl).join("").length;
  const mostlyRtl = rtlLen >= shaped.length / 2;

  const mapped = runs.map((r) => (isRtl(r) ? reverseGraphemes(r) : r));
  return (mostlyRtl ? mapped.reverse() : mapped).join("");
}

/** Shapes any value used as PDF text. */
export function pdfText(value: unknown): string {
  return shapeArabic(value);
}

/** Shapes an autoTable body/head matrix. */
export function pdfRows(rows: unknown[][]): string[][] {
  return rows.map((row) => row.map((cell) => pdfText(cell)));
}
