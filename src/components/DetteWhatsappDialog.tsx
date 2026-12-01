import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useEntreprise } from "@/hooks/useEntreprise";
import { buildDetteMessage } from "@/lib/whatsapp-messages";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientNom: string | null;
  telephone: string | null;
  whatsapp: string | null;
  dette: number;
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

export function DetteWhatsappDialog({
  open,
  onOpenChange,
  clientNom,
  telephone,
  whatsapp,
  dette,
  mode = "whatsapp",
}: Props) {
  const { entreprise } = useEntreprise();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      firedRef.current = false;
      return;
    }
    if (firedRef.current) return;
    firedRef.current = true;
    const message = buildDetteMessage(clientNom, dette, entreprise);

    if (mode === "copy") {
      copyToClipboard(message)
        .then(() => toast.success("Message copié"))
        .catch(() => toast.error("Impossible de copier le message"))
        .finally(() => onOpenChange(false));
      return;
    }

    const phoneRaw = (whatsapp || telephone || "").trim();
    if (!phoneRaw) {
      toast.error("Aucun numéro WhatsApp enregistré pour ce client");
      onOpenChange(false);
      return;
    }
    const url = `https://api.whatsapp.com/send?phone=${normalizePhone(phoneRaw)}&text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    onOpenChange(false);
  }, [open, clientNom, telephone, whatsapp, dette, entreprise, mode, onOpenChange]);

  return null;
}
