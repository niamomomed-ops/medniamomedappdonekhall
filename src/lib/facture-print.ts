// Génération du HTML imprimable d'une facture sur fond image (A5 portrait).
// Le fond contient déjà les mentions fiscales (ICE/RC/IF/IP/CNSS) et le footer
// adresse/téléphone — on ne superpose plus ces informations en code.

import factureBg from "@/assets/facture-bg.png.asset.json";
import { printDocument } from "@/lib/print/print";

export type FacturePrintData = {
  numero_facture: string;
  date_facture: string; // YYYY-MM-DD
  nom_facture: string;
  client_age?: number | null;
  verre_description: string | null;
  od_sphere: number | null;
  od_cylindre: number | null;
  od_axe: number | null;
  og_sphere: number | null;
  og_cylindre: number | null;
  og_axe: number | null;
  addition: number | null;
  lentilles: string | null;
  prix_monture: number;
  prix_verre: number;
  total: number;
  montant_lettres: string;
  entreprise: {
    nom: string | null;
    slogan: string | null;
    adresse: string | null;
    ville: string | null;
    code_postal: string | null;
    telephone: string | null;
    logo_url?: string | null;
    ice: string | null;
    rc: string | null;
    if_fiscal: string | null;
    ip: string | null;
    cnss: string | null;
  };
};

const fmtMoney = (n: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const fmtSigned2 = (n: number): string => {
  const s = n.toFixed(2);
  return n > 0 ? `+${s}` : s;
};

// Format normalisé : "Plan" / "Sph sphérique" / "Sph (Cyl : Axe°)"
export function formatCorrectionOeil(
  sphere: number | null,
  cylindre: number | null,
  axe: number | null,
): string {
  if (sphere == null && cylindre == null) return "";
  const s = Number(sphere ?? 0);
  const c = Number(cylindre ?? 0);
  const sphereTxt = s === 0 ? "Plan" : fmtSigned2(s);
  if (c === 0) {
    return s === 0 ? "Plan" : `${sphereTxt} sphérique`;
  }
  const cylTxt = fmtSigned2(c);
  const axeTxt = axe != null ? `${Math.round(Number(axe))}°` : "—";
  return `${sphereTxt} (${cylTxt} : ${axeTxt})`;
}

const fmtDate = (iso: string): string => {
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

export function buildFactureHtml(f: FacturePrintData, _logoSignedUrl?: string | null): string {
  const odVal = formatCorrectionOeil(f.od_sphere, f.od_cylindre, f.od_axe);
  const ogVal = formatCorrectionOeil(f.og_sphere, f.og_cylindre, f.og_axe);
  const addVal = f.addition != null ? fmtSigned2(Number(f.addition)) : "";
  void f.client_age;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Facture ${esc(f.numero_facture)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>
  @page { size: A5 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #e5e7eb; font-family: 'Inter', sans-serif; color: #111; }
  .toolbar { padding: 10px; text-align: center; background: #f3f4f6; }
  .toolbar button { padding: 8px 18px; font-size: 14px; border: none; border-radius: 6px; background: #2563eb; color: #fff; cursor: pointer; }
  .toolbar button + button { margin-left: 8px; }
  .page-wrap { display: flex; justify-content: center; padding: 8mm 0; }
  .sheet {
    position: relative;
    width: 148mm; height: 210mm;
    box-shadow: 0 4px 16px rgba(0,0,0,0.2);
    overflow: hidden;
    background: #fff;
  }
  .bg {
    position: absolute; inset: 0;
    width: 100%; height: 100%;
    object-fit: fill;
    z-index: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  /* Valeurs manuscrites — alignées juste au-dessus de la ligne pointillée */
  .v {
    position: absolute; z-index: 1;
    font-family: 'Caveat', cursive; color: #1f2937; font-weight: 700;
    line-height: 1; white-space: nowrap; overflow: hidden;
    transform: translateY(0);
  }
  .v.right { text-align: right; }
  .v.wrap { white-space: normal; line-height: 1.15; }

  /* En-tête : N° (plus grand) et Date */
  .v-num     { top: 18.8%; left: 60%;  width: 35%; font-size: 22pt; }
  .v-date    { top: 23.6%; left: 60%;  width: 35%; font-size: 16pt; }

  /* Champs principaux — positions calibrées sur le nouveau background (1410×2000) */
  .v-nom     { top: 25.6%; left: 22%; width: 73%; font-size: 17pt; }
  .v-verre   { top: 31.0%; left: 22%; width: 73%; font-size: 17pt; }
  .v-od      { top: 35.6%; left: 22%; width: 73%; font-size: 17pt; }
  .v-og      { top: 40.2%; left: 22%; width: 73%; font-size: 17pt; }
  .v-add     { top: 44.8%; left: 22%; width: 73%; font-size: 17pt; }
  .v-lent    { top: 49.4%; left: 22%; width: 73%; font-size: 17pt; }

  /* Montant en lettres : une seule ligne, après "de :" */
  .v-somme1  { top: 53.2%; left: 60%; width: 37%; font-size: 13pt; }
  .v-somme2  { top: 57.0%; left: 4%;  width: 92%; font-size: 13pt; }

  /* Montants — chaque valeur juste après son label, pas à l'extrême droite */
  .v-monture { top: 68.4%; left: 50%; width: 28%; font-size: 16pt; text-align: left; }
  .v-pverre  { top: 71.0%; left: 50%; width: 28%; font-size: 16pt; text-align: left; }
  .v-total   { top: 73.6%; left: 50%; width: 28%; font-size: 17pt; text-align: left; }


  @media print {
    html, body { background: #fff; }
    .toolbar { display: none; }
    .page-wrap { padding: 0; }
    .sheet { box-shadow: none; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.print()">🖨️ Imprimer</button>
    <button onclick="window.close()" style="background:#6b7280;">Fermer</button>
  </div>
  <div class="page-wrap">
    <div class="sheet">
      <img class="bg" src="${factureBg.url}" alt="" />

      <div class="v v-num">${esc(f.numero_facture)}</div>
      <div class="v v-date">${esc(fmtDate(f.date_facture))}</div>

      <div class="v v-nom">${esc(f.nom_facture)}</div>
      
      <div class="v v-verre">${esc(f.verre_description ?? "")}</div>
      <div class="v v-od">${esc(odVal)}</div>
      <div class="v v-og">${esc(ogVal)}</div>
      <div class="v v-add">${esc(addVal)}</div>
      <div class="v v-lent">${esc(f.lentilles ?? "")}</div>

      <div class="v v-somme1 wrap">${esc(f.montant_lettres)}</div>
      <div class="v v-somme2 wrap">&nbsp;</div>

      <div class="v v-monture right">${fmtMoney(f.prix_monture)} DH</div>
      <div class="v v-pverre right">${fmtMoney(f.prix_verre)} DH</div>
      <div class="v v-total right">${fmtMoney(f.total)} DH</div>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      const img = document.querySelector('img.bg');
      const go = () => setTimeout(() => window.print(), 300);
      if (img && !img.complete) { img.addEventListener('load', go); img.addEventListener('error', go); }
      else { go(); }
    });
  </script>
</body>
</html>`;
}

export function openFacturePrint(html: string) {
  void printDocument({
    kind: "facture",
    html,
    fallbackWindow: { width: 900, height: 1000 },
  });
}
