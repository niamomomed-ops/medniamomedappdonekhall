import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { getCommandeCaissePosition } from "@/lib/caisses.functions";
import { listCommandeVersements } from "@/lib/commandes.functions";
import { sameDayCaisseVersements } from "@/lib/compta-advance";

type Props = {
  commandeId: string;
  numeroCommande: string | null;
  clientName: string | null;
  type: string | null;
  dateCreation: string | null;
  avance: number;
  caisseId?: string | null;
  salesAgentName?: string | null;
};

/**
 * Bouton « Impr cmp » : imprime uniquement le bloc comptabilité du reçu
 * (position dans la caisse, n° de commande, type, client, avance).
 */
export function ImprComptaButton({
  commandeId,
  numeroCommande,
  clientName,
  type,
  dateCreation,
  avance,
  caisseId,
  salesAgentName,
}: Props) {
  const [open, setOpen] = useState(false);
  const fetchPosition = useServerFn(getCommandeCaissePosition);

  const { data: caissePosition } = useQuery({
    queryKey: ["commande-caisse-position", commandeId],
    queryFn: () => fetchPosition({ data: { commandeId } }),
    enabled: open,
  });
  const fetchVers = useServerFn(listCommandeVersements);
  const { data: versements = [] } = useQuery({
    queryKey: ["commande-versements", commandeId],
    queryFn: () => fetchVers({ data: { id: commandeId } }),
    enabled: open,
  });
  const comptaAvance = avance + sameDayCaisseVersements(versements as any, caisseId ?? null, dateCreation);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        title="Imprimer le reçu comptabilité"
        className="border-amber-500/50 text-amber-700 shadow-sm hover:bg-amber-500/10 dark:text-amber-400"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Calculator className="mr-1.5 h-4 w-4" /> Impr cmp
      </Button>
      {open && (
        <ReceiptDialog
          open={open}
          onOpenChange={setOpen}
          accountingOnly
          title="Reçu comptabilité"
          commandeId={commandeId}
          numeroCommande={numeroCommande}
          clientName={clientName}
          telephone={null}
          total={0}
          verse={comptaAvance}
          reste={0}
          type={type}
          dateCreation={dateCreation}
          caissePosition={(caissePosition as any) ?? null}
          accountingAdvance={comptaAvance}
          salesAgentName={salesAgentName}
        />
      )}
    </>
  );
}
