import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeftRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ConfirmCodeField,
  randomConfirmCode,
} from "@/components/ConfirmCodeField";
import { useActiveAgents } from "@/hooks/useActiveAgents";
import { useAuth } from "@/lib/auth";
import { transferCommande } from "@/lib/transfert.functions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commandeId: string | null;
  numeroCommande?: string | null;
  clientNom?: string | null;
  createdAt?: string | null;
  currentOwnerId?: string | null;
};

export function TransferCommandeDialog({
  open,
  onOpenChange,
  commandeId,
  numeroCommande,
  clientNom,
  createdAt,
  currentOwnerId,
}: Props) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const doTransfer = useServerFn(transferCommande);
  const { data: agents = [] } = useActiveAgents("agent_vente");

  const [toAgent, setToAgent] = useState("");
  const [confirmValid, setConfirmValid] = useState(false);
  const code = useMemo(() => randomConfirmCode(), [open]);

  useEffect(() => {
    if (open) {
      setToAgent("");
      setConfirmValid(false);
    }
  }, [open]);

  const excludeId = currentOwnerId ?? user?.id ?? null;
  const options = agents.filter((a) => a.id !== excludeId);

  const mut = useMutation({
    mutationFn: () =>
      doTransfer({
        data: { commande_id: commandeId as string, to_agent_id: toAgent },
      }),
    onSuccess: (res: any) => {
      toast.success(
        res?.avance_transferee
          ? "Commande transférée (avance incluse)"
          : `Commande transférée — avance non transférée${res?.raison ? ` : ${res.raison}` : ""}`,
      );
      qc.invalidateQueries({ queryKey: ["commande", commandeId] });
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
      qc.invalidateQueries({ queryKey: ["caisses"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Erreur"),
  });

  const dateStr = createdAt
    ? new Date(createdAt).toLocaleDateString("fr-FR")
    : "—";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4" />
            Transférer la commande / تحويل الطلب
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-1 text-sm">
              <div>
                Commande <strong>{numeroCommande ?? "—"}</strong> — client{" "}
                <strong>{clientNom ?? "—"}</strong> — créée le{" "}
                <strong>{dateStr}</strong>.
              </div>
              <div dir="rtl" className="text-muted-foreground">
                تحويل ملكية الطلب <strong>{numeroCommande ?? "—"}</strong> الخاص
                بالزبون <strong>{clientNom ?? "—"}</strong> (تاريخ الإنشاء{" "}
                <strong>{dateStr}</strong>) إلى بائع آخر.
              </div>
            </div>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">
              Agent destinataire / البائع المستقبل
            </Label>
            <Select value={toAgent} onValueChange={setToAgent}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir un agent de vente" />
              </SelectTrigger>
              <SelectContent>
                {options.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {options.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Aucun autre agent de vente actif.
              </p>
            )}
          </div>

          <ConfirmCodeField
            code={code}
            onValidChange={setConfirmValid}
            label="Recopiez le code pour confirmer le transfert."
          />

          <p className="text-xs text-muted-foreground">
            La commande, la correction et le client seront transférés. L'avance
            n'est transférée que si la caisse de l'agent émetteur ouverte à la
            création et celle du destinataire sont toujours ouvertes.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            disabled={!toAgent || !confirmValid || mut.isPending || !commandeId}
            onClick={() => mut.mutate()}
          >
            {mut.isPending ? "Transfert…" : "Transférer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
