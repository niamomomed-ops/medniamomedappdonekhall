import { UserSquare2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useEntreprise } from "@/hooks/useEntreprise";
import { useLogoUrl } from "@/hooks/useLogoUrl";
import { printDocument } from "@/lib/print/print";
import { useT } from "@/lib/i18n";

const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c] as string);

function nowFr(): string {
  const d = new Date();
  const date = d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const heure = d.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} à ${heure}`;
}

export function ColisRecuButton() {
  const t = useT();
  const { role, session, loading } = useAuth();
  const { entreprise } = useEntreprise();
  const { data: logoUrl } = useLogoUrl(entreprise?.logo_url);

  const canSee = role === "admin" || role === "agent_vente";
  const authReady = !loading && !!session && canSee;
  if (!authReady) return null;

  const handlePrint = () => {
    const fields = ["Nom", "Prénom", "Téléphone", "WhatsApp", "Âge", "Mutuelle"];
    const rowsHtml = fields
      .map(
        (label) => `
          <div class="row">
            <div class="lbl">${esc(label)} :</div>
            <div class="fld"></div>
          </div>`,
      )
      .join("");

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Informations Client</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: 80mm;
    background: #fff;
    color: #000;
    font-family: 'Courier New', Courier, monospace;
    font-weight: 900;
  }
  body { padding: 12mm 0 12mm 0; }
  .ticket {
    width: 72mm;
    margin: 0 auto;
    text-align: center;
  }
  .logo { max-height: 46px; max-width: 120px; object-fit: contain; display: block; margin: 0 auto 2mm; }
  .nom { font-size: 12px; font-weight: 900; text-transform: uppercase; }
  .datetime { font-size: 11px; margin-top: 1mm; }
  .sep { border-top: 1px dashed #000; margin: 3mm 0; }
  .title { font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 3mm; }
  .row { display: flex; align-items: flex-end; gap: 2mm; margin-bottom: 5mm; text-align: left; }
  .row:last-child { margin-bottom: 0; }
  .lbl { font-size: 12px; font-weight: 900; white-space: nowrap; }
  .fld { flex: 1; border-bottom: 1.5px solid #000; height: 6mm; }
  @page { size: 80mm auto; margin: 8mm 0; }
  @media print {
    html { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
    body { width: 80mm !important; margin: 0 !important; padding: 12mm 0 12mm 0 !important; }
    .ticket { page-break-after: avoid; break-after: avoid; }
  }
</style>
</head>
<body>
  <div class="ticket">
    ${logoUrl ? `<img src="${esc(logoUrl)}" alt="" class="logo" />` : ""}
    ${entreprise?.nom ? `<div class="nom">${esc(entreprise.nom)}</div>` : ""}
    <div class="datetime">${esc(nowFr())}</div>
    <div class="sep"></div>
    <div class="title">Informations Client</div>
    ${rowsHtml}
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { try { window.print(); } catch (e) {} }, 200);
    });
  </script>
</body>
</html>`;

    void printDocument({
      kind: "recu",
      html,
      fallbackWindow: { width: 600, height: 900 },
    });
  };

  return (
    <Button
      variant="outline"
      size="sm"
      className="border-sky-500/50 text-sky-700 hover:bg-sky-500/10 dark:text-sky-400"
      onClick={handlePrint}
    >
      <UserSquare2 className="mr-2 h-4 w-4" />
      {t("header.info_client")}
    </Button>
  );
}
