import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getCommande, markCommandeSentToFournisseur } from "@/lib/commandes.functions";
import { buildCommanderFournisseurMessage } from "@/lib/whatsapp-messages";
import { scheduleFournisseurReminder } from "@/lib/fournisseur-reminders.functions";
import { useEntreprise } from "@/hooks/useEntreprise";

type Props = {
  commandeId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  casseMode?: boolean;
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

export function CommanderFournisseurDialog({
  commandeId,
  open,
  onOpenChange,
  casseMode = false,
  mode = "whatsapp",
}: Props) {
  const fetchOne = useServerFn(getCommande);
  const markSent = useServerFn(markCommandeSentToFournisseur);
  const scheduleReminder = useServerFn(scheduleFournisseurReminder);
  const qc = useQueryClient();
  const { entreprise } = useEntreprise();
  const firedRef = useRef(false);

  const { data } = useQuery({
    queryKey: ["commande", commandeId, "for-fournisseur", casseMode ? "casse" : "std"],
    queryFn: () => fetchOne({ data: { id: commandeId as string } }),
    enabled: open && Boolean(commandeId),
  });

  useEffect(() => {
    if (!open) {
      firedRef.current = false;
      return;
    }
    if (firedRef.current) return;
    const cmd = data as any;
    if (!cmd) return;

    const fournisseur = cmd?.fournisseurs ?? null;
    if (mode === "whatsapp" && !fournisseur) {
      toast.error("Aucun fournisseur associé à cette commande");
      onOpenChange(false);
      return;
    }
    const phoneRaw =
      (fournisseur?.whatsapp && String(fournisseur.whatsapp).trim()) ||
      (fournisseur?.telephone && String(fournisseur.telephone).trim()) ||
      "";
    if (mode === "whatsapp" && !phoneRaw) {
      toast.error("Numéro WhatsApp du fournisseur non renseigné");
      onOpenChange(false);
      return;
    }

    firedRef.current = true;
    const message = buildCommanderFournisseurMessage(cmd, entreprise, casseMode);

    (async () => {
      if (mode === "copy") {
        try {
          await copyToClipboard(message);
          toast.success("Message copié");
        } catch {
          toast.error("Impossible de copier le message");
        }
        onOpenChange(false);
        return;
      }
      if (!casseMode && commandeId) {
        try {
          await markSent({ data: { id: commandeId } });
          qc.invalidateQueries({ queryKey: ["commande", commandeId] });
        } catch {}
      }
      if (commandeId) {
        try {
          await scheduleReminder({ data: { commande_id: commandeId } });
          qc.invalidateQueries({ queryKey: ["fournisseur-reminders"] });
        } catch {}
      }
      const url = `https://api.whatsapp.com/send?phone=${normalizePhone(phoneRaw)}&text=${encodeURIComponent(message)}`;
      window.open(url, "_blank", "noopener,noreferrer");
      onOpenChange(false);
    })();
  }, [open, data, casseMode, commandeId, mode, entreprise, markSent, scheduleReminder, qc, onOpenChange]);

  return null;
}
