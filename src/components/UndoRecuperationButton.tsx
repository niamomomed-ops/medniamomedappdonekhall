import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { undoRecuperation } from "@/lib/commandes.functions";

export function isRecuperationRef(ref: string | null | undefined) {
  const n = (ref ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return n.startsWith("reglement recuperation");
}

export function UndoRecuperationButton({ transactionId, label }: { transactionId: string; label: string }) {
  const qc = useQueryClient();
  const run = useServerFn(undoRecuperation);
  const mut = useMutation({
    mutationFn: () => run({ data: { transaction_id: transactionId } }),
    onSuccess: () => {
      toast.success("Récupération annulée — commande remise en « Finalisé »");
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={mut.isPending}>
          <Undo2 className="mr-1 h-3.5 w-3.5" />
          Annuler
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Annuler cette récupération ?</AlertDialogTitle>
          <AlertDialogDescription>
            {label}
            <br />
            Le montant sera retiré de la caisse, la livraison supprimée de l'historique et la
            commande reviendra à son statut précédent (finalisé).
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Retour</AlertDialogCancel>
          <AlertDialogAction onClick={() => mut.mutate()}>Confirmer l'annulation</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
