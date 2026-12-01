import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Archive, Download, Loader2, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordGate } from "@/components/PasswordGate";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/dashboard/parametres/sauvegardes/static")({
  component: StaticBackupPage,
});

function StaticBackupPage() {
  return (
    <PasswordGate title="Version statique">
      <StaticBackupCard />
    </PasswordGate>
  );
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(2)} Mo`;
}

function StaticBackupCard() {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{
    filename: string;
    sizeBytes: number;
    counts: { clients: number; commandes: number; cartes: number; factures: number };
    generatedAt: string;
  } | null>(null);

  const onGenerate = async () => {
    setBusy(true);
    try {
      toast.info("Génération en cours… (peut prendre 10-30 secondes)");

      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) throw new Error("Session expirée, veuillez vous reconnecter");

      const resp = await fetch("/api/backup/static", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const msg = await resp.text().catch(() => "");
        throw new Error(msg || `Erreur ${resp.status}`);
      }

      const filename =
        resp.headers.get("X-Backup-Filename") ??
        `version-statique-${new Date().toISOString().slice(0, 16).replace(/[:.]/g, "-")}.zip`;
      const sizeHeader = resp.headers.get("X-Backup-Size");
      const countsHeader = resp.headers.get("X-Backup-Counts");

      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const sizeBytes = sizeHeader ? Number(sizeHeader) : blob.size;
      let counts = { clients: 0, commandes: 0, cartes: 0, factures: 0 };
      if (countsHeader) {
        try { counts = { ...counts, ...JSON.parse(countsHeader) }; } catch { /* ignore */ }
      }

      setLast({
        filename,
        sizeBytes,
        counts,
        generatedAt: new Date().toLocaleString("fr-FR"),
      });
      toast.success(`ZIP généré (${fmtSize(sizeBytes)})`);
    } catch (e: any) {
      toast.error(e?.message ?? "Erreur pendant la génération");
    } finally {
      setBusy(false);
    }
  };


  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Archive className="h-5 w-5" />
            Version statique navigable
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="text-sm text-muted-foreground space-y-2">
            <p>
              Génère un fichier <b>ZIP</b> contenant une version complète et navigable
              de l'application au moment de la génération.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Site HTML statique (ouvrable hors-ligne, double-clic sur <code>index.html</code>)</li>
              <li>Fiches détaillées : clients, commandes, cartes, factures mutuelle</li>
              <li>Dossier <code>data/</code> avec JSON complets de toutes les tables</li>
              <li>Aucune connexion réseau nécessaire — 100% local</li>
              <li>Imprimable via Ctrl+P (mise en page adaptée)</li>
            </ul>
          </div>

          <Button onClick={onGenerate} disabled={busy} size="lg">
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Génération en cours…
              </>
            ) : (
              <>
                <Download className="h-4 w-4 mr-2" />
                Générer une version statique
              </>
            )}
          </Button>

          {last && (
            <div className="mt-4 p-4 rounded-lg bg-muted/50 border">
              <div className="flex items-center gap-2 text-sm font-medium mb-2">
                <HardDrive className="h-4 w-4" />
                Dernière génération
              </div>
              <div className="text-sm space-y-1">
                <div>
                  <span className="text-muted-foreground">Fichier :</span>{" "}
                  <code>{last.filename}</code>
                </div>
                <div>
                  <span className="text-muted-foreground">Taille :</span>{" "}
                  {fmtSize(last.sizeBytes)}
                </div>
                <div>
                  <span className="text-muted-foreground">Date :</span> {last.generatedAt}
                </div>
                <div>
                  <span className="text-muted-foreground">Contenu :</span>{" "}
                  {last.counts.clients} clients · {last.counts.commandes} commandes ·{" "}
                  {last.counts.cartes} cartes · {last.counts.factures} factures
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
