import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, FileJson, FileCode2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { exportSqlBackup } from "@/lib/settings.functions";
import { listPublicTables } from "@/lib/backup.functions";
import { TABLES, ts, downloadBlob } from "./shared";

type Busy = null | "json" | "sql" | "schema" | "data" | "accounts";

export function BackupCard() {
  const { user } = useAuth();
  const [busy, setBusy] = useState<Busy>(null);
  const doSql = useServerFn(exportSqlBackup);
  const fetchTables = useServerFn(listPublicTables);

  const exportJson = async () => {
    setBusy("json");
    let tableList: string[] = [];
    try {
      const dyn = await fetchTables();
      if (Array.isArray(dyn) && dyn.length > 0) tableList = dyn;
    } catch {
      // fallback ci-dessous
    }
    if (tableList.length === 0) tableList = [...TABLES];

    const out: Record<string, unknown[]> = {};
    const errs: string[] = [];
    let total = 0;
    for (const t of tableList) {
      const { data, error } = await supabase.from(t as any).select("*");
      if (error) {
        errs.push(t);
        out[t] = [];
      } else {
        out[t] = data ?? [];
        total += data?.length ?? 0;
      }
    }
    const payload = {
      export_version: "1.0",
      exported_at: new Date().toISOString(),
      exported_by: user?.id ?? null,
      tables: out,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `optigestion_backup_${ts()}.json`,
      "application/json",
    );
    setBusy(null);
    if (errs.length) toast.warning(`Backup exporté avec erreurs sur : ${errs.join(", ")}`);
    else toast.success(`✅ Backup exporté — ${total} enregistrements`);
  };

  const exportSql = async () => {
    setBusy("sql");
    try {
      const { sql, totalRows } = await doSql();
      downloadBlob(sql, `optigestion_backup_${ts()}.sql`, "text/plain");
      toast.success(`✅ Backup SQL exporté — ${totalRows} enregistrements`);
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur lors de l'export SQL");
    } finally {
      setBusy(null);
    }
  };

  const runDump = async (
    key: Exclude<Busy, null | "json" | "sql">,
    fn: () => Promise<{ sql: string }>,
    filename: string,
    label: string,
  ) => {
    setBusy(key);
    try {
      const { sql } = await fn();
      downloadBlob(sql, filename, "text/plain");
      toast.success(`✅ ${label} exporté`);
    } catch (e: any) {
      toast.error(e?.message ?? `Erreur lors de l'export ${label}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Download className="h-5 w-5" /> Sauvegarder les données
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <Button onClick={exportJson} disabled={busy !== null}>
          {busy === "json" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileJson className="mr-2 h-4 w-4" />}
          Exporter en JSON
        </Button>
        <Button variant="outline" onClick={exportSql} disabled={busy !== null}>
          {busy === "sql" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileCode2 className="mr-2 h-4 w-4" />}
          Exporter en SQL
        </Button>
      </CardContent>

    </Card>
  );
}
