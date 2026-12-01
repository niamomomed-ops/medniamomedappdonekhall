import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DollarSign } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TransactionDialog } from "@/components/TransactionDialog";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { createCommandeVersement } from "@/lib/commandes.functions";
import { useFrozen } from "@/hooks/useFrozen";
import { useAuth } from "@/lib/auth";

export function CommandeVersementButton({
  commandeId,
  reste,
  status,
  isDeleted,
  numero,
}: {
  commandeId: string;
  reste: number;
  status?: string | null;
  isDeleted?: boolean;
  numero?: string | null;
}) {
  const { role, user } = useAuth();
  const frozen = useFrozen();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState<{ amount: number; note: string | null } | null>(null);
  const [printBlocked, setPrintBlocked] = useState(false);
  const doCreate = useServerFn(createCommandeVersement);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["commande-versements", commandeId] });
    qc.invalidateQueries({ queryKey: ["commande", commandeId] });
    qc.invalidateQueries({ queryKey: ["commandes-list"] });
  };

  const createMut = useMutation({
    mutationFn: (v: { amount: number; date: string; note: string | null }) =>
      doCreate({
        data: {
          commande_id: commandeId,
          amount: v.amount,
          date: v.date,
          note: v.note,
        },
      }),
    onSuccess: (_r, v) => {
      toast.success("Versement enregistré");
      setOpen(false);
      setPrintBlocked(false);
      setReceipt({ amount: v.amount, note: v.note });
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (role !== "agent_vente" || status === "livree" || reste <= 0 || isDeleted || frozen) return null;

  const today = new Date().toISOString().slice(0, 10);
  const defaultDesc = numero
    ? `Versement commande ${numero}`
    : "Versement commande";

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        title="Ajouter un versement"
        className="border-emerald-500/50 text-emerald-700 shadow-sm hover:bg-emerald-500/10 hover:text-emerald-700"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <DollarSign className="mr-1 h-4 w-4" />
        Verser
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <TransactionDialog
            mode="create"
            title={numero ? `Versement — commande ${numero}` : "Versement commande"}
            lockType="entree"
            initial={{
              type: "entree",
              amount: "",
              description: defaultDesc,
            }}
            submitting={createMut.isPending}
            canSelectAgent={false}
            agents={[]}
            onSubmit={async (input) => {
              await createMut.mutateAsync({
                amount: input.amount,
                date: today,
                note: input.description ?? null,
              });
            }}
          />
        )}
      </Dialog>
      {receipt && (
        <ReceiptDialog
          open
          onOpenChange={(o) => {
            if (!o) setReceipt(null);
          }}
          title="Reçu entrée"
          commandeId={null}
          numeroCommande={numero ?? null}
          clientName={null}
          telephone={null}
          total={receipt.amount}
          verse={receipt.amount}
          reste={0}
          dateCreation={new Date().toISOString()}
          salesAgentName={(user?.user_metadata?.full_name as string | undefined) ?? null}
          transaction={{
            type: "entree",
            description: receipt.note ?? defaultDesc,
            amount: receipt.amount,
          }}
          autoPrint={!printBlocked}
          onPrintBlocked={() => setPrintBlocked(true)}
        />
      )}
    </>
  );
}
