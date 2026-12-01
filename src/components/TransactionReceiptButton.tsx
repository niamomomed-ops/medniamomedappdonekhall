import { useState } from "react";
import { Printer } from "lucide-react";

import { ReceiptDialog } from "@/components/ReceiptDialog";
import { Button } from "@/components/ui/button";

type Props = {
  type: "entree" | "sortie";
  description: string | null;
  amount: number;
  dateCreation: string;
  salesAgentName: string | null;
  compact?: boolean;
};

export function TransactionReceiptButton({
  type,
  description,
  amount,
  dateCreation,
  salesAgentName,
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant={compact ? "ghost" : "outline"}
        size={compact ? "icon" : "sm"}
        className={compact ? "h-8 w-8" : undefined}
        aria-label="Imprimer le reçu"
        title="Imprimer le reçu"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <Printer className={compact ? "h-4 w-4" : "mr-1 h-4 w-4"} />
        {!compact && "Impr reçu"}
      </Button>
      {open && (
        <ReceiptDialog
          open={open}
          onOpenChange={setOpen}
          title={type === "entree" ? "Reçu entrée" : "Reçu sortie"}
          commandeId={null}
          numeroCommande={null}
          clientName={null}
          telephone={null}
          total={amount}
          verse={amount}
          reste={0}
          dateCreation={dateCreation}
          salesAgentName={salesAgentName}
          transaction={{ type, description, amount }}
        />
      )}
    </>
  );
}