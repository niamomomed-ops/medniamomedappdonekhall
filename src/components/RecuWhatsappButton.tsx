import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReceiptDialog } from "@/components/ReceiptDialog";

type Props = {
  commandeId: string;
  numeroCommande: string | null;
  clientName: string | null;
  telephone: string | null;
  total: number;
  verse: number;
  reste: number;
  type?: string | null;
  montureSource?: "boutique" | "donnee" | null;
  dateCreation?: string | null;
  dateLivraison?: string | null;
  salesAgentName?: string | null;
};

export function RecuWhatsappButton(props: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        title="Envoyer le reçu par WhatsApp"
        className="border-emerald-500/50 text-emerald-700 shadow-sm hover:bg-emerald-500/10 dark:text-emerald-400"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <MessageCircle className="mr-1.5 h-4 w-4" /> Envoyer reçu
      </Button>
      {open && (
        <ReceiptDialog
          open={open}
          onOpenChange={setOpen}
          commandeId={props.commandeId}
          numeroCommande={props.numeroCommande}
          clientName={props.clientName}
          telephone={props.telephone}
          total={props.total}
          verse={props.verse}
          reste={props.reste}
          type={props.type ?? null}
          montureSource={props.montureSource ?? null}
          dateCreation={props.dateCreation ?? null}
          dateLivraison={props.dateLivraison ?? null}
          salesAgentName={props.salesAgentName ?? null}
        />
      )}
    </>
  );
}
