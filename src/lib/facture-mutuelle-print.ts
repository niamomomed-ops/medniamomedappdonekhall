// HTML imprimable d'une facture mutuelle — style propre A4, fond blanc, sans
// pointillés, sans image de fond. Deux templates : Khallouki & Cabinet.

export type FactureMutuellePrintData = {
  numero_facture: string;
  date_facture: string;
  nom_facture: string;
  beneficiaire_nom: string | null;
  verre_description: string | null;
  od_sphere: number | null;
  od_cylindre: number | null;
  od_axe: number | null;
  od_addition: number | null;
  og_sphere: number | null;
  og_cylindre: number | null;
  og_axe: number | null;
  og_addition: number | null;
  lentilles: string | null;
  prix_monture: number;
  prix_verre: number;
  total: number;
  montant_lettres: string;
  payee_espece: boolean;
  show_code_inpe?: boolean;
  profil: {
    nom: string | null;
    slogan: string | null;
    adresse: string | null;
    telephone: string | null;
    whatsapp: string | null;
    email: string | null;
    site_web: string | null;
    ice: string | null;
    rc: string | null;
    if_fiscal: string | null;
    ip: string | null;
    cnss: string | null;
    patente: string | null;
    code_inpe: string | null;
    couleur_principale: string | null;
    logo_url: string | null;
  };
  template: "khallouki" | "cabinet";
};

const fmtMoney = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const fmtSigned2 = (n: number | null | undefined): string => {
  if (n == null) return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const s = v.toFixed(2);
  return v > 0 ? `+${s}` : s;
};

const fmtDate = (iso: string): string => {
  if (!iso) return "\u00a0\u00a0\u00a0\u00a0\u00a0/\u00a0\u00a0\u00a0\u00a0\u00a0/\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c] as string);

/** Supprime la civilité en tête de nom : M., Mr., Mme., Mlle., Enf., Dr., Pr. */
export function stripCivility(name: string | null | undefined): string {
  return (name ?? "")
    .replace(/^\s*(M\.|Mr\.?|Mme\.?|Mlle\.?|Enf\.?|Dr\.?|Pr\.?)\s+/i, "")
    .trim();
}

/** Format normalisé d'un œil (cf. snapshot commande). */
function formatEye(
  sphere: number | null,
  cylinder: number | null,
  axe: number | null,
): string {
  if (sphere == null && cylinder == null) return "—";
  const s = Number(sphere ?? 0);
  const c = Number(cylinder ?? 0);
  const spherePart = s === 0 ? "Plan" : fmtSigned2(s);
  if (c === 0) return `${spherePart} sphérique`;
  const axeTxt = axe != null ? `${axe}°` : "—";
  return `${spherePart} (${fmtSigned2(c)} : ${axeTxt})`;
}

function formatAddition(odAdd: number | null, ogAdd: number | null): string {
  const a = odAdd == null ? null : Number(odAdd);
  const b = ogAdd == null ? null : Number(ogAdd);
  if ((a == null || a === 0) && (b == null || b === 0)) return "—";
  if (a != null && b != null && a === b) return fmtSigned2(a);
  return `OD ${fmtSigned2(a)} / OG ${fmtSigned2(b)}`;
}

function fiscalLine(p: FactureMutuellePrintData["profil"]): string {
  const parts: string[] = [];
  if (p.ice) parts.push(`ICE : ${p.ice}`);
  if (p.rc) parts.push(`RC : ${p.rc}`);
  if (p.if_fiscal) parts.push(`IF : ${p.if_fiscal}`);
  if (p.ip) parts.push(`IP : ${p.ip}`);
  if (p.cnss) parts.push(`CNSS : ${p.cnss}`);
  if (p.patente) parts.push(`Patente : ${p.patente}`);
  return parts.join(" · ");
}

function commonStyles(color: string): string {
  return `
  @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&display=swap');
  @page { size: A4 portrait; margin: 8mm 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #111; font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 10pt; }
  .toolbar { padding: 10px; text-align: center; background: #f3f4f6; }
  .toolbar button { padding: 8px 18px; font-size: 14px; border: none; border-radius: 6px; background: ${color}; color: #fff; cursor: pointer; }
  .toolbar button + button { margin-left: 8px; background: #6b7280; }
  .sheet { width: 190mm; max-height: 281mm; overflow: hidden; margin: 0 auto; padding: 2mm; background: #fff; page-break-after: avoid; page-break-inside: avoid; }
  .sheet, .sheet * { page-break-inside: avoid; }
  h1, h2, h3 { margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  .num { font-variant-numeric: tabular-nums; }
  .right { text-align: right; }
  .muted { color: #555; }
  hr.sep { border: none; border-top: 1px solid #222; margin: 3mm 0; }
  hr.thin { border: none; border-top: 1px solid #bbb; margin: 2mm 0; }

  /* Handwritten values */
  .hw { font-family: 'Caveat', cursive; font-weight: 600; font-size: 18pt; color: #0b3d91; line-height: 1.2; }
  .hw-sm { font-family: 'Caveat', cursive; font-weight: 600; font-size: 15pt; color: #0b3d91; }
  .hw-md { font-family: 'Caveat', cursive; font-weight: 600; font-size: 17pt; color: #0b3d91; }
  .hw-lg { font-family: 'Caveat', cursive; font-weight: 700; font-size: 22pt; color: #0b3d91; }

  /* Stamp "Payée en espèce" */
  .stamp {
    display: inline-block;
    border: 3px solid #16a34a;
    color: #16a34a;
    padding: 6px 18px;
    font-weight: 800;
    letter-spacing: 1px;
    font-size: 14pt;
    transform: rotate(-8deg);
    text-transform: uppercase;
    border-radius: 6px;
  }

  /* Stamp "Code INPE" — encre bleue style tampon humide */
  .inpe-stamp {
    display: inline-block;
    border: 2.5px solid #2563d6;
    color: #2563d6;
    padding: 4px 14px 5px;
    font-family: 'Courier New', Courier, monospace;
    font-weight: 800;
    letter-spacing: 2px;
    text-align: center;
    line-height: 1.15;
    text-transform: uppercase;
    transform: rotate(-3deg);
    border-radius: 3px;
    opacity: 0.88;
    box-shadow: inset 0 0 0 1px rgba(37, 99, 214, 0.25);
    text-shadow: 0 0 1px rgba(37, 99, 214, 0.4);
  }
  .inpe-stamp .l1 { display: block; font-size: 12pt; }
  .inpe-stamp .l2 { display: block; font-size: 14pt; margin-top: 1px; }

  .verre-block { margin-top: 2mm; }
  .verre-block .row { display: flex; gap: 6px; align-items: baseline; margin: 1.5mm 0; }
  .verre-block .lbl { min-width: 70px; font-weight: 600; color: #333; font-size: 10.5pt; }

  .total-box { border: 2px solid ${color}; padding: 8px 12px; border-radius: 6px; }

  @media print {
    .toolbar { display: none; }
    .sheet { max-width: none; max-height: none; padding: 0; }
    html, body { height: auto; }
  }
  `;
}

function verreBlock(d: FactureMutuellePrintData): string {
  const od = formatEye(d.od_sphere, d.od_cylindre, d.od_axe);
  const og = formatEye(d.og_sphere, d.og_cylindre, d.og_axe);
  const add = formatAddition(d.od_addition, d.og_addition);
  return `
  <div class="verre-block">
    <div class="row"><span class="lbl">Verre :</span><span class="hw">${esc(d.verre_description ?? "—")}</span></div>
    <div class="row"><span class="lbl">OD :</span><span class="hw">${esc(od)}</span></div>
    <div class="row"><span class="lbl">OG :</span><span class="hw">${esc(og)}</span></div>
    <div class="row"><span class="lbl">ADD :</span><span class="hw">${esc(add)}</span></div>
    ${d.lentilles ? `<div class="row"><span class="lbl">Lentilles :</span><span class="hw">${esc(d.lentilles)}</span></div>` : ""}
  </div>`;
}

function totalsBlock(d: FactureMutuellePrintData, color: string): string {
  const showInpe = d.show_code_inpe !== false && d.profil.code_inpe;
  return `
  <table style="margin-top:3mm;">
    <tbody>
      <tr><td class="muted">Prix Monture</td><td class="right num hw-md">${fmtMoney(d.prix_monture)} DH</td></tr>
      <tr><td class="muted">Prix Verre</td><td class="right num hw-md">${fmtMoney(d.prix_verre)} DH</td></tr>
      <tr><td colspan="2"><hr class="thin" /></td></tr>
      <tr>
        <td style="font-weight:700;font-size:13pt;">TOTAL TTC</td>
        <td class="right num hw-lg" style="color:${color};">${fmtMoney(d.total)} DH</td>
      </tr>
      ${showInpe ? `<tr><td colspan="2" class="right" style="padding-top:2mm;">
        <span class="inpe-stamp"><span class="l1">Code INPE</span><span class="l2">${esc(d.profil.code_inpe)}</span></span>
      </td></tr>` : ""}
    </tbody>
  </table>
  <p style="margin-top:2mm;"><span class="muted">Arrêtée la présente facture à la somme de :</span><br/>
    <span class="hw">« ${esc(d.montant_lettres)} »</span>
  </p>
  ${d.payee_espece ? `<div style="margin-top:3mm;"><span class="stamp">Payée en espèce</span></div>` : ""}
  `;
}

function templateKhallouki(d: FactureMutuellePrintData, color: string, logoUrl: string | null): string {
  const p = d.profil;
  const clientName = stripCivility(d.beneficiaire_nom || d.nom_facture);
  return `
  <div class="sheet">
    <table>
      <tr>
        <td style="width:40%;vertical-align:top;">
          ${logoUrl ? `<img src="${esc(logoUrl)}" alt="logo" style="max-height:110px;max-width:240px;object-fit:contain;" />` : ""}
        </td>
        <td style="vertical-align:top;text-align:right;">
          <h1 style="font-size:18pt;color:${color};">${esc(p.nom ?? "")}</h1>
          ${p.slogan ? `<p style="margin-top:2px;font-weight:700;font-size:13pt;color:#333;">${esc(p.slogan)}</p>` : ""}
          ${p.adresse ? `<p style="margin-top:3px;font-size:10pt;">${esc(p.adresse)}</p>` : ""}
          ${p.telephone ? `<p style="margin-top:2px;font-size:10pt;">Tél : ${esc(p.telephone)}</p>` : ""}
          <p class="muted" style="margin-top:2px;font-size:9pt;">${esc(fiscalLine(p))}</p>
        </td>
      </tr>
    </table>
    <hr class="sep" />

    <table>
      <tr>
        <td><h2 style="font-size:16pt;">FACTURE N° <span class="hw-lg">${esc(d.numero_facture)}</span></h2></td>
        <td class="right"><span class="muted">Date :</span> <span class="hw">${esc(fmtDate(d.date_facture))}</span></td>
      </tr>
    </table>

    <p style="margin-top:3mm;"><span class="muted">Nom client :</span> <span class="hw">${esc(clientName)}</span></p>

    <hr class="thin" />
    ${verreBlock(d)}

    ${totalsBlock(d, color)}

    <hr class="sep" />
    <table>
      <tr>
        <td class="muted">Signature & Cachet</td>
        <td class="right">_________________________</td>
      </tr>
    </table>
  </div>
  `;
}

function templateCabinet(d: FactureMutuellePrintData, color: string, logoUrl: string | null): string {
  const p = d.profil;
  const clientName = stripCivility(d.beneficiaire_nom || d.nom_facture);
  return `
  <div class="sheet">
    <table>
      <tr>
        <td style="vertical-align:top;">
          <h1 style="font-size:20pt;color:${color};letter-spacing:0.5px;">${esc(p.nom ?? "")}</h1>
          ${p.slogan ? `<p style="font-weight:700;font-size:13pt;color:#333;margin-top:2px;">${esc(p.slogan)}</p>` : ""}
        </td>
        <td style="width:40%;vertical-align:top;text-align:right;">
          ${logoUrl ? `<img src="${esc(logoUrl)}" alt="logo" style="max-height:120px;max-width:240px;object-fit:contain;" />` : ""}
        </td>
      </tr>
    </table>
    <p style="font-size:10pt;margin-top:2mm;">
      ${p.adresse ? esc(p.adresse) : ""}${p.telephone ? ` — Tél : ${esc(p.telephone)}` : ""}
    </p>
    <p class="muted" style="font-size:9pt;">${esc(fiscalLine(p))}</p>
    <hr class="sep" />

    <table style="margin-bottom:3mm;">
      <tr>
        <td><b>Facture N°</b> <span class="hw">${esc(d.numero_facture)}</span></td>
        <td class="right"><b>Date :</b> <span class="hw">${esc(fmtDate(d.date_facture))}</span></td>
      </tr>
      <tr>
        <td colspan="2" style="padding-top:2mm;">
          <b>Nom client :</b> <span class="hw">${esc(clientName)}</span>
        </td>
      </tr>
    </table>

    <h3 style="margin-bottom:2mm;color:${color};">Correction optique</h3>
    ${verreBlock(d)}

    ${totalsBlock(d, color)}

    <hr class="sep" />
    <p class="muted right">Signature & Cachet</p>
    <p class="right">_________________________</p>
  </div>
  `;
}

export function buildFactureMutuelleHtml(d: FactureMutuellePrintData, logoUrl: string | null): string {
  const color = d.profil.couleur_principale || "#2563EB";
  const body =
    d.template === "cabinet" ? templateCabinet(d, color, logoUrl) : templateKhallouki(d, color, logoUrl);
  return `<!DOCTYPE html><html lang="fr"><head>
<meta charset="utf-8" />
<title>Facture ${esc(d.numero_facture)}</title>
<style>${commonStyles(color)}</style>
</head><body>
<div class="toolbar">
  <button onclick="window.print()">🖨️ Imprimer</button>
  <button onclick="window.close()">Fermer</button>
</div>
${body}
</body></html>`;
}

export function openFactureMutuellePrint(html: string) {
  // Lazy import — this file is imported from client bundles that must not
  // pay for QZ Tray unless someone actually prints.
  void import("@/lib/print/print").then(({ printDocument }) =>
    printDocument({
      kind: "facture",
      html,
      fallbackWindow: { width: 900, height: 1000 },
    }),
  );
}

export function pickTemplate(profilNom: string | null | undefined): "khallouki" | "cabinet" {
  const n = (profilNom ?? "").toLowerCase();
  if (n.includes("cabinet")) return "cabinet";
  return "khallouki";
}
