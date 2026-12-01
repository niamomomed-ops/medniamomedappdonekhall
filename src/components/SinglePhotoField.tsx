import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Paperclip, X } from "lucide-react";
import { compressImage } from "@/lib/image-compress";

type Props = {
  value: File | null;
  onChange: (file: File | null) => void;
  title?: string;
  hint?: string;
};

/**
 * Champ photo unique (prendre une photo / choisir une image), réutilisant le
 * même comportement que « Ajouter correction » et la déclaration de casse.
 */
export function SinglePhotoField({ value, onChange, title, hint }: Props) {
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (value ? URL.createObjectURL(value) : null), [value]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const handleFile = async (file: File | null) => {
    setError(null);
    if (!file) {
      onChange(null);
      return;
    }
    const allowed = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!allowed.includes(file.type)) {
      setError("Photos uniquement : JPG, PNG ou GIF");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("La photo dépasse 5 MB");
      return;
    }
    try {
      const compressed = file.type === "image/gif" ? file : await compressImage(file);
      onChange(compressed);
    } catch {
      onChange(file);
    }
  };

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
      {(title || hint) && (
        <div>
          {title && <p className="text-sm font-medium">{title}</p>}
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      )}
      {value && preview ? (
        <div className="flex items-start gap-3 rounded-md border border-border bg-background p-2">
          <img src={preview} alt={value.name} className="h-20 w-20 rounded object-cover" />
          <div className="flex-1 text-xs">
            <p className="truncate font-medium" title={value.name}>
              {value.name}
            </p>
            <p className="text-muted-foreground">{(value.size / 1024).toFixed(0)} KB</p>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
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
          handleFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
