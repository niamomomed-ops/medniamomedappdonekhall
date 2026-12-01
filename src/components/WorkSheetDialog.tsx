import { PrintLabel } from "@/components/PrintLabel";
import { useState } from "react";
import { WorkSheetContent } from "@/components/WorkSheetContent";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, ArrowLeftRight } from "lucide-react";
import { printDocument } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";


type Eye = {
  sphere: number | null;
  cylinder: number | null;
  axe: number | null;
  addition: number | null;
};

type Progressive = {
  ecart_pupillaire_od: number | null;
  ecart_pupillaire_og: number | null;
  hauteur_pupillaire_od: number | null;
  hauteur_pupillaire_og: number | null;
  grand_diametre: number | null;
  hauteur_calibre: number | null;
  pont: number | null;
} | null;

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** UUID de la commande — encodé dans le QR (addon QR Scan). */
  commandeId?: string | null;
  numeroCommande: string | null;
  clientName: string | null;
  dateNaissance: string | null;
  telephone: string | null;
  /** Type de prescription : "externe" => MDC OUI, "interne" => MDC NON */
  prescriptionType: string | null;
  type: string | null;
  lentilleType?: "origine" | "spherique" | null;

  od: Eye;
  og: Eye;
  eyesOrdered?: "both" | "od" | "og" | string | null;
  typeVerres: string | null;
  modeleLentilles: string | null;
  notes: string | null;
  montureSource: string | null;
  montureMarque: string | null;
  montureClientProvided: boolean | null;
  progressive: Progressive;
  total: number;
  avance: number;
  reste: number;
  /** Texte "ancien → nouveau" si le total a été modifié. */
  totalModified?: string | null;
  /** Texte "ancien → nouveau" si l'avance a été modifiée. */
  avanceModified?: string | null;
  verreCommandeLe: string | null;
  /** Nom de la personne qui a passé la commande du verre. */
  verreCommandePar?: string | null;
  dateLivraison: string | null;
  createdByName?: string | null;
  deleted?: boolean;
  /** Écart pupillaire client (fallback si aucune mesure sur la commande). */
  clientEpOd?: number | null;
  clientEpOg?: number | null;
  /** Position mensuelle globale de la commande. */
  monthlyPosition?: number | null;
  /** Date de création utilisée pour déterminer le mois de la position. */
  createdAt?: string | null;
  /** Statut de la commande — sert à bloquer l'impression avant commande fournisseur. */
  status?: string | null;
  /** Commande créée à partir d'une autre commande (badge "Dupliqué"). */
  duplicated?: boolean;
  /** Commande urgente — affiche un stamp URGENT sur la fiche imprimée. */
  urgent?: boolean | null;
  /** Impression identique au bouton « Imprimer fiche » de la fiche commande. */
  onPrint?: () => void;
};

export function WorkSheetDialog({
  open,
  onOpenChange,
  commandeId,
  numeroCommande,
  clientName,
  dateNaissance,
  telephone,
  prescriptionType,
  type,
  lentilleType,
  od: odProp,
  og: ogProp,
  eyesOrdered,
  typeVerres,
  modeleLentilles,
  notes,
  montureSource,
  montureMarque,
  montureClientProvided,
  progressive,
  total,
  avance,
  reste,
  totalModified,
  avanceModified,
  verreCommandeLe,
  verreCommandePar = null,
  dateLivraison,
  createdByName,
  deleted = false,
  clientEpOd = null,
  clientEpOg = null,
  monthlyPosition,
  createdAt,
  status,
  duplicated = false,
  urgent = false,
  onPrint,
}: Props) {
  const [converted, setConverted] = useState(false);
  const showOD = !eyesOrdered || eyesOrdered === "both" || eyesOrdered === "od";
  const showOG = !eyesOrdered || eyesOrdered === "both" || eyesOrdered === "og";
  const cylNeg =
    (showOD && odProp.cylinder != null && Number(odProp.cylinder) < 0) ||
    (showOG && ogProp.cylinder != null && Number(ogProp.cylinder) < 0);

  const toggleLabel = converted
    ? cylNeg
      ? "⇄ Revenir au cylindre négatif"
      : "⇄ Revenir au cylindre positif"
    : cylNeg
      ? "⇄ Passer au cylindre positif"
      : "⇄ Passer au cylindre négatif";
  const isLentilles = type === "lentilles";
  const isPRG =
    !isLentilles &&
    (type === "progressif" || /progressif/i.test(typeVerres ?? ""));

  const handlePrint = () => {
    const content = document.getElementById("work-sheet");
    if (!content) return;

    const clone = content.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.no-print, [data-no-print="true"]').forEach((el) => el.remove());

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Fiche monture</title>
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 14px;
              line-height: 1.45;
              color: #000;
              background: #fff;
              width: 72mm;
              position: relative;
              padding-bottom: 10mm;
            }
            table { width: 100%; border-collapse: collapse; }
            td { font-size: 14px; }
            .no-print, [data-no-print="true"] { display: none !important; }
            .deleted-watermark {
              position: fixed;
              top: 50%;
              left: 50%;
              transform: translate(-50%, -50%) rotate(-30deg);
              font-size: 32px;
              font-weight: bold;
              color: rgba(220, 38, 38, 0.30);
              border: 4px solid rgba(220, 38, 38, 0.30);
              padding: 6px 16px;
              white-space: nowrap;
              pointer-events: none;
              z-index: 9999;
              text-transform: uppercase;
              letter-spacing: 2;
            }
            strong, b, .bold { font-weight: bold; }
            @page { size: 80mm auto; margin: 8mm 0; }
            html { margin: 0 !important; padding: 0 !important; width: 80mm !important; }
            body { margin: 0 !important; width: 80mm !important; padding: 12mm 3mm 12mm 3mm !important; }
            @media print {
              html { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
              body { width: 80mm !important; margin: 0 !important; padding: 12mm 3mm 12mm 3mm !important; }
              body > * { page-break-inside: avoid; break-inside: avoid; }
              .toolbar, button, [data-no-print] { display: none !important; }
            }
          </style>
        </head>
        <body><div>&nbsp;<br>&nbsp;</div>${deleted ? '<div class="deleted-watermark">Commande supprimée</div>' : ''}${printHeaderHtml(null)}${clone.innerHTML}<div>&nbsp;<br>&nbsp;</div>
          <script>
            window.addEventListener('load', function () {
              setTimeout(function () { try { window.print(); } catch (e) {} }, 200);
            });
          </script>
        </body>
      </html>
    `;

    void printDocument({
      kind: "fiche_monture",
      html,
      fallbackWindow: { width: 600, height: 900 },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Fiche monture</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          <div
            style={{
              transform: "scale(0.72)",
              transformOrigin: "top center",
              width: "72mm",
              margin: "0 auto",
              marginBottom: "-28%",
            }}
          >
            <WorkSheetContent
              commandeId={commandeId}
              numeroCommande={numeroCommande}
              clientName={clientName}
              dateNaissance={dateNaissance}
              telephone={telephone}
              prescriptionType={prescriptionType}
              type={type}
              lentilleType={lentilleType}
              od={odProp}
              og={ogProp}
              eyesOrdered={eyesOrdered}
              typeVerres={typeVerres}
              modeleLentilles={modeleLentilles}
              notes={notes}
              montureSource={montureSource}
              montureMarque={montureMarque}
              montureClientProvided={montureClientProvided}
              progressive={progressive}
              total={total}
              avance={avance}
              reste={reste}
              totalModified={totalModified}
              avanceModified={avanceModified}
              verreCommandeLe={verreCommandeLe}
              verreCommandePar={verreCommandePar}
              dateLivraison={dateLivraison}
              createdByName={createdByName}
              deleted={deleted}
              clientEpOd={clientEpOd}
              clientEpOg={clientEpOg}
              monthlyPosition={monthlyPosition}
              createdAt={createdAt}
              converted={converted}
              duplicated={duplicated}
              urgent={Boolean(urgent)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t pt-3 print:hidden">
          {!isLentilles && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConverted((v) => !v)}
              className={`h-7 text-xs ${
                converted !== cylNeg
                  ? "bg-green-500 text-white hover:bg-green-600 border-green-500"
                  : "bg-red-500 text-white hover:bg-red-600 border-red-500"
              }`}
            >
              <ArrowLeftRight className="mr-1 h-3 w-3" />
              {toggleLabel}
            </Button>
          )}
          {status === "commande_creee" || status === "casse_montage" ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-muted-foreground/30 bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
              title="Commander d'abord au fournisseur avant d'imprimer la fiche"
            >
              <Printer className="h-3.5 w-3.5 opacity-60" />
              Commander d'abord
            </span>
          ) : (
            <Button
              size="sm"
              onClick={() => (onPrint && !converted ? onPrint() : handlePrint())}
              title="Imprimer fiche monture"
              className="border shadow-sm"
            >
              <Printer className="mr-1.5 h-4 w-4" /> <PrintLabel />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
