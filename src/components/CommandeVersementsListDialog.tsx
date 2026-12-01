import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listCommandeVersements } from "@/lib/commandes.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const fmt = (n: number) =>
  Number(n).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function CommandeVersementsListDialog({
  open,
  onOpenChange,
  commandeId,
  numero,
  montant,
  avance,
  reste,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  commandeId: string;
  numero?: string | null;
  montant: number;
  avance: number;
  reste: number;
}) {
  const fetchVersements = useServerFn(listCommandeVersements);
  const { data: versements = [], isLoading } = useQuery({
    queryKey: ["commande-versements", commandeId],
    queryFn: () => fetchVersements({ data: { id: commandeId } }),
    enabled: open,
  });

  const totalVersements = (versements as any[]).reduce(
    (s, v) => s + Number(v.amount),
    0,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Versements {numero ? `— ${numero}` : ""}</DialogTitle>
          <DialogDescription>
            Détail des paiements encaissés sur cette commande.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Montant total</span>
            <span className="font-mono font-semibold">{fmt(montant)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Avance</span>
            <span className="font-mono font-semibold">{fmt(avance)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Versements</span>
            <span className="font-mono font-semibold">{fmt(totalVersements)}</span>
          </div>
          <div className="flex justify-between border-t border-border pt-2">
            <span className="font-semibold">Reste</span>
            <span className="font-mono font-bold text-red-600 dark:text-red-400">
              {fmt(reste)}
            </span>
          </div>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {isLoading ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Chargement…
            </p>
          ) : (versements as any[]).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Aucun versement enregistré.
            </p>
          ) : (
            (versements as any[]).map((v) => (
              <div
                key={v.id}
                className="rounded-md border border-border p-2 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {fmt(v.amount)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(v.created_at).toLocaleString("fr-FR")}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {v.created_by_name ? <span>Par {v.created_by_name}</span> : null}
                  {v.note ? <span>· {v.note}</span> : null}
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
