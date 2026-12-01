import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import { purgeCommande } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";

type Props = {
  commandeId: string;
  numero?: string | null;
  /** Appelé après suppression définitive réussie */
  onDeleted?: () => void;
  className?: string;
  /** Afficher uniquement l'icône */
  iconOnly?: boolean;
};

/**
 * Bouton « Supprimer définitivement » (admin uniquement) pour une commande
 * déjà supprimée : rend la commande gratuite puis l'efface de la base.
 */
export function PurgeCommandeButton({
  commandeId,
  numero,
  onDeleted,
  className,
  iconOnly,
}: Props) {
  const { role } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const doPurge = useServerFn(purgeCommande);

  const mutation = useMutation({
    mutationFn: () => doPurge({ data: { id: commandeId } }),
    onSuccess: () => {
      toast.success("Commande supprimée définitivement");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
      qc.invalidateQueries({ queryKey: ["commande"] });
      qc.invalidateQueries({ queryKey: ["client-commandes"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      onDeleted?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (role !== "admin") return null;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        title="Supprimer définitivement"
        className={
          className ??
          "border-red-500/40 text-red-600 hover:bg-red-500/10 hover:text-red-700"
        }
        disabled={mutation.isPending}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Trash2 className={iconOnly ? "h-3.5 w-3.5" : "mr-1.5 h-3.5 w-3.5"} />
        {iconOnly ? null : "Supprimer définitivement"}
      </Button>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer définitivement</AlertDialogTitle>
            <AlertDialogDescription>
              {numero ? `${numero} — ` : ""}
              La commande sera d'abord rendue gratuite (total 0, avance 0,
              reste 0), puis effacée définitivement de la base de données.
              Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={mutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                mutation.mutate();
              }}
            >
              {mutation.isPending ? "Suppression…" : "Supprimer définitivement"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default PurgeCommandeButton;
