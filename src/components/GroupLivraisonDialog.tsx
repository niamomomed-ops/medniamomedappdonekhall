import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { STATUS_LABELS, STATUS_COLORS } from "@/lib/commande-labels";
import type { CommandeGroupPayload } from "@/lib/commandes-group.functions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: CommandeGroupPayload | null;
  isLoading?: boolean;
};

const fmt = (n: number) =>
  new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);

export function GroupLivraisonDialog({
  open,
  onOpenChange,
  data,
  isLoading,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Récupération &amp; paiement — groupé</DialogTitle>
          <DialogDescription>
            {data?.client.nom_complet ?? ""}
            {data?.items.length ? ` — ${data.items.length} commandes` : ""}
          </DialogDescription>
        </DialogHeader>

        {isLoading || !data ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            Chargement…
          </div>
        ) : (
          <div className="space-y-4">
            <div className="max-h-[50vh] space-y-2 overflow-auto">
              {data.items.map((it) => {
                const livree = it.status === "livree";
                const statusClasses = it.status
                  ? STATUS_COLORS[it.status as keyof typeof STATUS_COLORS]
                  : "bg-muted/40 text-muted-foreground border-border/50";
                const statusLabel = it.status
                  ? STATUS_LABELS[it.status as keyof typeof STATUS_LABELS] ?? it.status
                  : "—";
                return (
                  <div
                    key={it.id}
                    className={`rounded-md border p-3 text-sm ${
                      livree
                        ? "border-border/60 bg-muted/40 text-muted-foreground opacity-70"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs">
                          {it.numero_commande ?? "—"}
                        </span>
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusClasses}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <div className="text-xs">
                        <span className="mr-2 text-muted-foreground">Total</span>
                        <span className="font-medium">{fmt(it.montant)}</span>
                        <span className="mx-2 text-muted-foreground">•</span>
                        <span className="mr-2 text-muted-foreground">Reste</span>
                        <span className="font-medium">{fmt(it.reste)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-lg border bg-muted/40 p-4 text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Total global</span>
                <span className="font-medium">{fmt(data.totals.montant)}</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Déjà versé</span>
                <span className="font-medium">{fmt(data.totals.verse)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between border-t pt-2">
                <span className="font-semibold">Reste global</span>
                <span className="font-semibold text-primary">
                  {fmt(data.totals.reste)}
                </span>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
