import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarClock,
  Mail,
  HardDriveUpload,
  X,
  PlayCircle,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  getBackupSettings,
  listBackupRuns,
  listBackupTickLogs,
  listPublicTables,
  runBackupNow,
  saveBackupSettings,
  type BackupRunRow,
  type BackupTickLog,
  type BackupSettings,
} from "@/lib/backup.functions";

const DOW_LABELS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

function statusBadge(status: string) {
  const map: Record<string, string> = {
    success: "bg-emerald-100 text-emerald-700",
    partial: "bg-amber-100 text-amber-800",
    failed: "bg-red-100 text-red-700",
    running: "bg-blue-100 text-blue-700",
  };
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${map[status] ?? "bg-muted"}`}>
      {status}
    </span>
  );
}

export function BackupScheduleCard() {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getBackupSettings);
  const saveFn = useServerFn(saveBackupSettings);
  const runFn = useServerFn(runBackupNow);
  const fetchRuns = useServerFn(listBackupRuns);
  const fetchTables = useServerFn(listPublicTables);
  const fetchTicks = useServerFn(listBackupTickLogs);

  const { data: ticks } = useQuery<BackupTickLog[]>({
    queryKey: ["backup-tick-logs"],
    queryFn: () => fetchTicks(),
    refetchInterval: 30_000,
  });

  const { data: tables } = useQuery({
    queryKey: ["backup-tables"],
    queryFn: () => fetchTables(),
    staleTime: 60_000,
  });

  const { data: loaded } = useQuery({
    queryKey: ["backup-settings"],
    queryFn: () => fetchSettings(),
  });

  const { data: runs } = useQuery({
    queryKey: ["backup-runs"],
    queryFn: () => fetchRuns(),
    refetchInterval: 15_000,
  });

  const [s, setS] = useState<BackupSettings | null>(null);
  useEffect(() => {
    if (loaded && !s) setS(loaded as BackupSettings);
  }, [loaded, s]);

  const [emailInput, setEmailInput] = useState("");

  const saveMut = useMutation({
    mutationFn: (v: BackupSettings) =>
      saveFn({
        data: {
          daily_enabled: v.daily_enabled,
          daily_time: v.daily_time,
          weekly_enabled: v.weekly_enabled,
          weekly_dow: v.weekly_dow,
          monthly_enabled: v.monthly_enabled,
          monthly_day: v.monthly_day,
          on_caisse_close: v.on_caisse_close,
          on_caisse_open: v.on_caisse_open,
          email_enabled: v.email_enabled,
          email_recipients: v.email_recipients,
          drive_enabled: v.drive_enabled,
          drive_folder_id: v.drive_folder_id,
          formats: v.formats,
          resend_api_key: v.resend_api_key,
          resend_from: v.resend_from,
        },
      }),
    onSuccess: () => {
      toast.success("✅ Configuration enregistrée");
      qc.invalidateQueries({ queryKey: ["backup-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const runMut = useMutation({
    mutationFn: () => runFn({ data: { trigger: "manual" } }),
    onSuccess: (r: any) => {
      if (r?.status === "success") toast.success(`✅ Sauvegarde réussie (${r.totalRows} lignes)`);
      else if (r?.status === "partial") toast.warning(`Partielle : ${r.error}`);
      else toast.error(`Échec : ${r?.error ?? "inconnu"}`);
      qc.invalidateQueries({ queryKey: ["backup-runs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Auto-run à l'ouverture de la page (comme un clic auto sur « Tester maintenant »),
  // max 1 fois par jour, seulement si l'option « À l'ouverture de caisse » est activée.
  const autoRunDone = useRef(false);
  useEffect(() => {
    if (autoRunDone.current) return;
    if (!loaded || !(loaded as BackupSettings).on_caisse_open) return;
    const today = new Date().toISOString().slice(0, 10);
    const key = "backup-auto-run-date";
    if (localStorage.getItem(key) === today) return;
    autoRunDone.current = true;
    localStorage.setItem(key, today);
    toast.info("Sauvegarde automatique du jour lancée…");
    runMut.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  if (!s) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" /> Sauvegarde planifiée
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Loader2 className="h-4 w-4 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const set = <K extends keyof BackupSettings>(k: K, v: BackupSettings[K]) =>
    setS({ ...s, [k]: v });

  const addEmail = () => {
    const v = emailInput.trim().toLowerCase();
    if (!v || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      toast.error("Email invalide");
      return;
    }
    if (s.email_recipients.includes(v)) return;
    set("email_recipients", [...s.email_recipients, v]);
    setEmailInput("");
  };
  const removeEmail = (e: string) =>
    set("email_recipients", s.email_recipients.filter((x) => x !== e));

  const toggleFormat = (f: "json" | "sql", on: boolean) => {
    const next = new Set(s.formats);
    if (on) next.add(f);
    else next.delete(f);
    if (next.size === 0) return;
    set("formats", Array.from(next));
  };

  const tableCount = Array.isArray(tables) ? tables.length : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5" /> Sauvegarde planifiée
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {tableCount > 0 && (
          <p className="text-xs text-muted-foreground">
            {tableCount} tables détectées dans la base — la liste est synchronisée
            automatiquement (RPC <code>list_public_tables</code>).
          </p>
        )}

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Fréquences</h3>

          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Switch
              checked={s.daily_enabled}
              onCheckedChange={(v) => set("daily_enabled", v)}
            />
            <Label className="flex-1">Chaque jour à</Label>
            <Input
              type="time"
              value={s.daily_time}
              onChange={(e) => set("daily_time", e.target.value)}
              className="w-32"
              disabled={!s.daily_enabled}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Switch
              checked={s.weekly_enabled}
              onCheckedChange={(v) => set("weekly_enabled", v)}
            />
            <Label className="flex-1">Chaque semaine — jour</Label>
            <select
              className="rounded-md border bg-background px-2 py-1 text-sm"
              value={s.weekly_dow}
              onChange={(e) => set("weekly_dow", Number(e.target.value))}
              disabled={!s.weekly_enabled}
            >
              {DOW_LABELS.map((d, i) => (
                <option key={i} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Switch
              checked={s.monthly_enabled}
              onCheckedChange={(v) => set("monthly_enabled", v)}
            />
            <Label className="flex-1">Chaque mois — jour du mois</Label>
            <Input
              type="number"
              min={1}
              max={28}
              value={s.monthly_day}
              onChange={(e) => set("monthly_day", Math.max(1, Math.min(28, Number(e.target.value))))}
              className="w-24"
              disabled={!s.monthly_enabled}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Switch
              checked={s.on_caisse_close}
              onCheckedChange={(v) => set("on_caisse_close", v)}
            />
            <Label className="flex-1">Après chaque fermeture de caisse</Label>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <Switch
              checked={s.on_caisse_open}
              onCheckedChange={(v) => set("on_caisse_open", v)}
            />
            <Label className="flex-1">
              À l'ouverture de caisse (manuelle ou automatique) — max 1 fois par jour
            </Label>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Formats</h3>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={s.formats.includes("json")}
                onCheckedChange={(c) => toggleFormat("json", Boolean(c))}
              />
              JSON
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={s.formats.includes("sql")}
                onCheckedChange={(c) => toggleFormat("sql", Boolean(c))}
              />
              SQL
            </label>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold">Destinations</h3>

          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4" />
              <Label className="flex-1">Email (Resend)</Label>
              <Switch
                checked={s.email_enabled}
                onCheckedChange={(v) => set("email_enabled", v)}
              />
            </div>
            {s.email_enabled && (
              <>
                <div className="flex flex-wrap gap-2">
                  {s.email_recipients.map((e) => (
                    <span
                      key={e}
                      className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs"
                    >
                      {e}
                      <button
                        type="button"
                        onClick={() => removeEmail(e)}
                        className="text-muted-foreground hover:text-foreground"
                        aria-label="Retirer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="admin@exemple.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addEmail();
                      }
                    }}
                  />
                  <Button variant="outline" type="button" onClick={addEmail}>
                    Ajouter
                  </Button>
                </div>
                <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                  <Label className="text-xs font-semibold">
                    Clé API Resend (re_xxx) — utilisée directement, sans passer par Lovable
                  </Label>
                  <Input
                    type="password"
                    placeholder="re_••••••••••••"
                    value={s.resend_api_key ?? ""}
                    onChange={(e) => set("resend_api_key", e.target.value || null)}
                    autoComplete="off"
                  />
                  <Label className="text-xs font-semibold">
                    Adresse expéditeur (From)
                  </Label>
                  <Input
                    placeholder="OptiGestion <backup@votre-domaine.com>"
                    value={s.resend_from ?? ""}
                    onChange={(e) => set("resend_from", e.target.value || null)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Si une clé est renseignée ici, l'envoi se fait via <code>api.resend.com</code> avec
                    votre propre clé (aucune limite Lovable). Sinon, le connecteur Resend lié au projet
                    est utilisé en repli.
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center gap-3">
              <HardDriveUpload className="h-4 w-4" />
              <Label className="flex-1">Google Drive</Label>
              <Switch
                checked={s.drive_enabled}
                onCheckedChange={(v) => set("drive_enabled", v)}
              />
            </div>
            {s.drive_enabled && (
              <>
                <Input
                  placeholder="ID du dossier Drive (extrait de l'URL)"
                  value={s.drive_folder_id ?? ""}
                  onChange={(e) => set("drive_folder_id", e.target.value || null)}
                />
                <p className="text-xs text-muted-foreground">
                  Nécessite que le connecteur <strong>Google Drive</strong> soit lié au projet
                  (secret <code>GOOGLE_DRIVE_API_KEY</code>). Partagez le dossier avec le
                  compte Google connecté.
                </p>
              </>
            )}
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => saveMut.mutate(s)}
            disabled={saveMut.isPending}
          >
            {saveMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Enregistrer
          </Button>
          <Button
            variant="outline"
            onClick={() => runMut.mutate()}
            disabled={runMut.isPending}
          >
            {runMut.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <PlayCircle className="mr-2 h-4 w-4" />
            )}
            Tester maintenant
          </Button>
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Dernières exécutions</h3>
          {(runs as BackupRunRow[] | undefined)?.length ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="px-2 py-1">Quand</th>
                    <th className="px-2 py-1">Déclencheur</th>
                    <th className="px-2 py-1">Destinations</th>
                    <th className="px-2 py-1">Formats</th>
                    <th className="px-2 py-1">Lignes</th>
                    <th className="px-2 py-1">Statut</th>
                    <th className="px-2 py-1">Erreur</th>
                  </tr>
                </thead>
                <tbody>
                  {(runs as BackupRunRow[]).map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="px-2 py-1 whitespace-nowrap">
                        {new Date(r.started_at).toLocaleString("fr-FR")}
                      </td>
                      <td className="px-2 py-1">{r.trigger}</td>
                      <td className="px-2 py-1">{r.destinations?.join(", ") || "—"}</td>
                      <td className="px-2 py-1">{r.formats?.join(", ") || "—"}</td>
                      <td className="px-2 py-1">{r.total_rows ?? "—"}</td>
                      <td className="px-2 py-1">{statusBadge(r.status)}</td>
                      <td className="px-2 py-1 max-w-[280px] truncate" title={r.error ?? ""}>
                        {r.error ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Aucune exécution.</p>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Diagnostic du planificateur (cron)</h3>
          {ticks?.length ? (
            <>
              <p className="text-xs text-muted-foreground">
                Dernier appel reçu :{" "}
                <strong>{new Date(ticks[0].triggered_at).toLocaleString("fr-FR")}</strong>
              </p>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-left">
                    <tr>
                      <th className="px-2 py-1">Quand</th>
                      <th className="px-2 py-1">Statut</th>
                      <th className="px-2 py-1">Détail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ticks.map((l) => (
                      <tr key={l.id} className="border-t">
                        <td className="px-2 py-1 whitespace-nowrap">
                          {new Date(l.triggered_at).toLocaleString("fr-FR")}
                        </td>
                        <td className="px-2 py-1">{statusBadge(l.status)}</td>
                        <td className="px-2 py-1">{l.message ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Aucun appel du planificateur reçu. La tâche pg_cron{" "}
              <code>backup-tick</code> n'est pas active ou n'atteint pas le site : c'est
              la cause d'une sauvegarde automatique qui s'arrête.
            </p>
          )}
        </section>

      </CardContent>
    </Card>
  );
}
