import { useRef, useState } from "react";
import { toast } from "sonner";
import { Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { TABLES, type TableName } from "./shared";

type BackupFile = {
  export_version: string;
  exported_at?: string;
  exported_by?: string | null;
  tables: Record<string, unknown[]>;
};

export function ImportCard() {
  const [file, setFile] = useState<BackupFile | null>(null);
  const [selected, setSelected] = useState<Set<TableName>>(
    new Set(TABLES.filter((t) => t !== "user_roles")),
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (f: File) => {
    try {
      const text = await f.text();
      const parsed = JSON.parse(text);
      if (!parsed.export_version || !parsed.tables) {
        toast.error("❌ Fichier invalide — ce n'est pas un backup OptiGestion");
        return;
      }
      setFile(parsed);
    } catch {
      toast.error("❌ Fichier JSON illisible");
    }
  };

  const toggle = (t: TableName, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(t);
    else next.delete(t);
    setSelected(next);
  };

  const runImport = async () => {
    if (!file) return;
    setBusy(true);
    let importedTables = 0;
    let importedRows = 0;
    try {
      for (const t of TABLES) {
        if (!selected.has(t)) continue;
        const rows = file.tables[t];
        if (!Array.isArray(rows) || rows.length === 0) continue;
        setProgress(`Import ${t} (${rows.length})...`);
        const { error: delErr } = await supabase
          .from(t as any)
          .delete()
          .neq("id", "00000000-0000-0000-0000-000000000000");
        if (delErr) throw new Error(`Suppression ${t} : ${delErr.message}`);
        for (let i = 0; i < rows.length; i += 100) {
          const batch = rows.slice(i, i + 100);
          const { error } = await supabase.from(t as any).insert(batch as any);
          if (error) throw new Error(`Insertion ${t} : ${error.message}`);
        }
        importedTables += 1;
        importedRows += rows.length;
      }
      toast.success(`✅ Import terminé — ${importedTables} tables, ${importedRows} enregistrements`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur d'import");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const detected = file
    ? Object.entries(file.tables)
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => `${k} (${(v as unknown[]).length})`)
        .join(", ")
    : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Upload className="h-5 w-5" /> Restaurer un backup
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border border-orange-500/40 bg-orange-500/10 p-3 text-sm text-orange-900 dark:text-orange-200">
          ⚠️ L'import écrase les données existantes des tables sélectionnées. Cette action est irréversible.
          Effectuez un backup avant de continuer.
        </div>

        <Input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
          disabled={busy}
        />

        {file && (
          <>
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              📦 Backup du{" "}
              {file.exported_at ? new Date(file.exported_at).toLocaleString("fr-FR") : "?"}
              <br />
              <span className="text-muted-foreground">Tables détectées : {detected}</span>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold">Tables à importer</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {TABLES.map((t) => {
                  const danger = t === "user_roles";
                  return (
                    <label
                      key={t}
                      className={`flex items-center gap-2 rounded-md border p-2 text-sm ${
                        danger ? "border-destructive/40" : ""
                      }`}
                    >
                      <Checkbox
                        checked={selected.has(t)}
                        onCheckedChange={(c) => toggle(t, Boolean(c))}
                        disabled={busy}
                      />
                      <span className={danger ? "text-destructive font-medium" : ""}>
                        {t}
                        {danger && " ⚠️"}
                      </span>
                    </label>
                  );
                })}
              </div>
              {selected.has("user_roles") && (
                <p className="text-xs text-destructive">
                  ⚠️ Attention : l'import de user_roles modifie les accès utilisateurs
                </p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button onClick={runImport} disabled={busy || selected.size === 0}>
                {busy ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                Lancer l'import
              </Button>
              {progress && (
                <span className="text-xs text-muted-foreground">{progress}</span>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
