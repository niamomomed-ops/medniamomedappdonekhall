import { useRef, useState } from "react";
import { Paperclip, X, ImageIcon, Camera } from "lucide-react";
import { ANNEXE_LIMITS, validateAnnexes } from "@/lib/correction-annexes";
import { compressImage } from "@/lib/image-compress";


export function CorrectionAnnexesUploader({
  value,
  onChange,
}: {
  value: File[];
  onChange: (files: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [busy, setBusy] = useState(false);

  const prepare = async (file: File): Promise<File> => {
    if (file.type === "image/gif") return file;
    try {
      const compressed = await compressImage(file);
      const base = file.name.replace(/\.[^.]+$/, "") || "photo";
      return new File([compressed], `${base}.jpg`, { type: "image/jpeg" });
    } catch {
      return file;
    }
  };

  const addFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setBusy(true);
    try {
      const prepared = await Promise.all(
        incoming
          .filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|gif|heic|heif)$/i.test(f.name))
          .map(prepare),
      );
      if (prepared.length === 0) {
        setError("Format non autorisé. Acceptés : JPG, PNG, GIF uniquement");
        return;
      }
      const merged = [...value, ...prepared];
      const err = validateAnnexes(merged);
      if (err) {
        setError(err);
        return;
      }
      setError(null);
      onChange(merged);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur lors de l'ajout des images");
    } finally {
      setBusy(false);
    }
  };


  const remove = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx));
    setError(null);
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">Annexes justificatives (optionnel)</p>
          <p className="text-xs text-muted-foreground">
            Photos, images scannées. Max {ANNEXE_LIMITS.maxFiles} fichiers, 5 MB
            chacun. Formats : JPG, PNG, GIF.
          </p>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(Array.from(e.dataTransfer.files));
        }}
        className={`flex flex-col items-center justify-center gap-1 rounded-md border border-dashed p-4 text-center text-sm transition-colors ${
          dragging ? "border-primary bg-primary/5" : "border-border bg-muted/30"
        }`}
      >
        <Paperclip className="h-4 w-4 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          Glissez les images ici ou{" "}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            cliquez pour choisir
          </button>
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void addFiles(files);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => cameraRef.current?.click()}
          className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50 sm:hidden"
        >
          <Camera className="h-3.5 w-3.5" />
          {busy ? "Traitement…" : "Prendre une photo"}
        </button>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void addFiles(files);
          }}
        />

      </div>

      {value.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Images à uploader ({value.length})
          </p>
          <ul className="space-y-1">
            {value.map((file, idx) => (
              <li
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2 py-1 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    ({(file.size / 1024).toFixed(0)} KB)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => remove(idx)}
                  className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Retirer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
