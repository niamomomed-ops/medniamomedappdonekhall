// Export PDF / CSV de la liste des transactions filtrée.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ensureArabicFont, pdfRows, pdfText, PDF_AR_FONT } from "@/lib/pdf/arabic";

export type ExportTx = {
  id: string;
  type: "entree" | "sortie";
  amount: number;
  description: string | null;
  created_at: string;
  created_by_user: { name: string; email: string } | null;
  agent_user: { name: string; email: string } | null;
};

export type ExportFilters = {
  dateFrom?: string;
  dateTo?: string;
  agentName?: string;
  typeLabel?: string;
  createdByName?: string;
  sortLabel?: string;
};

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: false,
  });

const fmtDateTime = (iso: string) => (iso ? new Date(iso).toLocaleString("fr-FR") : "—");

export function summarizeTransactions(list: ExportTx[]) {
  let entreesCount = 0;
  let sortiesCount = 0;
  let entrees = 0;
  let sorties = 0;
  for (const t of list) {
    const n = Number(t.amount) || 0;
    if (t.type === "entree") {
      entreesCount += 1;
      entrees += n;
    } else {
      sortiesCount += 1;
      sorties += n;
    }
  }
  return {
    count: list.length,
    entreesCount,
    sortiesCount,
    entrees,
    sorties,
    net: entrees - sorties,
  };
}

function filterLines(f: ExportFilters): string[] {
  const parts: string[] = [];
  parts.push(
    `Période : ${f.dateFrom ? new Date(f.dateFrom).toLocaleDateString("fr-FR") : "Début"} → ${
      f.dateTo ? new Date(f.dateTo).toLocaleDateString("fr-FR") : "Aujourd'hui"
    }`,
  );
  parts.push(`Agent : ${f.agentName || "Tous les agents"}`);
  parts.push(`Type : ${f.typeLabel || "Tous les types"}`);
  parts.push(`Effectué par : ${f.createdByName || "Tous les utilisateurs"}`);
  if (f.sortLabel) parts.push(`Tri : ${f.sortLabel}`);
  return parts;
}

export async function buildTransactionsPdf(
  list: ExportTx[],
  filters: ExportFilters,
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const arabicOk = await ensureArabicFont(doc);
  const tableStyles = arabicOk ? { font: PDF_AR_FONT } : {};
  const s = summarizeTransactions(list);

  doc.setFontSize(16);
  doc.text(pdfText("Liste des transactions"), 14, 16);
  doc.setFontSize(9);
  if (arabicOk) doc.setFont(PDF_AR_FONT, "normal");
  doc.text(pdfText(`Édité le ${new Date().toLocaleString("fr-FR")}`), 14, 22);

  const lines = filterLines(filters);
  let y = 28;
  for (const l of lines) {
    doc.text(pdfText(l), 14, y);
    y += 5;
  }

  const recapCols = [
    { label: "Transactions", value: String(s.count) },
    { label: "Entrées", value: `${s.entreesCount} / +${fmt(s.entrees)} DH` },
    { label: "Sorties", value: `${s.sortiesCount} / -${fmt(s.sorties)} DH` },
    {
      label: "Résultat net",
      value: `${s.net >= 0 ? "+" : "-"}${fmt(Math.abs(s.net))} DH`,
    },
  ];

  autoTable(doc, {
    startY: y + 2,
    head: pdfRows([recapCols.map((c) => c.label)]),
    body: pdfRows([recapCols.map((c) => c.value)]),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [30, 41, 59], ...tableStyles },
    theme: "grid",
  });

  const rows = list.map((t) => [
    fmtDateTime(t.created_at),
    t.type === "entree" ? "Entrée" : "Sortie",
    t.description ?? "—",
    t.agent_user?.name ?? "—",
    t.created_by_user?.name ?? "—",
    `${t.type === "entree" ? "+" : "-"}${fmt(Math.abs(Number(t.amount) || 0))}`,
  ]);

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 6,
    head: pdfRows([["Date", "Type", "Description", "Agent", "Effectué par", "Montant"]]),
    body: pdfRows(rows),
    styles: { fontSize: 8, ...tableStyles },
    headStyles: { fillColor: [30, 41, 59], ...tableStyles },
    theme: "striped",
  });

  return doc;
}

export async function exportTransactionsPdf(list: ExportTx[], filters: ExportFilters) {
  const doc = await buildTransactionsPdf(list, filters);
  doc.save(`transactions-${new Date().toISOString().slice(0, 10)}.pdf`);
}

function csvCell(v: string | number) {
  const s = String(v ?? "");
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportTransactionsCsv(list: ExportTx[], filters: ExportFilters) {
  const s = summarizeTransactions(list);
  const lines: string[] = [];
  for (const l of filterLines(filters)) lines.push(csvCell(l));
  lines.push("");
  lines.push(["Transactions", "Nb entrées", "Total entrées", "Nb sorties", "Total sorties", "Net"].join(";"));
  lines.push(
    [s.count, s.entreesCount, fmt(s.entrees), s.sortiesCount, fmt(s.sorties), fmt(s.net)].join(";"),
  );
  lines.push("");
  lines.push(["Date", "Type", "Description", "Agent", "Effectué par", "Montant"].join(";"));
  for (const t of list) {
    lines.push(
      [
        fmtDateTime(t.created_at),
        t.type === "entree" ? "Entrée" : "Sortie",
        t.description ?? "",
        t.agent_user?.name ?? "",
        t.created_by_user?.name ?? "",
        `${t.type === "entree" ? "" : "-"}${fmt(Math.abs(Number(t.amount) || 0))}`,
      ]
        .map(csvCell)
        .join(";"),
    );
  }
  const blob = new Blob(["\ufeff" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
