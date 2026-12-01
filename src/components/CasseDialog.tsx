import { useState, useEffect, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, Camera, Paperclip, X } from "lucide-react";
import { ConfirmCodeField, randomConfirmCode } from "@/components/ConfirmCodeField";
import { compressImage } from "@/lib/image-compress";

export type CasseEye = "od" | "og" | "both";
export type CassePayload = {
  casse_eye: CasseEye;
  casse_note: string | null;
  justif?: File | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  numeroCommande?: string | null;
  eyesOrdered?: "od" | "og" | "both" | null;
  onConfirm: (payload: CassePayload) => void;
  isPending?: boolean;
};

export function CasseDialog({
  open,
  onOpenChange,
  numeroCommande,
  eyesOrdered,
  onConfirm,
  isPending,
}: Props) {
  const [eye, setEye] = useState<CasseEye | "">("");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [confirmValid, setConfirmValid] = useState(false);
  const [justif, setJustif] = useState<File | null>(null);
  const [justifError, setJustifError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const justifPreview = useMemo(
    () => (justif ? URL.createObjectURL(justif) : null),
    [justif],
  );
  useEffect(
    () => () => {
      if (justifPreview) URL.revokeObjectURL(justifPreview);
    },
    [justifPreview],
  );

  const allowOD = eyesOrdered == null || eyesOrdered === "od" || eyesOrdered === "both";
  const allowOG = eyesOrdered == null || eyesOrdered === "og" || eyesOrdered === "both";
  const allowBoth = eyesOrdered == null || eyesOrdered === "both";
  const onlyOption: CasseEye | null =
    eyesOrdered === "od" ? "od" : eyesOrdered === "og" ? "og" : null;

  useEffect(() => {
    if (open) {
      setEye(onlyOption ?? "");
      setNote("");
      setCode(randomConfirmCode());
      setConfirmValid(false);
      setJustif(null);
      setJustifError(null);
    }
  }, [open, onlyOption]);

  const handleJustifFile = async (file: File | null) => {
    setJustifError(null);
    if (!file) {
      setJustif(null);
      return;
    }
    const allowed = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!allowed.includes(file.type)) {
      setJustifError("Photos uniquement : JPG, PNG ou GIF");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setJustifError("La photo dépasse 5 MB");
      return;
    }
    try {
      const compressed = file.type === "image/gif" ? file : await compressImage(file);
      setJustif(compressed);
    } catch {
      setJustif(file);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-700 dark:text-red-300">
            <AlertTriangle className="h-5 w-5" />
            Déclaration de casse
          </DialogTitle>
          <DialogDescription>
            {numeroCommande ? `${numeroCommande} — ` : ""}
            Préciser l'œil concerné et, si besoin, la cause.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label className="text-sm font-semibold">
              Œil(s) concerné(s) <span className="text-red-600">*</span>
            </Label>
            <RadioGroup
              value={eye}
              onValueChange={(v) => setEye(v as CasseEye)}
              className="space-y-1.5"
            >
              {allowOD && (
                <Label className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2.5 hover:bg-muted/50">
                  <RadioGroupItem value="od" /> Œil droit (OD) uniquement
                </Label>
              )}
              {allowOG && (
                <Label className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2.5 hover:bg-muted/50">
                  <RadioGroupItem value="og" /> Œil gauche (OG) uniquement
                </Label>
              )}
              {allowBoth && (
                <Label className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2.5 hover:bg-muted/50">
                  <RadioGroupItem value="both" /> Les deux (OD + OG)
                </Label>
              )}
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label htmlFor="casse-note" className="text-sm">
              Note / commentaire (optionnel)
            </Label>
            <Textarea
              id="casse-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Cause, détails…"
              rows={3}
            />
          </div>

          <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
            <div>
              <p className="text-sm font-medium">Photo justificative (optionnelle)</p>
              <p className="text-xs text-muted-foreground">
                Prenez une photo du verre cassé pour l'attacher à la déclaration.
              </p>
            </div>
            {justif && justifPreview ? (
              <div className="flex items-start gap-3 rounded-md border border-border bg-background p-2">
                <img
                  src={justifPreview}
                  alt={justif.name}
                  className="h-20 w-20 rounded object-cover"
                />
                <div className="flex-1 text-xs">
                  <p className="truncate font-medium" title={justif.name}>{justif.name}</p>
                  <p className="text-muted-foreground">
                    {(justif.size / 1024).toFixed(0)} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setJustif(null)}
                  className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Retirer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Camera className="h-3.5 w-3.5" /> Prendre une photo
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Paperclip className="h-3.5 w-3.5" /> Choisir une image
                </button>
              </div>
            )}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                handleJustifFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif"
              className="hidden"
              onChange={(e) => {
                handleJustifFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            {justifError && (
              <p className="text-xs font-medium text-destructive">{justifError}</p>
            )}
          </div>

          {eye && (
            <ConfirmCodeField
              code={code}
              onValidChange={setConfirmValid}
              label="Action irréversible — recopiez le code pour confirmer la déclaration de casse."
            />
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Annuler
          </Button>
          <Button
            variant="destructive"
            disabled={!eye || !confirmValid || isPending}
            onClick={() =>
              eye &&
              onConfirm({
                casse_eye: eye,
                casse_note: note.trim() ? note.trim() : null,
                justif: justif ?? null,
              })
            }
          >
            Confirmer la casse
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
