import qrcode from "qrcode-generator";
import { openBrowserPrint } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Reçu de paiement d'un inscrit de campagne ophtalmo (ticket 72 mm + QR fiche client). */
export function printCampagneReceipt(p: {
  campagneNom: string;
  clientId: string;
  clientNom: string;
  montant: number;
  datePaiement: Date;
  storeName?: string | null;
}) {
  const url = `${window.location.origin}/dashboard/clients/${p.clientId}`;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  const date = p.datePaiement.toLocaleDateString("fr-FR");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Reçu campagne</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Courier New',monospace;font-size:14px;width:72mm;padding:6mm 3mm;color:#000}
h1{font-size:16px;text-align:center;margin:8px 0;text-transform:uppercase}
.row{display:flex;justify-content:space-between;gap:8px;margin:4px 0}
.amt{font-size:18px;font-weight:bold}
.qr{width:40mm;margin:10px auto 4px}
.qr svg{width:100%;height:auto}
.c{text-align:center;font-size:11px}
hr{border:0;border-top:1px dashed #000;margin:8px 0}
@page{size:80mm auto;margin:4mm 0}
</style></head><body>
${printHeaderHtml(p.storeName ?? null)}
<h1>Reçu de paiement</h1>
<div class="c">${esc(p.campagneNom)}</div>
<hr>
<div class="row"><span>Patient :</span><b>${esc(p.clientNom)}</b></div>
<div class="row"><span>Date paiement :</span><b>${date}</b></div>
<div class="row"><span>Montant :</span><span class="amt">${p.montant.toFixed(2)} DH</span></div>
<hr>
<div class="qr">${svg}</div>
<div class="c">Scannez pour ouvrir la fiche client</div>
<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print()}catch(e){}},200)});</script>
</body></html>`;
  openBrowserPrint(html, { width: 420, height: 700 });
}
