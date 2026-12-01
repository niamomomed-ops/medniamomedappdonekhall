import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Printer, RefreshCw, TestTube2, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { RoleGuard } from "@/components/RoleGuard";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  connectQz,
  disconnectQz,
  isQzAvailable,
  listPrinters,
  printHtml,
  resetQzAvailabilityCache,
} from "@/lib/print/qz-client";
import {
  getPrinter,
  setPrinter,
  type PrinterKind,
} from "@/lib/print/printer-config";
import {
  getAgentConfig,
  isAgentAvailable,
  listAgentPrinters,
  saveAgentConfig,
  type AgentConfig,
} from "@/lib/print/khallouqi-agent";
import {
  clearPrintLog,
  getPrintLog,
  subscribePrintLog,
  type PrintLogEntry,
} from "@/lib/print/print-log";

export const Route = createFileRoute("/dashboard/parametres/impression")({
  component: () => (
    <RoleGuard allow="admin">
      <ImpressionSettings />
    </RoleGuard>
  ),
});

type Status = "unknown" | "checking" | "connected" | "unavailable";

function ImpressionSettings() {
  const [status, setStatus] = useState<Status>("unknown");
  const [printers, setPrinters] = useState<string[]>([]);
  const [a5, setA5] = useState<string>(() => getPrinter("a5") ?? "");
  const [thermal, setThermal] = useState<string>(() => getPrinter("thermal") ?? "");

  useEffect(() => {
    // Best-effort auto-check on mount, but do NOT block the page.
    void checkConnection();
    return () => {
      void disconnectQz();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function checkConnection() {
    setStatus("checking");
    // Force a fresh probe so users who just installed QZ Tray see the change.
    resetQzAvailabilityCache();
    const ok = await isQzAvailable();
    setStatus(ok ? "connected" : "unavailable");
    if (ok) {
      try {
        const list = await listPrinters();
        setPrinters(list);
      } catch (e) {
        toast.error("Impossible de lister les imprimantes: " + (e as Error).message);
      }
    }
  }

  function savePrinter(kind: PrinterKind, name: string) {
    setPrinter(kind, name || null);
    if (kind === "a5") setA5(name);
    else setThermal(name);
    toast.success("Imprimante enregistrée sur ce poste");
  }

  async function testPrint(kind: PrinterKind) {
    const name = kind === "a5" ? a5 : thermal;
    if (!name) {
      toast.error("Sélectionne d'abord une imprimante");
      return;
    }
    try {
      await connectQz();
      const widthMm = kind === "a5" ? 148 : 80;
      const html = testPageHtml(kind, name);
      await printHtml({
        printer: name,
        html,
        widthMm,
        heightMm: kind === "a5" ? undefined : null,
        marginMm: kind === "a5" ? 5 : 0,
      });
      toast.success("Page de test envoyée à " + name);
    } catch (e) {
      toast.error("Impression de test échouée: " + (e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <KhallouqiAgentSection qzPrinters={printers} />

      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-start gap-3">
          <Printer className="mt-1 h-5 w-5 text-primary" />
          <div className="flex-1">
            <h3 className="text-lg font-semibold">Impression via QZ Tray</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Configure ce poste pour imprimer directement sur les imprimantes locales,
              sans passer par la boîte de dialogue du navigateur.
            </p>

            <ul className="mt-3 list-disc pl-5 text-sm text-muted-foreground">
              <li>
                <b>Imprimante A5</b> — Factures et journal de caisse.
              </li>
              <li>
                <b>Imprimante thermique 80mm</b> — Fiche monture, reçu paiement, carte de visite.
              </li>
            </ul>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <StatusPill status={status} />
              <Button onClick={checkConnection} size="sm" variant="outline">
                <RefreshCw className="mr-1.5 h-4 w-4" />
                Tester la connexion
              </Button>
              {status === "unavailable" && (
                <a
                  href="https://qz.io/download/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-primary underline"
                >
                  Télécharger QZ Tray
                </a>
              )}
            </div>

            {status === "unavailable" && (
              <p className="mt-3 rounded-md bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
                QZ Tray n'est pas détecté sur ce poste. Installe-le, autorise le certificat
                au premier lancement, puis clique sur <b>Tester la connexion</b>. En attendant,
                les impressions passent par la boîte de dialogue standard du navigateur.
              </p>
            )}
          </div>
        </div>
      </div>

      <PrinterCard
        title="Imprimante A5"
        subtitle="Factures et journal de caisse"
        printers={printers}
        value={a5}
        onChange={(v) => savePrinter("a5", v)}
        onTest={() => testPrint("a5")}
        disabled={status !== "connected"}
      />

      <PrinterCard
        title="Imprimante thermique (80mm)"
        subtitle="Fiche monture, reçu paiement, carte de visite"
        printers={printers}
        value={thermal}
        onChange={(v) => savePrinter("thermal", v)}
        onTest={() => testPrint("thermal")}
        disabled={status !== "connected"}
      />

      <PrintLogCard />
    </div>
  );
}

function PrintLogCard() {
  const [entries, setEntries] = useState<PrintLogEntry[]>(() => getPrintLog());

  useEffect(() => {
    const unsub = subscribePrintLog(() => setEntries(getPrintLog()));
    return unsub;
  }, []);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Journal d'impression</h3>
          <p className="text-sm text-muted-foreground">
            Historique des impressions déclenchées depuis ce poste : agent, QZ Tray ou navigateur.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            clearPrintLog();
            setEntries([]);
            toast.success("Journal effacé");
          }}
          disabled={entries.length === 0}
        >
          Effacer le journal
        </Button>
      </div>

      {entries.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Aucune impression enregistrée pour l'instant.
        </p>
      ) : (
        <div className="max-h-96 overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Document</th>
                <th className="px-3 py-2 text-left">Via</th>
                <th className="px-3 py-2 text-left">Statut</th>
                <th className="px-3 py-2 text-left">Détails</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-border">
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                    {new Date(e.ts).toLocaleString("fr-FR")}
                  </td>
                  <td className="px-3 py-2 font-medium">{e.kind}</td>
                  <td className="px-3 py-2">
                    <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs">
                      {e.via}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {e.status === "success" ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> OK
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                        <AlertCircle className="h-3 w-3" /> Erreur
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {[e.printer, e.message].filter(Boolean).join(" — ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function KhallouqiAgentSection({ qzPrinters = [] }: { qzPrinters?: string[] }) {
  const [status, setStatus] = useState<Status>("unknown");
  const [printers, setPrinters] = useState<string[]>([]);
  const [a5, setA5] = useState<string>("");
  const [thermal, setThermal] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setStatus("checking");
    const ok = await isAgentAvailable();
    setStatus(ok ? "connected" : "unavailable");
    if (!ok) return;
    try {
      const [list, cfg] = await Promise.all([listAgentPrinters(), getAgentConfig()]);
      setPrinters(list);
      setA5(cfg.a5Printer ?? "");
      setThermal(cfg.thermalPrinter ?? "");
    } catch (e) {
      toast.error("Agent: " + (e as Error).message);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const cfg: AgentConfig = {
        a5Printer: a5 || null,
        thermalPrinter: thermal || null,
      };
      await saveAgentConfig(cfg);
      toast.success("Configuration enregistrée sur l'agent");
    } catch (e) {
      toast.error("Échec de l'enregistrement: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const merged = Array.from(
    new Set([...(printers ?? []), ...(qzPrinters ?? [])].filter(Boolean)),
  );
  const disabled = status !== "connected";

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex items-start gap-3">
        <Printer className="mt-1 h-5 w-5 text-primary" />
        <div className="flex-1">
          <h3 className="text-lg font-semibold">KhallouqiPrintAgent</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Agent d'impression local (http://localhost:3210). Quand l'agent est
            connecté, il prend la priorité sur QZ Tray pour toutes les
            impressions.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <AgentStatusPill status={status} />
            <Button onClick={refresh} size="sm" variant="outline">
              <RefreshCw className="mr-1.5 h-4 w-4" />
              Tester l'agent
            </Button>
          </div>

          {status === "unavailable" && (
            <p className="mt-3 rounded-md bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
              L'agent n'est pas détecté sur ce poste. Démarre KhallouqiPrintAgent,
              puis clique sur <b>Tester l'agent</b>. En attendant, les impressions
              passent par QZ Tray (ou la boîte de dialogue du navigateur).
            </p>
          )}

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Imprimante A5
                <span className="ml-1 text-xs text-muted-foreground">
                  (factures, journal de caisse)
                </span>
              </label>
              <Select
                value={a5 || undefined}
                onValueChange={setA5}
                disabled={disabled && merged.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner une imprimante…" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([...merged, ...(a5 ? [a5] : [])])).map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input
                type="text"
                value={a5}
                onChange={(e) => setA5(e.target.value)}
                placeholder="…ou saisir le nom exact"
                className="mt-2 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Imprimante thermique 80mm
                <span className="ml-1 text-xs text-muted-foreground">
                  (fiche monture, reçu, carte de visite, fiche mutuelle)
                </span>
              </label>
              <Select
                value={thermal || undefined}
                onValueChange={setThermal}
                disabled={disabled && merged.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner une imprimante…" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([...merged, ...(thermal ? [thermal] : [])])).map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input
                type="text"
                value={thermal}
                onChange={(e) => setThermal(e.target.value)}
                placeholder="…ou saisir le nom exact"
                className="mt-2 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <Button onClick={save} disabled={disabled || saving}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentStatusPill({ status }: { status: Status }) {
  if (status === "checking")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs">
        <RefreshCw className="h-3 w-3 animate-spin" /> Vérification…
      </span>
    );
  if (status === "connected")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> Agent connecté
      </span>
    );
  if (status === "unavailable")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs text-amber-700 dark:text-amber-300">
        <AlertCircle className="h-3 w-3" /> Agent non détecté
      </span>
    );
  return null;
}

function StatusPill({ status }: { status: Status }) {
  if (status === "checking")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs">
        <RefreshCw className="h-3 w-3 animate-spin" /> Vérification…
      </span>
    );
  if (status === "connected")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> QZ Tray connecté
      </span>
    );
  if (status === "unavailable")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs text-amber-700 dark:text-amber-300">
        <AlertCircle className="h-3 w-3" /> Non détecté
      </span>
    );
  return null;
}

function PrinterCard(props: {
  title: string;
  subtitle: string;
  printers: string[];
  value: string;
  onChange: (v: string) => void;
  onTest: () => void;
  disabled: boolean;
}) {
  const options = props.printers.length > 0 ? props.printers : props.value ? [props.value] : [];
  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="mb-2">
        <h4 className="text-base font-semibold">{props.title}</h4>
        <p className="text-xs text-muted-foreground">{props.subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[240px] flex-1">
          <Select
            value={props.value || undefined}
            onValueChange={props.onChange}
            disabled={props.disabled && options.length === 0}
          >
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner une imprimante…" />
            </SelectTrigger>
            <SelectContent>
              {options.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={props.onTest}
          disabled={!props.value}
        >
          <TestTube2 className="mr-1.5 h-4 w-4" /> Page de test
        </Button>
      </div>
      {props.value && (
        <p className="mt-2 text-xs text-muted-foreground">
          Enregistrée sur ce poste : <b>{props.value}</b>
        </p>
      )}
    </div>
  );
}

function testPageHtml(kind: PrinterKind, printer: string): string {
  const now = new Date().toLocaleString("fr-FR");
  if (kind === "thermal") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: 80mm auto; margin: 0 }
      body { width: 80mm; margin: 0; padding: 4mm; font-family: 'Courier New', monospace; font-size: 12px; text-align: center; color: #000 }
      hr { border: none; border-top: 1px dashed #000; margin: 4px 0 }
      .big { font-size: 14px; font-weight: bold }
    </style></head><body>
      <div class="big">PAGE DE TEST</div>
      <hr/>
      <div>Imprimante thermique 80mm</div>
      <div>${printer}</div>
      <hr/>
      <div>${now}</div>
      <div>QZ Tray OK ✓</div>
    </body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A5 portrait; margin: 10mm }
    body { font-family: Inter, system-ui, sans-serif; color: #111 }
    h1 { font-size: 22px; margin: 0 0 8px }
    table { border-collapse: collapse; margin-top: 12px }
    td { border: 1px solid #333; padding: 6px 10px }
  </style></head><body>
    <h1>Page de test — Imprimante A5</h1>
    <p>Imprimante : <b>${printer}</b></p>
    <p>${now}</p>
    <table>
      <tr><td>QZ Tray</td><td>Connecté ✓</td></tr>
      <tr><td>Format</td><td>A5 portrait</td></tr>
    </table>
  </body></html>`;
}