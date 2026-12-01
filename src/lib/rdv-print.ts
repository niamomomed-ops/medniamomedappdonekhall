import type { RdvRow } from "@/lib/rendez-vous.functions";
import { formatFrDate, formatRdvCell } from "@/lib/rdv";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );
}

export function openRdvPrint(opts: {
  title: string;
  rangeLabel: string;
  rows: RdvRow[];
}): void {
  const { title, rangeLabel, rows } = opts;
  const now = new Date();
  const genDate = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;

  const desktopRows = rows
    .map(
      (r, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${esc(r.client_nom)}</td>
        <td>${esc(r.telephone ?? r.whatsapp ?? "—")}</td>
        <td class="num">#${r.numero_commande ?? "—"}</td>
        <td>${esc(formatFrDate(r.date_livraison))}</td>
        <td>${r.rdv_duree_mois} mois</td>
        <td><strong>${esc(formatRdvCell(r.reminder_date))}</strong></td>
      </tr>`,
    )
    .join("");

  const mobileCards = rows
    .map(
      (r, i) => `
      <div class="card">
        <div class="card-h">
          <span class="badge">#${i + 1}</span>
          <strong>${esc(r.client_nom)}</strong>
        </div>
        <div class="row"><span>Téléphone</span><b>${esc(r.telephone ?? r.whatsapp ?? "—")}</b></div>
        <div class="row"><span>Commande</span><b>#${r.numero_commande ?? "—"}</b></div>
        <div class="row"><span>Livraison</span><b>${esc(formatFrDate(r.date_livraison))}</b></div>
        <div class="row"><span>Durée</span><b>${r.rdv_duree_mois} mois</b></div>
        <div class="row rdv"><span>Rendez-vous</span><b>${esc(formatRdvCell(r.reminder_date))}</b></div>
      </div>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Segoe UI, Roboto, Arial, sans-serif; color: #111; margin: 16px; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .meta { color: #555; font-size: 12px; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f4f4f4; font-weight: 700; }
  td.num { text-align: center; white-space: nowrap; }
  .empty { padding: 24px; text-align: center; color: #666; }
  .cards { display: none; }
  .card { border: 1px solid #ddd; border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; }
  .card-h { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 15px; }
  .badge { background: #111; color: #fff; border-radius: 999px; padding: 2px 8px; font-size: 11px; }
  .row { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; padding: 3px 0; border-top: 1px dashed #eee; }
  .row span { color: #666; }
  .row.rdv b { color: #b45309; }
  .actions { position: fixed; top: 10px; right: 10px; }
  .actions button { padding: 8px 14px; font-size: 13px; border: 1px solid #111; background: #111; color: #fff; border-radius: 6px; cursor: pointer; }
  @media (max-width: 640px) {
    table { display: none; }
    .cards { display: block; }
  }
  @media print {
    .actions { display: none; }
    body { margin: 8mm; }
    table { display: table; }
    .cards { display: none; }
    @page { size: A4; margin: 10mm; }
  }
</style>
</head><body>
  <div class="actions"><button onclick="window.print()">Imprimer / PDF</button></div>
  <h1>${esc(title)}</h1>
  <div class="meta">Filtre : ${esc(rangeLabel)} — ${rows.length} rendez-vous — Généré le ${genDate}</div>
  ${
    rows.length === 0
      ? `<div class="empty">Aucun rendez-vous.</div>`
      : `<table>
      <thead><tr>
        <th>#</th><th>Client</th><th>Téléphone</th><th>Commande</th>
        <th>Livraison</th><th>Durée</th><th>Rendez-vous</th>
      </tr></thead>
      <tbody>${desktopRows}</tbody>
    </table>
    <div class="cards">${mobileCards}</div>`
  }
<script>window.addEventListener('load', () => setTimeout(() => window.print(), 300));</script>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
