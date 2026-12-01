import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  ReminderShell,
  readReminderMap,
  writeReminderMap,
} from "@/components/ReminderShell";
import {
  listNotifications,
  markNotificationRead,
  type NotificationRow,
} from "@/lib/notifications.functions";
import { listCommandes } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";
import { playNotificationSound } from "@/lib/notification-sound";
import { useReminderSlot } from "@/lib/reminder-slot";

const POLL_MS = 60_000;
const SNOOZE_MS = 5 * 60 * 1000;
const SNOOZE_KEY = "notif-reminder-snooze-v1";
const DISMISS_KEY = "notif-reminder-dismissed-v1";

type Kind = "reclamation" | "casse" | "finalise" | "lentilles";

const TEXTS: Record<
  Kind,
  { fr: string; ar: string; descFr: string; descAr: string; variant: "red" | "yellow" }
> = {
  reclamation: {
    fr: "Réclamation en cours",
    ar: "شكاية جارية",
    descFr: "L'agent de montage a signalé une réclamation. Merci de la traiter.",
    descAr: "عامل التركيب سجّل شكاية. عافاك عالج القضية.",
    variant: "red",
  },
  casse: {
    fr: "Casse montage signalée",
    ar: "كسر فالتركيب",
    descFr: "L'agent de montage a signalé une casse. Merci de la traiter.",
    descAr: "عامل التركيب سجّل كسر. عافاك عالج القضية.",
    variant: "red",
  },
  finalise: {
    fr: "Commande finalisée",
    ar: "الكوموند تسالات",
    descFr: "Une commande vient d'être finalisée par l'agent de montage.",
    descAr: "كوموند تسالات من طرف عامل التركيب.",
    variant: "yellow",
  },
  lentilles: {
    fr: "Lentilles reçues",
    ar: "العدسات توصلو",
    descFr: "L'agent de montage a marqué les lentilles comme reçues.",
    descAr: "عامل التركيب سجّل أن العدسات توصلو.",
    variant: "yellow",
  },
};

function classify(n: NotificationRow): Kind | null {
  if (n.type === "casse_montage") return "casse";
  if (n.type === "reclamation_en_cours") return "reclamation";
  if (n.type === "transition" && /Lentilles re/i.test(n.message ?? "")) return "lentilles";
  if (n.type === "transition" && /Finalis/i.test(n.message ?? "")) return "finalise";
  return null;
}

export function NotificationReminders() {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const fetchList = useServerFn(listNotifications);
  const fetchCommandes = useServerFn(listCommandes);
  const doRead = useServerFn(markNotificationRead);
  const slot = useReminderSlot();

  const enabled = Boolean(user) && (role === "agent_vente");
  const { data } = useQuery<NotificationRow[]>({
    queryKey: ["notifications"],
    queryFn: () => fetchList(),
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    staleTime: 15_000,
  });

  // Defensive ownership guard: for an agent de vente, only surface popups
  // for commandes they actually own. listCommandes is already scoped to
  // their own commandes server-side (vente-only), so intersection is enough.
  const { data: myCommandes } = useQuery({
    queryKey: ["commandes-list"],
    queryFn: () => fetchCommandes(),
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    staleTime: 15_000,
  });
  const myCmdIds = useMemo<Set<string>>(() => {
    const s = new Set<string>();
    for (const c of ((myCommandes as any[] | undefined) ?? [])) {
      if (!c?.id) continue;
      // Ownership strict : seule une commande créée par cet agent compte.
      if (!user?.id || c.created_by !== user.id) continue;
      s.add(c.id);
    }
    return s;
  }, [myCommandes, user?.id]);
  // Map commande_id → état casse / réclamation courant — utilisé pour
  // auto-masquer les popups "casse" / "réclamation" quand la commande a déjà
  // été traitée (verre recommandé au fournisseur, réclamation résolue…).
  const cmdStateById = useMemo<Map<string, { casseActive: boolean; reclamationActive: boolean; livree: boolean }>>(() => {
    const m = new Map<string, { casseActive: boolean; reclamationActive: boolean; livree: boolean }>();
    for (const c of ((myCommandes as any[] | undefined) ?? [])) {
      if (!c?.id) continue;
      m.set(c.id, {
        casseActive: Boolean(c.casse_at) && !c.casse_resolved_at,
        reclamationActive: Boolean(c.reclamation_detail) && !c.reclamation_resolved_at,
        livree: String(c.status) === "livree" || Boolean(c.deleted_at),
      });
    }
    return m;
  }, [myCommandes]);


  const [current, setCurrent] = useState<NotificationRow | null>(null);
  const [tick, setTick] = useState(0);
  // IDs dismissed locally in this session — filter them out immediately so
  // the popup doesn't re-appear between dismiss() and the next refetch.
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  const due = useMemo<NotificationRow[]>(() => {
    if (!enabled) return [];
    const now = Date.now();
    const snooze = readReminderMap(SNOOZE_KEY);
    const closed = readReminderMap(DISMISS_KEY);
    return ((data ?? []) as NotificationRow[]).filter((n) => {
      if (n.read) return false;
      if (dismissed.has(n.id)) return false;
      const kind = classify(n);
      if (!kind) return false;
      // Fermé une fois = ne plus jamais réafficher (même pour un doublon
      // ultérieur de la même commande + même type).
      if (closed[n.id]) return false;
      // Fermeture par commande : ne masque que les notifications antérieures
      // à la fermeture — une NOUVELLE casse / réclamation déclarée ensuite
      // sur la même commande doit réapparaître.
      if (n.commande_id) {
        const closedAt = closed[`${kind}:${n.commande_id}`];
        const createdAt = Date.parse(n.created_at);
        if (closedAt && (!Number.isFinite(createdAt) || createdAt <= closedAt)) return false;
      }
      if (snooze[n.id] && snooze[n.id] > now) return false;

      // Agent de vente : uniquement pour les commandes qui lui appartiennent
      if (kind === "casse" || kind === "reclamation" || kind === "finalise" || kind === "lentilles") {
        if (!n.commande_id || !myCmdIds.has(n.commande_id)) return false;
      }
      // Commande déjà livrée (ou supprimée) → plus aucun rappel utile.
      if (n.commande_id) {
        const st = cmdStateById.get(n.commande_id);
        if (st?.livree) return false;
      }

      // Auto-skip stale casse / reclamation popups when the commande has
      // déjà été traitée (verre recommandé → casse_resolved_at, réclamation
      // résolue → reclamation_resolved_at).
      if (kind === "casse" && n.commande_id) {
        const st = cmdStateById.get(n.commande_id);
        if (st && !st.casseActive) return false;
      }
      if (kind === "reclamation" && n.commande_id) {
        const st = cmdStateById.get(n.commande_id);
        if (st && !st.reclamationActive) return false;
      }
      return true;
    });
    // tick forces re-eval when snooze changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, enabled, tick, dismissed, myCmdIds, cmdStateById]);


  useEffect(() => {
    if (current) return;
    const next = due[0];
    if (!next) return;
    if (!slot.acquire(`notif:${next.id}`)) return;
    setCurrent(next);
    try {
      playNotificationSound("alarm");
    } catch {}
  }, [due, current, slot]);

  if (!current) return null;
  const kind = classify(current)!;
  const t = TEXTS[kind];

  const snooze = () => {
    const m = readReminderMap(SNOOZE_KEY);
    m[current.id] = Date.now() + SNOOZE_MS;
    writeReminderMap(SNOOZE_KEY, m);
    slot.release(`notif:${current.id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };
  const dismiss = async () => {
    const id = current.id;
    // Marque lue TOUTE la série de notifications identiques (même commande +
    // même type) : sinon un doublon non lu réouvre le popup aussitôt.
    const siblings = ((data ?? []) as NotificationRow[])
      .filter(
        (n) =>
          n.id === id ||
          (!n.read &&
            classify(n) === kind &&
            Boolean(n.commande_id) &&
            n.commande_id === current.commande_id),
      )
      .map((n) => n.id);
    const ids = Array.from(new Set([id, ...siblings]));
    // Persiste la fermeture : fermer = marquer lu = ne plus jamais rappeler.
    const closed = readReminderMap(DISMISS_KEY);
    const now = Date.now();
    for (const i of ids) closed[i] = now;
    if (current.commande_id) closed[`${kind}:${current.commande_id}`] = now;
    writeReminderMap(DISMISS_KEY, closed);
    setDismissed((prev) => {
      const next = new Set(prev);
      for (const i of ids) next.add(i);
      return next;
    });
    for (const i of ids) {
      try {
        await doRead({ data: { id: i } });
      } catch {}
    }
    qc.invalidateQueries({ queryKey: ["notifications"] });
    slot.release(`notif:${id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };


  return (
    <ReminderShell
      open
      onOpenChange={() => {}}
      // Fermer (X / Échap / clic extérieur) = marquer comme lue.
      onClose={() => void dismiss()}


      variant={t.variant}
      icon={
        kind === "finalise" || kind === "lentilles" ? (
          <CheckCircle2 className="h-5 w-5" />
        ) : (
          <AlertTriangle className="h-5 w-5" />
        )
      }
      titleFr={t.fr}
      titleAr={t.ar}
      descFr={t.descFr}
      descAr={t.descAr}
      onSnooze={snooze}
      onDismiss={dismiss}
      dismissLabel="Marquer comme lue"
      extraActions={
        current.commande_id ? (
          <Button asChild variant="default" size="sm">
            <Link
              to="/dashboard/commandes/$id"
              params={{ id: current.commande_id }}
              onClick={() => {
                setCurrent(null);
                setTick((n) => n + 1);
              }}
            >
              <ExternalLink className="mr-1.5 h-4 w-4" />
              Ouvrir la commande
            </Link>
          </Button>
        ) : null
      }
    >
      <div className="space-y-2">
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          {current.message}
        </div>
        <div className="text-xs text-muted-foreground">
          {kind === "casse" && "Casse déclarée"}
          {kind === "reclamation" && "Réclamation déclarée"}
          {kind === "finalise" && "Finalisée"}
          {kind === "lentilles" && "Lentilles reçues"}
          {" le "}
          {new Date(current.created_at).toLocaleString("fr-FR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    </ReminderShell>
  );
}
