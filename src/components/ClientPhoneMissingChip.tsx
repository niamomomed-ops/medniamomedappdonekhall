import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/PhoneInput";
import { isValidPhone, PHONE_MISSING_LABEL } from "@/lib/phone";
import { setClientPhone } from "@/lib/clients.functions";

/**
 * Chip "N° de téléphone absent/erroné" + bouton d'ajout rapide du numéro.
 * Ne s'affiche que lorsque ni le téléphone ni le WhatsApp ne sont valides.
 */
export function ClientPhoneMissingChip({
  clientId,
  telephone,
  whatsapp,
  onSaved,
  showChip = true,
}: {
  clientId: string;
  telephone?: string | null;
  whatsapp?: string | null;
  onSaved?: () => void;
  showChip?: boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const doSet = useServerFn(setClientPhone);

  const mut = useMutation({
    mutationFn: () => doSet({ data: { id: clientId, telephone: value } }),
    onSuccess: () => {
      toast.success("Numéro de téléphone ajouté");
      setOpen(false);
      setValue("");
      qc.invalidateQueries({ queryKey: ["commande"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      onSaved?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const missing = !isValidPhone(telephone) && !isValidPhone(whatsapp);
  if (!missing) return null;

  const valid = isValidPhone(value);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {showChip && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:bg-red-900/30 dark:text-red-300"
            title="Numéro de téléphone du client manquant ou invalide"
          >
            <AlertCircle className="h-3 w-3" /> {PHONE_MISSING_LABEL}
          </span>
        )}
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Ajouter numéro
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ajouter le numéro de téléphone</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="carte-client-tel">Téléphone</Label>
            <PhoneInput
              id="carte-client-tel"
              value={value}
              onChange={setValue}
              invalid={!!value && !valid}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => mut.mutate()}
              disabled={!valid || mut.isPending}
            >
              Confirmer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
