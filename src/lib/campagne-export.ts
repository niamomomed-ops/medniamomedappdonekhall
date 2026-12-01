// Export PDF de la liste des patients d'une campagne ophtalmologique.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";
import { formatPhoneDisplay } from "@/lib/phone";
import type { CampagnePatientRow } from "@/lib/campagnes.schemas";

export type CampagneExportInfo = {
  nom: string;
  date_campagne?: string | null;
  medecin?: string | null;
  lieu?: string | null;
  prix_consultation?: number | null;
};

const fmt = (n: number) => (Number(n) || 0).toFixed(2);

export async function exportCampagnePatientsPdf(
  campagne: CampagneExportInfo,
  rows: CampagnePatientRow[],
  filtersLabel: string[],
) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const arabicOk = await ensureArabicFont(doc);
  const tableStyles = arabicOk ? { font: PDF_AR_FONT } : {};

  doc.setFontSize(15);
  if (arabicOk) doc.setFont(PDF_AR_FONT, "normal");
  doc.text(pdfText(`Campagne : ${campagne.nom}`), 14, 16);
  doc.setFontSize(9);
  const infos = [
    `Date : ${
      campagne.date_campagne
        ? new Date(campagne.date_campagne).toLocaleDateString("fr-FR")
        : "—"
    }`,
    `Médecin : ${campagne.medecin || "—"}    Lieu : ${campagne.lieu || "—"}`,
    `Édité le ${new Date().toLocaleString("fr-FR")}`,
  ];
  let y = 22;
  for (const l of infos) {
    doc.text(pdfText(l), 14, y);
    y += 5;
  }

  // Filtres appliqués (en haut du document)
  autoTable(doc, {
    startY: y + 1,
    head: pdfRows([["Filtres appliqués"]]),
    body: pdfRows(
      filtersLabel.length ? filtersLabel.map((f) => [f]) : [["Aucun filtre"]],
    ),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [90, 90, 90], ...tableStyles },
    theme: "grid",
  });
  y = (doc as any).lastAutoTable.finalY + 2;

  const total = rows.reduce((s, r) => s + (Number(r.montant) || 0), 0);
  const recap = [
    { label: "Inscrits", value: String(rows.length) },
    { label: "Confirmés", value: String(rows.filter((r) => r.confirme_appele).length) },
    { label: "Examinés", value: String(rows.filter((r) => r.examine).length) },
    { label: "Payés", value: String(rows.filter((r) => r.paye).length) },
    { label: "Total encaissé", value: `${fmt(total)} DH` },
  ];

  autoTable(doc, {
    startY: y + 2,
    head: pdfRows([recap.map((r) => r.label)]),
    body: pdfRows([recap.map((r) => r.value)]),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [26, 79, 138], ...tableStyles },
    theme: "grid",
  });

  const body = rows.map((r, i) => [
    String(i + 1),
    r.client_nom,
    r.client_telephone ? formatPhoneDisplay(r.client_telephone) : "—",
    new Date(r.created_at).toLocaleDateString("fr-FR"),
    fmt(r.montant),
    r.paye ? "Oui" : "Non",
    r.confirme_appele ? "Oui" : "Non",
    r.examine ? "Oui" : "Non",
  ]);

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 6,
    head: pdfRows([
      ["N°", "Nom", "Téléphone", "Inscription", "Montant", "Payé", "Confirmé", "Examiné"],
    ]),
    body: pdfRows(body),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [26, 79, 138], ...tableStyles },
    theme: "striped",
  });

  doc.save(
    `campagne-${campagne.nom.replace(/[^\w\-]+/g, "-").toLowerCase()}-${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`,
  );
}
