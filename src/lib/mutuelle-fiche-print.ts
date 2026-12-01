// Construction des documents HTML d'impression des fiches mutuelles
// (ticket 72mm agent de vente et fiche A5 admin), utilisés à la fois par
// les dialogues d'impression unitaire et par l'impression groupée.

import { printHeaderHtml } from "@/lib/print/print-header";

/** Document HTML complet du ticket 72mm (agent de vente). */
export function mutuelleFicheHtml(bodyHtml: string, numeroDemande: string): string {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Demande mutuelle ${numeroDemande}</title>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        font-family: 'Courier New', Courier, monospace;
        font-size: 13px;
        line-height: 1.45;
        color: #000;
        background: #fff;
        width: 72mm;
        font-weight: 600;
        padding: 2mm 3mm;
      }
      table { width: 100%; border-collapse: collapse; }
      td { font-size: 13px; font-weight: 600; }
      td.client-name-cell { font-size: 30px; font-weight: 900; }
      @page { size: 72mm auto; margin: 0; }
      @media print {
        html { margin: 0 !important; padding: 0 !important; }
        body { margin: 0 !important; padding: 2mm 3mm !important; }
      }
    </style>
  </head>
  <body><div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>${printHeaderHtml(null)}${bodyHtml}<div style="height:5mm;background:#000;margin:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div></body>
</html>`;
}

/** Document HTML complet de la fiche A5 (admin). */
export function mutuelleAdminFicheHtml(
  bodyHtml: string,
  numeroDemande: string,
  magasinNom: string | null,
): string {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Demande mutuelle ${numeroDemande}</title>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        color: #111827;
        background: #fff;
        padding: 0;
      }
      @page { size: A5; margin: 10mm; }
    </style>
  </head>
  <body>${printHeaderHtml(magasinNom)}${bodyHtml}</body>
</html>`;
}

/** Fusionne plusieurs documents complets en un seul (une fiche par page). */
export function mergeFicheHtml(htmls: string[]): string {
  const first = htmls[0];
  const bodyIdx = first.search(/<body[^>]*>/i);
  const head = bodyIdx >= 0 ? first.slice(0, bodyIdx) : "<!DOCTYPE html><html><head></head>";
  const bodies = htmls.map((h) => {
    const m = /<body[^>]*>([\s\S]*)<\/body>/i.exec(h);
    return m ? m[1] : h;
  });
  return `${head}<body>${bodies
    .map(
      (b, i) =>
        `<div style="position:relative;${i < bodies.length - 1 ? "page-break-after:always;break-after:page;" : ""}">${b}</div>`,
    )
    .join("\n")}</body></html>`;
}
