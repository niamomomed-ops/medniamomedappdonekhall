import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { buildReclamationMessageFull } from "@/lib/whatsapp-messages";
import type { ReclamationDetail } from "@/lib/whatsapp-reclamation";
import { useEntreprise } from "@/hooks/useEntreprise";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  commande: any | null;
  mode?: "whatsapp" | "copy";
};

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "").replace(/^\+/, "");
}

async function copyToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

export function ReclamationWhatsappDialog({ open, onOpenChange, commande, mode = "whatsapp" }: Props) {
  const { entreprise } = useEntreprise();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      firedRef.current = false;
      return;
    }
    if (firedRef.current) return;
    if (!commande) return;

    const detail = (commande?.reclamation_detail ?? {}) as ReclamationDetail;
    const message = buildReclamationMessageFull(commande, detail, entreprise);
    firedRef.current = true;

    if (mode === "copy") {
      copyToClipboard(message)
        .then(() => toast.success("Message copié"))
        .catch(() => toast.error("Impossible de copier le message"))
        .finally(() => onOpenChange(false));
      return;
    }

    const fournisseur = commande?.fournisseurs ?? null;
    if (!fournisseur) {
      toast.error("Aucun fournisseur associé à cette commande");
      onOpenChange(false);
      return;
    }
    const phoneRaw =
      (fournisseur?.whatsapp && String(fournisseur.whatsapp).trim()) ||
      (fournisseur?.telephone && String(fournisseur.telephone).trim()) ||
      "";
    if (!phoneRaw) {
      toast.error("Numéro WhatsApp du fournisseur non renseigné");
      onOpenChange(false);
      return;
    }
    const url = `https://api.whatsapp.com/send?phone=${normalizePhone(phoneRaw)}&text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    onOpenChange(false);
  }, [open, commande, entreprise, mode, onOpenChange]);

  return null;
}
