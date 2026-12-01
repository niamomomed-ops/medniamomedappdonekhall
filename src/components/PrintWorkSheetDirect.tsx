import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { getCommande } from "@/lib/commandes.functions";
import { WorkSheetContent } from "@/components/WorkSheetContent";
import { printDocument } from "@/lib/print/print";
import { printHeaderHtml } from "@/lib/print/print-header";

type Props = {
  commandeId: string | null;
  onClose: () => void;
  /** Appelé quand le navigateur a bloqué la fenêtre d'impression (popup). */
  onBlocked?: () => void;
  /** Si fourni : renvoie le HTML au lieu d'imprimer (impression multiple). */
  onCollectHtml?: (html: string) => void;
};

/**
 * Imprime la fiche monture directement sans afficher de popup.
 * Charge la commande, rend le contenu dans une div cachée, puis envoie le
 * HTML à l'imprimante thermique via le dispatcher d'impression.
 */
export function PrintWorkSheetDirect({ commandeId, onClose, onBlocked, onCollectHtml }: Props) {
  const fetchCommande = useServerFn(getCommande);
  const contentRef = useRef<HTMLDivElement>(null);
  const [printed, setPrinted] = useState(false);

  // Reset the "already printed" flag whenever a new commande is requested,
  // otherwise a second click on "Imprimer" for a different order is ignored
  // because the component instance is reused across triggers.
  useEffect(() => {
    setPrinted(false);
  }, [commandeId]);

  const { data: cmd, error } = useQuery({
    queryKey: ["commande", commandeId],
    queryFn: () => fetchCommande({ data: { id: commandeId as string } }),
    enabled: Boolean(commandeId),
  });

  useEffect(() => {
    if (error) {
      toast.error("Impossible de charger la commande pour l'impression.");
      onClose();
      return;
    }
    if (!commandeId || !cmd || printed) return;

    // Attendre le rendu React du contenu caché avant d'extraire le HTML.
    const timer = setTimeout(() => {
      const content = contentRef.current?.querySelector("#work-sheet");
      if (!content) {
        toast.error("Erreur de préparation de la fiche monture.");
        onClose();
        return;
      }

      const clone = content.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('.no-print, [data-no-print="true"]').forEach((el) => el.remove());

      const deleted = Boolean(cmd.deleted_at);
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
                font-size: 13px;
                line-height: 1.45;
                color: #000;
                background: #fff;
                width: 72mm;
                position: relative;
                padding-bottom: 10mm;
              }
              table { width: 100%; border-collapse: collapse; }
              td { font-size: 13px; }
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
              @page { size: 80mm auto; margin: 0; }
              html { margin: 0 !important; padding: 0 !important; width: 80mm !important; }
              body { width: 80mm !important; margin: 0 !important; padding: 2mm 3mm !important; }
              @media print {
                html { width: 80mm !important; margin: 0 !important; padding: 0 !important; }
                body { width: 80mm !important; margin: 0 !important; padding: 2mm 3mm !important; }
                body > * { page-break-inside: avoid; break-inside: avoid; }
                .toolbar, button, [data-no-print] { display: none !important; }
              }
            </style>
          </head>
          <body><div style="height:2mm;background:#000;margin:1mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>${deleted ? '<div class="deleted-watermark">Commande supprimée</div>' : ''}${printHeaderHtml(null)}${clone.innerHTML}<div style="height:2mm;background:#000;margin:1mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;"></div>
            <script>
              window.addEventListener('load', function () {
                setTimeout(function () { try { window.print(); } catch (e) {} }, 200);
              });
            </script>
          </body>
        </html>
      `;

      if (onCollectHtml) {
        setPrinted(true);
        onCollectHtml(html);
        onClose();
        return;
      }
      void printDocument({
        kind: "fiche_monture",
        html,
        fallbackWindow: { width: 600, height: 900 },
      }).then((res) => {
        if (res.blocked) {
          onBlocked?.();
          return;
        }
        setPrinted(true);
        onClose();
      });
    }, 100);

    return () => clearTimeout(timer);
  }, [commandeId, cmd, printed, onClose, onBlocked, error]);

  if (!commandeId || !cmd) return null;

  const sumVersements = ((cmd as any).versements ?? []).reduce(
    (s: number, v: any) => s + Number(v?.amount ?? v?.montant ?? 0),
    0,
  );
  const avanceAffiche = Number(cmd.avance ?? 0) + sumVersements;
  const resteAffiche = Math.max(
    0,
    Number(cmd.montant ?? 0) - avanceAffiche,
  );

  const history = ((cmd as any).history as any[]) ?? [];
  const totalModified =
    history.find((h: any) => h.new_status === "paiement_montant_modifie")?.old_status ?? null;
  const avanceModified =
    history.find((h: any) => h.new_status === "paiement_avance_modifie")?.old_status ?? null;

  return (
    <div
      ref={contentRef}
      aria-hidden
      style={{
        position: "fixed",
        left: "-9999px",
        top: "-9999px",
        width: "72mm",
        pointerEvents: "none",
        opacity: 0,
        zIndex: -1,
      }}
    >
      <WorkSheetContent
        commandeId={commandeId}
        numeroCommande={cmd.numero_commande ?? null}
        clientName={cmd.clients?.nom_complet ?? null}
        dateNaissance={cmd.clients?.date_naissance ?? null}
        telephone={cmd.clients?.telephone ?? null}
        prescriptionType={cmd.prescriptions?.type ?? null}
        type={cmd.type ?? null}
        lentilleType={(cmd as any).lentille_type ?? null}
        od={{
          sphere: cmd.od_sphere,
          cylinder: cmd.od_cylinder,
          axe: cmd.od_axe,
          addition: cmd.od_addition,
        }}
        og={{
          sphere: cmd.og_sphere,
          cylinder: cmd.og_cylinder,
          axe: cmd.og_axe,
          addition: cmd.og_addition,
        }}
        eyesOrdered={cmd.eyes_ordered ?? null}
        typeVerres={cmd.type_verres ?? null}
        modeleLentilles={(cmd as any).lentilles ?? null}
        notes={(cmd as any).notes ?? null}
        montureSource={cmd.monture_source ?? null}
        montureMarque={cmd.monture_marque ?? null}
        montureClientProvided={cmd.monture_client_provided ?? null}
        progressive={(cmd as any).progressive ?? null}
        clientEpOd={(cmd as any).clients?.ep_od ?? null}
        clientEpOg={(cmd as any).clients?.ep_og ?? null}
        total={Number(cmd.montant ?? 0)}
        avance={avanceAffiche}
        reste={resteAffiche}
        totalModified={totalModified}
        avanceModified={avanceModified}
        verreCommandeLe={
          history.find(
            (h: any) => h.new_status === "verre_commande",
          )?.changed_at ?? null
        }
        verreCommandePar={(cmd as any).verre_commande_par ?? null}
        dateLivraison={cmd.date_livraison ?? null}
        createdByName={(cmd as any).created_by_personnel?.name ?? null}
        monthlyPosition={(cmd as any).monthly_position ?? null}
        createdAt={cmd.created_at ?? null}
        deleted={Boolean(cmd.deleted_at)}
        converted={false}
        duplicated={Boolean((cmd as any).based_on_id || (cmd as any).based_on)}
        urgent={Boolean((cmd as any).urgent)}
      />
    </div>
  );
}
