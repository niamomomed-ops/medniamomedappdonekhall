import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Camera, Paperclip, X, AlertTriangle } from "lucide-react";
import { compressImage } from "@/lib/image-compress";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "casse" | "reclamation" | "verre_commande";
  numeroCommande?: string | null;
  onConfirm: (file: File) => void;
  isPending?: boolean;
};

export function JustifOnlyDialog({
  open,
  onOpenChange,
  kind,
  numeroCommande,
  onConfirm,
  isPending,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    if (open) {
      setFile(null);
      setError(null);
    }
  }, [open]);

  const handleFile = async (f: File | null) => {
    setError(null);
    if (!f) {
      setFile(null);
      return;
    }
    const allowed = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!allowed.includes(f.type)) {
      setError("Photos uniquement : JPG, PNG ou GIF");
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setError("La photo dépasse 5 MB");
      return;
    }
    try {
      const compressed = f.type === "image/gif" ? f : await compressImage(f);
      setFile(compressed);
    } catch {
      setFile(f);
    }
  };

  const title =
    kind === "casse"
      ? "Justificatif de casse"
      : kind === "verre_commande"
        ? "Justificatif de commande verre"
        : "Justificatif de réclamation";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-orange-600" />
            {title}
          </DialogTitle>
          <DialogDescription>
            {numeroCommande ? `${numeroCommande} — ` : ""}
            Ajouter une photo comme justificatif (obligatoire).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <Label className="text-sm font-semibold">
            Photo <span className="text-red-600">*</span>
          </Label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="mr-2 h-4 w-4" /> Prendre une photo
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="mr-2 h-4 w-4" /> Choisir un fichier
            </Button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          {preview && (
            <div className="relative w-fit">
              <img
                src={preview}
                alt="Justificatif"
                className="max-h-48 rounded border border-border"
              />
              <button
                type="button"
                onClick={() => setFile(null)}
                className="absolute -right-2 -top-2 rounded-full bg-background border p-0.5"
                title="Retirer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Annuler
          </Button>
          <Button
            onClick={() => file && onConfirm(file)}
            disabled={!file || isPending}
          >
            {isPending ? "Envoi…" : "Envoyer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
