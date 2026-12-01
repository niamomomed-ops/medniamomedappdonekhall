// Génère le PDF du journal de caisse (même sortie que le bouton "Exporter PDF"
// dans la fiche caisse) et l'imprime via QZ Tray sur l'imprimante A5
// configurée dans Paramètres → Impression. Fallback : téléchargement du PDF.

import jsPDF from "jspdf";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";
import autoTable from "jspdf-autotable";
import { getPrinterForDocument, DOC_WIDTH_MM } from "@/lib/print/printer-config";
import { connectQz, printPdfBase64 } from "@/lib/print/qz-client";
import type { JournalMovement } from "@/lib/caisses.functions";
import { TYPE_LABELS } from "@/lib/commande-labels";

/** Référence enrichie du type de commande concerné. */
const refWithType = (m: JournalMovement) => {
  const t = m.commande_type ? (TYPE_LABELS[m.commande_type] ?? m.commande_type) : null;
  return t ? `${m.reference} (${t})` : m.reference;
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });

const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("fr-FR") : "—";

const KIND_LABEL: Record<JournalMovement["kind"], string> = {
  ouverture: "Ouverture",
  avance: "Avance commande",
  entree: "Entrée manuelle",
  charge: "Sortie",
  fermeture: "Fermeture",
  fermeture_auto: "Fermeture automatique",
};

export type JournalCaisseData = {
  caisse: {
    id: string;
    status: "open" | "closed";
    opened_at: string | null;
    closed_at: string | null;
    agent_name?: string | null;
    opened_by_name?: string | null;
  };
  summary: {
    opening_balance: number;
    encaissements: number;
    charges: number;
    expected_balance: number;
    final_balance: number | null;
    ecart: number | null;
  };
  movements: JournalMovement[];
};

export async function buildJournalCaissePdf(data: JournalCaisseData): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const arabicOk = await ensureArabicFont(doc);
  renderJournalSection(doc, data, arabicOk);
  return doc;
}

/** Un seul PDF contenant le journal détaillé de chaque caisse (une section par caisse). */
export async function buildBulkJournalPdf(journals: JournalCaisseData[]): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const arabicOk = await ensureArabicFont(doc);
  journals.forEach((j, i) => {
    if (i > 0) doc.addPage();
    renderJournalSection(doc, j, arabicOk);
  });
  return doc;
}

function renderJournalSection(doc: jsPDF, data: JournalCaisseData, arabicOk: boolean): void {
  const caisse = data.caisse;
  const s = data.summary;

  const tableStyles = arabicOk ? { font: PDF_AR_FONT } : {};

  doc.setFontSize(16);
  doc.text(pdfText("Journal de caisse"), 14, 16);
  doc.setFontSize(10);
  if (arabicOk) doc.setFont(PDF_AR_FONT, "normal");
  doc.text(
    pdfText(
      [
        `Caisse : ${caisse.id.slice(0, 8).toUpperCase()}`,
        `Agent : ${caisse.agent_name ?? caisse.opened_by_name ?? "—"}`,
      ].join("    "),
    ),
    14,
    23,
  );
  doc.text(
    pdfText([
      `Statut : ${caisse.status === "open" ? "Ouverte" : "Fermée"}`,
      `Ouverture : ${fmtDateTime(caisse.opened_at)}`,
      `Fermeture : ${caisse.closed_at ? fmtDateTime(caisse.closed_at) : "En cours"}`,
    ].join("    ")),
    14,
    29,
  );

  const summaryCols = [
    { label: "Solde démarrage", value: fmt(s.opening_balance) },
    { label: "Encaissé", value: `+${fmt(s.encaissements)}` },
    { label: "Sorties", value: `-${fmt(s.charges)}` },
    { label: "Solde attendu", value: fmt(s.expected_balance) },
    ...(s.final_balance != null ? [{ label: "Solde final", value: fmt(s.final_balance) }] : []),
    ...(s.ecart != null ? [{ label: "Écart", value: `${s.ecart >= 0 ? "+" : ""}${fmt(s.ecart)}` }] : []),
  ];

  autoTable(doc, {
    startY: 34,
    head: pdfRows([summaryCols.map((c) => c.label)]),
    body: pdfRows([summaryCols.map((c) => c.value)]),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [30, 41, 59], ...tableStyles },
    theme: "grid",
  });

  // Récap détaillé par catégorie sur une seule ligne.
  const catRows = [
    { label: "Avances", count: 0, total: 0, sign: "+" },
    { label: "Restes", count: 0, total: 0, sign: "+" },
    { label: "Versements", count: 0, total: 0, sign: "+" },
    { label: "Dettes", count: 0, total: 0, sign: "+" },
    { label: "Autres", count: 0, total: 0, sign: "+" },
    { label: "Sorties", count: 0, total: 0, sign: "-" },
  ];
  for (const m of data.movements) {
    if (m.kind === "avance") {
      catRows[0].count += 1;
      catRows[0].total += Math.abs(m.amount);
    } else if (m.kind === "entree") {
      const ref = (m.reference ?? "").toLowerCase();
      if (ref.startsWith("règlement récupération") || ref.startsWith("reglement recuperation")) {
        catRows[1].count += 1;
        catRows[1].total += m.amount;
      } else if (ref.startsWith("versement commande")) {
        catRows[2].count += 1;
        catRows[2].total += m.amount;
      } else if (ref.startsWith("remboursement dette") || ref.includes("dette client")) {
        catRows[3].count += 1;
        catRows[3].total += m.amount;
      } else {
        catRows[4].count += 1;
        catRows[4].total += m.amount;
      }
    } else if (m.kind === "charge") {
      catRows[5].count += 1;
      catRows[5].total += Math.abs(m.amount);
    }
  }

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 4,
    head: pdfRows([catRows.map((c) => c.label)]),
    body: pdfRows([catRows.map((c) => `${c.count} / ${c.sign}${fmt(c.total)}`)]),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [30, 41, 59], ...tableStyles },
    theme: "grid",
  });

  // Recompute cumulative balance (chronological asc) exactly like the fiche.
  // Tie-break: opening always first, closing always last.
  const orderKey = (m: JournalMovement) =>
    m.kind === "ouverture" ? -1 : m.kind === "fermeture" || m.kind === "fermeture_auto" ? 1 : 0;
  const chrono = [...data.movements].sort((a, b) => {
    const ta = new Date(a.occurred_at).getTime();
    const tb = new Date(b.occurred_at).getTime();
    if (ta !== tb) return ta - tb;
    return orderKey(a) - orderKey(b);
  });
  let running = 0;
  const rows = chrono.map((m) => {
    if (m.kind !== "fermeture" && m.kind !== "fermeture_auto" && !m.display_only) running += m.amount;
    return [
      fmtDateTime(m.occurred_at),
      KIND_LABEL[m.kind],
      m.is_external_creator && m.created_by_name
        ? `${refWithType(m)}\nEffectué par ${m.created_by_name}`
        : refWithType(m),
      m.client,
      m.display_only
        ? fmt(m.amount)
        : `${m.amount >= 0 ? "+" : "-"}${fmt(Math.abs(m.amount))}`,
      fmt(running),
    ];
  });

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 6,
    head: pdfRows([["Date", "Type", "Référence", "Client", "Montant", "Solde"]]),
    body: pdfRows(rows),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [30, 41, 59], ...tableStyles },
    theme: "striped",
  });
}

/** Imprime le PDF via QZ Tray sur l'imprimante A5 configurée. Fallback : download. */
export async function printJournalCaisse(data: JournalCaisseData): Promise<{
  via: "qz" | "browser";
}> {
  const doc = await buildJournalCaissePdf(data);
  const printer = getPrinterForDocument("journal_caisse");

  if (printer) {
    try {
      await connectQz();
      const dataUri = doc.output("datauristring");
      const base64 = dataUri.split(",")[1] ?? "";
      await printPdfBase64({
        printer,
        pdfBase64: base64,
        widthMm: DOC_WIDTH_MM.journal_caisse,
        marginMm: 5,
      });
      return { via: "qz" };
    } catch (err) {
      console.warn("[print] QZ Tray print failed, falling back to download:", err);
    }
  }

  doc.save(`journal-caisse-${data.caisse.id.slice(0, 8)}.pdf`);
  return { via: "browser" };
}