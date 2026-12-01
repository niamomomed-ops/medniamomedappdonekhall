import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEntreprise } from "@/hooks/useEntreprise";
import {
  buildCampagneWhatsappMessage,
  campagneWaHref,
  CAMPAGNE_PERIODE_LABELS,
  type CampagnePeriode,
} from "@/lib/campagne-whatsapp";

export type WaTarget = {
  id?: string;
  nom: string;
  telephone: string | null;
  shift?: "matin" | "apm" | null;
};

export function CampagneWhatsappDialog({
  target,
  campagne,
  onOpenChange,
  onSent,
}: {
  target: WaTarget | null;
  campagne: {
    nom: string;
    date_campagne?: string | null;
    medecin?: string | null;
    lieu?: string | null;
  } | null;
  onOpenChange: (open: boolean) => void;
  /** Appelé quand le message est ouvert dans WhatsApp, avec le créneau choisi. */
  onSent?: (target: WaTarget, periode: CampagnePeriode) => void;
}) {
  const { entreprise } = useEntreprise();
  const [periode, setPeriode] = useState<CampagnePeriode>("matin");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!target) return;
    setMessage(
      buildCampagneWhatsappMessage({
        patientNom: target.nom,
        campagneNom: campagne?.nom ?? null,
        dateCampagne: campagne?.date_campagne ?? null,
        medecin: campagne?.medecin ?? null,
        lieu: campagne?.lieu ?? null,
        periode,
        magasinNom: entreprise?.nom ?? null,
      }),
    );
  }, [target, campagne, periode, entreprise?.nom]);

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Message WhatsApp</DialogTitle>
          <DialogDescription>
            {target ? `Patient : ${target.nom}` : null}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1 rounded-md border border-border p-1">
          {(["matin", "apm"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriode(p)}
              className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                periode === p
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {CAMPAGNE_PERIODE_LABELS[p]}
            </button>
          ))}
        </div>

        <Textarea
          dir="rtl"
          rows={9}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="text-right leading-relaxed"
        />
        <p className="text-xs text-muted-foreground">
          Vous pouvez modifier le message avant de l'envoyer.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            onClick={() => {
              const href = campagneWaHref(target?.telephone, message);
              if (!href) {
                toast.error("Numéro de téléphone manquant ou invalide.");
                return;
              }
              window.open(href, "_blank");
              if (target) onSent?.(target, periode);
              onOpenChange(false);
            }}
          >
            <MessageCircle className="mr-2 h-4 w-4" /> Ouvrir WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
