import { useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  pickupWhatsappNumber,
  type PickupOrderType,
  type WhatsappMessageKind,
} from "@/lib/whatsapp-pickup";
import { useEntreprise } from "@/hooks/useEntreprise";
import { buildPickupMessageFull } from "@/lib/whatsapp-messages";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientName: string | null | undefined;
  telephone: string | null | undefined;
  whatsapp: string | null | undefined;
  type: PickupOrderType;
  kind?: WhatsappMessageKind;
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

export function PickupWhatsappDialog({
  open,
  onOpenChange,
  clientName,
  telephone,
  whatsapp,
  type,
  kind = "pickup",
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
    const message = buildPickupMessageFull(clientName, type, kind, entreprise);

    if (mode === "copy") {
      copyToClipboard(message)
        .then(() => toast.success("Message copié"))
        .catch(() => toast.error("Impossible de copier le message"))
        .finally(() => onOpenChange(false));
      return;
    }

    const phoneRaw = pickupWhatsappNumber(telephone, whatsapp);
    if (!phoneRaw.trim()) {
      toast.error("Aucun numéro WhatsApp enregistré pour ce client");
      onOpenChange(false);
      return;
    }
    const url = `https://api.whatsapp.com/send?phone=${normalizePhone(phoneRaw)}&text=${encodeURIComponent(message)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    onOpenChange(false);
  }, [open, clientName, telephone, whatsapp, type, kind, entreprise, mode, onOpenChange]);

  return null;
}
