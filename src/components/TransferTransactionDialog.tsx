import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fr } from "date-fns/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmCodeField, randomConfirmCode } from "@/components/ConfirmCodeField";
import {
  listTransferTargets,
  transferTransaction,
  type TransferTarget,
} from "@/lib/transaction-transfer.functions";

const toIso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export type TransferItem = { id: string; kind: "transaction" | "avance" };

export function TransferTransactionDialog({
  transactionId,
  kind = "transaction",
  items,
  open,
  onOpenChange,
  onTransferred,
}: {
  transactionId?: string | null;
  kind?: "transaction" | "avance";
  /** Transfert groupé : liste de mouvements à déplacer. */
  items?: TransferItem[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onTransferred?: () => void;
}) {
  const qc = useQueryClient();
  const fetchTargets = useServerFn(listTransferTargets);
  const doTransfer = useServerFn(transferTransaction);

  const list: TransferItem[] = useMemo(
    () =>
      items && items.length > 0
        ? items
        : transactionId
          ? [{ id: transactionId, kind }]
          : [],
    [items, transactionId, kind],
  );
  const first = list[0] ?? null;
  const multi = list.length > 1;

  const [selected, setSelected] = useState<string | null>(null);
  const [codeOk, setCodeOk] = useState(false);
  const [code, setCode] = useState(randomConfirmCode);

  useEffect(() => {
    if (open) {
      setSelected(null);
      setCodeOk(false);
      setCode(randomConfirmCode());
    }
  }, [open, first?.id, list.length]);

  const targetsQ = useQuery({
    queryKey: ["transfer-targets", first?.kind, first?.id],
    queryFn: () =>
      fetchTargets({ data: { transaction_id: first!.id, kind: first!.kind } }),
    enabled: open && !!first,
  });

  const targets = (targetsQ.data ?? []) as TransferTarget[];
  const byDate = useMemo(
    () => new Map(targets.map((t) => [t.date, t.caisse_id])),
    [targets],
  );

  const mut = useMutation({
    mutationFn: async () => {
      const target = byDate.get(selected!)!;
      const failed: string[] = [];
      for (const it of list) {
        try {
          await doTransfer({
            data: { transaction_id: it.id, kind: it.kind, target_caisse_id: target },
          });
        } catch (e) {
          failed.push((e as Error).message);
        }
      }
      if (failed.length === list.length) throw new Error(failed[0] ?? "Transfert impossible");
      if (failed.length > 0) {
        toast.warning(`${failed.length} mouvement(s) non transféré(s) : ${failed[0]}`);
      }
      return { ok: true };
    },
    onSuccess: () => {
      toast.success(multi ? `${list.length} mouvements transférés` : "Mouvement transféré");
      qc.invalidateQueries({ queryKey: ["caisse-journal"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["caisses"] });
      qc.invalidateQueries({ queryKey: ["commandes"] });
      onOpenChange(false);
      onTransferred?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = !!selected && codeOk && !mut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {multi ? `Transférer ${list.length} mouvements` : "Transférer ce mouvement"}
          </DialogTitle>
          <DialogDescription>
            Choisissez un jour antérieur où l'agent avait une caisse. Les mouvements restent liés au même client et à la même commande.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {targetsQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Chargement des jours…</p>
          ) : targetsQ.isError ? (
            <p className="text-sm text-destructive">
              {(targetsQ.error as Error)?.message ?? "Chargement impossible"}
            </p>
          ) : targets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun jour antérieur avec une caisse pour cet agent.
            </p>
          ) : (
            <div className="flex justify-center">
              <Calendar
                mode="single"
                locale={fr}
                selected={selected ? new Date(`${selected}T00:00:00`) : undefined}
                onSelect={(d) => setSelected(d ? toIso(d) : null)}
                disabled={(d) => !byDate.has(toIso(d))}
                defaultMonth={
                  targets[0] ? new Date(`${targets[0].date}T00:00:00`) : undefined
                }
                className="pointer-events-auto"
              />
            </div>
          )}

          {selected && (
            <ConfirmCodeField
              code={code}
              onValidChange={setCodeOk}
              label={`Confirmez le transfert vers le ${new Date(`${selected}T00:00:00`).toLocaleDateString("fr-FR")} en recopiant le code.`}
              compact
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button disabled={!canSubmit} onClick={() => mut.mutate()}>
            {mut.isPending ? "Transfert…" : "Transférer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
