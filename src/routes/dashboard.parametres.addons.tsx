import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Trash2, ScrollText, Send } from "lucide-react";
import { testFinaliseWhatsappWebhook } from "@/lib/whatsapp-auto.functions";
import { PasswordGate } from "@/components/PasswordGate";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateField } from "@/components/ui/date-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ADDON_DEFS,
  listAddons,
  setAddonEnabled,
  setAddonConfig,
  type AddonKey,
} from "@/lib/addons.functions";
import {
  listAddonSchedules,
  upsertAddonSchedule,
  deleteAddonSchedule,
  listAddonScheduleLogs,
  clearAddonScheduleLogs,
  type AddonSchedule,
  type AddonScheduleKind,
  type AddonIntervalUnit,
} from "@/lib/addon-schedules.functions";

export const Route = createFileRoute("/dashboard/parametres/addons")({
  component: AddonsPage,
});

function AddonsPage() {
  return (
    <PasswordGate title="Addons">
      <div className="space-y-6">
        <AddonsList />
        <AddonScheduleLogsCard />
      </div>
    </PasswordGate>
  );
}

function AddonsList() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ["addons"],
    queryFn: listAddons,
  });
  const { data: schedules = [] } = useQuery({
    queryKey: ["addon-schedules"],
    queryFn: listAddonSchedules,
  });

  const mut = useMutation({
    mutationFn: ({ key, enabled }: { key: AddonKey; enabled: boolean }) =>
      setAddonEnabled(key, enabled),
    onSuccess: () => {
      toast.success("Addon mis à jour");
      qc.invalidateQueries({ queryKey: ["addons"] });
      qc.invalidateQueries({ queryKey: ["addon"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      {isLoading && <div className="text-sm text-muted-foreground">Chargement…</div>}
      {ADDON_DEFS.map((def) => {
        const current = data.find((a) => a.addon_key === def.key);
        const enabled = current?.enabled ?? false;
        const schedule =
          (schedules as AddonSchedule[]).find((s) => s.addon_key === def.key) ?? null;
        return (
          <div key={def.key} className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="font-semibold">{def.name}</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {def.description}
                </div>
              </div>
              <Switch
                checked={enabled}
                disabled={mut.isPending}
                onCheckedChange={(v) => mut.mutate({ key: def.key, enabled: v })}
              />
            </div>

            {def.key === "mode_gele" && <ModeGeleScheduler schedule={schedule} />}
            {def.key === "auto_ouverture_caisse" && (
              <AutoOpenHourSetting
                config={(current?.config ?? null) as Record<string, unknown> | null}
              />
            )}
            {def.key === "whatsapp_finalise_auto" && enabled && (
              <WhatsappFinaliseSetting
                config={(current?.config ?? null) as Record<string, unknown> | null}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function AutoOpenHourSetting({
  config,
}: {
  config: Record<string, unknown> | null;
}) {
  const qc = useQueryClient();
  const hh = Number(config?.["open_hour"]);
  const mm = Number(config?.["open_minute"]);
  const initial = `${String(Number.isFinite(hh) ? hh : 10).padStart(2, "0")}:${String(
    Number.isFinite(mm) ? mm : 0,
  ).padStart(2, "0")}`;
  const [time, setTime] = useState(initial);
  // Resynchroniser l'affichage quand la valeur enregistrée change (après save/refetch)
  useEffect(() => {
    setTime(initial);
  }, [initial]);

  const save = useMutation({
    mutationFn: () => {
      const [h, m] = time.split(":").map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(m)) {
        throw new Error("Heure invalide");
      }
      return setAddonConfig("auto_ouverture_caisse", {
        open_hour: h,
        open_minute: m,
      });
    },
    onSuccess: () => {
      toast.success("Heure d'ouverture enregistrée");
      qc.invalidateQueries({ queryKey: ["addons"] });
      qc.invalidateQueries({ queryKey: ["addon"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-4 space-y-2 rounded-md border bg-muted/30 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <CalendarClock className="h-4 w-4" />
        Heure d'ouverture automatique
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Heure (Maroc, UTC+00)</Label>
          <Input
            type="time"
            className="w-36"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          onClick={() => save.mutate()}
          disabled={save.isPending || time === initial}
        >
          Enregistrer
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Les caisses des agents de vente s'ouvrent à partir de cette heure (du lundi
        au samedi), heure du Maroc (UTC+00). Une seule caisse par agent et par
        journée (00:00 → 23:59).
      </p>
    </div>
  );
}

function WhatsappFinaliseSetting({
  config,
}: {
  config: Record<string, unknown> | null;
}) {
  const qc = useQueryClient();
  const initial = String(config?.["webhook_url"] ?? "");
  const [url, setUrl] = useState(initial);
  useEffect(() => {
    setUrl(initial);
  }, [initial]);

  const save = useMutation({
    mutationFn: () => {
      const v = url.trim();
      if (v && !/^https?:\/\//i.test(v)) {
        throw new Error("L'URL doit commencer par https://");
      }
      return setAddonConfig("whatsapp_finalise_auto", { webhook_url: v });
    },
    onSuccess: () => {
      toast.success("Webhook enregistré");
      qc.invalidateQueries({ queryKey: ["addons"] });
      qc.invalidateQueries({ queryKey: ["addon"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [testPhone, setTestPhone] = useState("212718938579");

  const test = useMutation({
    mutationFn: () =>
      testFinaliseWhatsappWebhook({
        data: { test_phone: testPhone.trim() || undefined },
      }),
    onSuccess: () => toast.success("Test envoyé au webhook"),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-4 space-y-2 rounded-md border bg-muted/30 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Send className="h-4 w-4" />
        Webhook Make.com
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1 space-y-1">
          <Label className="text-xs">URL du webhook</Label>
          <Input
            type="url"
            placeholder="https://hook.eu1.make.com/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          onClick={() => save.mutate()}
          disabled={save.isPending || url === initial}
        >
          Enregistrer
        </Button>
        <div className="w-44 space-y-1">
          <Label className="text-xs">N° de test (WhatsApp)</Label>
          <Input
            type="tel"
            placeholder="2126…"
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => test.mutate()}
          disabled={test.isPending || !initial}
        >
          Envoyer un test
        </Button>
      </div>
      {!initial && (
        <p className="text-xs font-medium text-destructive">
          Aucune URL enregistrée : aucun message ne sera envoyé.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        À chaque commande finalisée, OptiGestion envoie au webhook le numéro de
        commande, le nom et le téléphone du client, ainsi que le message WhatsApp
        à transmettre.
      </p>
    </div>
  );
}

function formatSchedule(s: AddonSchedule): string {
  if (s.kind === "monthly_first") return "Chaque 1er du mois à 00:00 (Casablanca)";
  if (s.kind === "weekly_monday") return "Chaque lundi à 00:00 (Casablanca)";
  if (s.kind === "specific" && s.scheduled_at) {
    return `Le ${new Date(s.scheduled_at).toLocaleString("fr-FR")}`;
  }
  if (s.kind === "interval" && s.interval_value && s.interval_unit) {
    const unitLabel: Record<AddonIntervalUnit, string> = {
      minutes: "minute(s)",
      hours: "heure(s)",
      days: "jour(s)",
      weeks: "semaine(s)",
    };
    return `Tous les ${s.interval_value} ${unitLabel[s.interval_unit as AddonIntervalUnit]}`;
  }
  return "—";
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ModeGeleScheduler({ schedule }: { schedule: AddonSchedule | null }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<AddonScheduleKind>(
    schedule?.kind ?? "monthly_first",
  );

  // Séparer date + heure pour utiliser le DatePicker de l'app
  const initialDate = schedule?.scheduled_at
    ? new Date(schedule.scheduled_at)
    : null;
  const [dateStr, setDateStr] = useState<string>(
    initialDate
      ? `${initialDate.getFullYear()}-${String(initialDate.getMonth() + 1).padStart(2, "0")}-${String(initialDate.getDate()).padStart(2, "0")}`
      : "",
  );
  const [timeStr, setTimeStr] = useState<string>(
    initialDate
      ? `${String(initialDate.getHours()).padStart(2, "0")}:${String(initialDate.getMinutes()).padStart(2, "0")}`
      : "09:00",
  );
  const [intervalValue, setIntervalValue] = useState<number>(
    schedule?.interval_value ?? 1,
  );
  const [intervalUnit, setIntervalUnit] = useState<AddonIntervalUnit>(
    (schedule?.interval_unit as AddonIntervalUnit) ?? "days",
  );

  const saveMut = useMutation({
    mutationFn: () => {
      let scheduled_at: string | null = null;
      if (kind === "specific") {
        if (!dateStr || !timeStr) throw new Error("Date et heure requises");
        const [y, m, d] = dateStr.split("-").map(Number);
        const [hh, mm] = timeStr.split(":").map(Number);
        const local = new Date(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0);
        if (local.getTime() <= Date.now()) {
          throw new Error("La date planifiée doit être dans le futur");
        }
        scheduled_at = local.toISOString();
      }
      return upsertAddonSchedule({
        data: {
          addon_key: "mode_gele",
          kind,
          scheduled_at,
          interval_value: kind === "interval" ? intervalValue : null,
          interval_unit: kind === "interval" ? intervalUnit : null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Planification enregistrée");
      qc.invalidateQueries({ queryKey: ["addon-schedules"] });
      setEditing(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: () => deleteAddonSchedule({ data: { addon_key: "mode_gele" } }),
    onSuccess: () => {
      toast.success("Planification supprimée");
      qc.invalidateQueries({ queryKey: ["addon-schedules"] });
      setEditing(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-4 space-y-3 rounded-md border bg-muted/30 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <CalendarClock className="h-4 w-4" />
        Activation planifiée
      </div>

      {schedule && !editing && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 text-sm">{formatSchedule(schedule)}</div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setKind(schedule.kind);
              const dt = schedule.scheduled_at ? new Date(schedule.scheduled_at) : null;
              if (dt) {
                setDateStr(
                  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`,
                );
                setTimeStr(
                  `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`,
                );
              }
              if (schedule.interval_value) setIntervalValue(schedule.interval_value);
              if (schedule.interval_unit)
                setIntervalUnit(schedule.interval_unit as AddonIntervalUnit);
              setEditing(true);
            }}
          >
            Modifier
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-red-600"
            onClick={() => delMut.mutate()}
            disabled={delMut.isPending}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Supprimer
          </Button>
        </div>
      )}

      {!schedule && !editing && (
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          Ajouter une planification
        </Button>
      )}

      {editing && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mode-gele-kind"
                checked={kind === "monthly_first"}
                onChange={() => setKind("monthly_first")}
              />
              Chaque 1er du mois à minuit (Casablanca)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mode-gele-kind"
                checked={kind === "weekly_monday"}
                onChange={() => setKind("weekly_monday")}
              />
              Chaque lundi à minuit (Casablanca)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mode-gele-kind"
                checked={kind === "specific"}
                onChange={() => setKind("specific")}
              />
              Date et heure spécifiques
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="mode-gele-kind"
                checked={kind === "interval"}
                onChange={() => setKind("interval")}
              />
              Tous les X (minutes / heures / jours / semaines)
            </label>
          </div>

          {kind === "specific" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <DateField
                  value={dateStr}
                  onChange={setDateStr}
                  min={todayIso()}
                  allowClear={false}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Heure</Label>
                <Input
                  type="time"
                  value={timeStr}
                  onChange={(e) => setTimeStr(e.target.value)}
                />
              </div>
            </div>
          )}

          {kind === "interval" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]">
              <div className="space-y-1">
                <Label className="text-xs">Tous les</Label>
                <Input
                  type="number"
                  min={1}
                  value={intervalValue}
                  onChange={(e) =>
                    setIntervalValue(Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Unité</Label>
                <Select
                  value={intervalUnit}
                  onValueChange={(v) => setIntervalUnit(v as AddonIntervalUnit)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minutes">minutes</SelectItem>
                    <SelectItem value="hours">heures</SelectItem>
                    <SelectItem value="days">jours</SelectItem>
                    <SelectItem value="weeks">semaines</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => saveMut.mutate()}
              disabled={
                saveMut.isPending ||
                (kind === "specific" && (!dateStr || !timeStr)) ||
                (kind === "interval" && (!intervalValue || intervalValue < 1))
              }
            >
              Enregistrer
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
              Annuler
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Les planifications s'exécutent en heure Maroc (UTC+00). L'exécution
            est automatique côté serveur (pg_cron toutes les 5 minutes), même si
            aucun utilisateur n'est connecté. Les dates passées ne sont pas
            autorisées.
          </p>
        </div>
      )}
    </div>
  );
}

function AddonScheduleLogsCard() {
  const qc = useQueryClient();
  const { data = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ["addon-schedule-logs"],
    queryFn: listAddonScheduleLogs,
    refetchInterval: 30_000,
  });
  const clearMut = useMutation({
    mutationFn: () => clearAddonScheduleLogs(),
    onSuccess: () => {
      toast.success("Logs supprimés");
      qc.invalidateQueries({ queryKey: ["addon-schedule-logs"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erreur"),
  });

  const statusColor = (s: string) => {
    if (s === "success") return "text-emerald-600";
    if (s === "error") return "text-red-600";
    if (s === "skipped") return "text-muted-foreground";
    return "text-blue-600";
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold">
          <ScrollText className="h-4 w-4" />
          Journal des tâches planifiées
          <span className="text-xs font-normal text-muted-foreground">
            (50 dernières)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            Actualiser
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={() => {
              if (confirm("Supprimer tous les logs ?")) clearMut.mutate();
            }}
            disabled={clearMut.isPending || data.length === 0}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" />
            Supprimer logs
          </Button>
        </div>
      </div>
      {isLoading && (
        <div className="text-sm text-muted-foreground">Chargement…</div>
      )}
      {!isLoading && data.length === 0 && (
        <div className="text-sm text-muted-foreground">
          Aucun log pour l'instant. Les webhooks sont appelés toutes les 5 minutes
          par pg_cron.
        </div>
      )}
      {data.length > 0 && (
        <div className="max-h-96 overflow-auto rounded border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted">
              <tr className="text-left">
                <th className="px-2 py-1.5">Heure</th>
                <th className="px-2 py-1.5">Job</th>
                <th className="px-2 py-1.5">Statut</th>
                <th className="px-2 py-1.5">Message</th>
              </tr>
            </thead>
            <tbody>
              {data.map((log) => (
                <tr key={log.id} className="border-t align-top">
                  <td className="whitespace-nowrap px-2 py-1.5">
                    {new Date(log.triggered_at).toLocaleString("fr-FR")}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono">
                    {log.job_name}
                  </td>
                  <td className={`px-2 py-1.5 font-semibold ${statusColor(log.status)}`}>
                    {log.status}
                  </td>
                  <td className="px-2 py-1.5 font-mono text-[11px] leading-tight">
                    {log.message}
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
