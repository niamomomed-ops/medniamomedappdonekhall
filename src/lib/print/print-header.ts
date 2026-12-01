// Petit entête + timestamp d'impression injecté en haut des tickets/cartes/factures
// mutuelle imprimés par le navigateur ou l'agent d'impression.

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatPrintTimestamp(d: Date = new Date()): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Petit entête HTML monospace à insérer en haut du corps imprimé.
 * Contient éventuellement le nom du magasin et toujours l'horodatage d'impression.
 */
export function printHeaderHtml(store?: string | null): string {
  const ts = formatPrintTimestamp();
  const name = (store ?? "").trim();
  const nameLine = name
    ? `<div style="font-weight:bold;">${escape(name)}</div>`
    : "";
  return `<div style="text-align:center;font-family:'Courier New',monospace;font-size:10px;color:#000;margin:0 0 4px 0;padding-bottom:2px;border-bottom:1px dashed #000;">${nameLine}<div>Imprimé le ${ts}</div></div>`;
}

function escape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}