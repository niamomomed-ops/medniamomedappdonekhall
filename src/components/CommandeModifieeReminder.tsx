import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, PencilLine } from "lucide-react";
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
import { useAuth } from "@/lib/auth";
import { playNotificationSound } from "@/lib/notification-sound";
import { useReminderSlot } from "@/lib/reminder-slot";

const POLL_MS = 60_000;
const SNOOZE_MS = 5 * 60 * 1000;
const SNOOZE_PREFIX = "cmd-modif-reminder-snooze-v2";
const DISMISS_PREFIX = "cmd-modif-reminder-dismissed-v2";

function fmtDate(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `le ${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

/**
 * Rappel affiché à l'admin et à l'agent de montage lorsque les informations
 * d'une commande ont été modifiées (détails comme dans l'historique).
 */
export function CommandeModifieeReminder() {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const fetchList = useServerFn(listNotifications);
  const doRead = useServerFn(markNotificationRead);
  const slot = useReminderSlot();

  // Clés locales scopées au compte : « lu » / « ne plus me rappeler » d'un
  // utilisateur ne doit jamais masquer le rappel pour l'autre rôle.
  const uid = user?.id ?? "anon";
  const SNOOZE_KEY = `${SNOOZE_PREFIX}:${uid}`;
  const DISMISS_KEY = `${DISMISS_PREFIX}:${uid}`;

  const enabled = Boolean(user) && (role === "admin" || role === "agent_montage");
  const { data } = useQuery<NotificationRow[]>({
    queryKey: ["notifications"],
    queryFn: () => fetchList(),
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    staleTime: 15_000,
  });

  const [current, setCurrent] = useState<NotificationRow | null>(null);
  const [tick, setTick] = useState(0);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  // Changement de compte (switch admin/agent) : on repart d'un état propre.
  useEffect(() => {
    setDismissed(new Set());
    setCurrent(null);
    setTick((n) => n + 1);
  }, [uid]);

  const due = useMemo<NotificationRow[]>(() => {
    if (!enabled) return [];
    const now = Date.now();
    const snooze = readReminderMap(SNOOZE_KEY);
    const closed = readReminderMap(DISMISS_KEY);
    return ((data ?? []) as NotificationRow[]).filter((n) => {
      if (n.type !== "commande_modifiee") return false;
      if (n.read) return false;
      if (dismissed.has(n.id)) return false;
      if (closed[n.id]) return false;
      if (snooze[n.id] && snooze[n.id] > now) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, enabled, tick, dismissed, SNOOZE_KEY, DISMISS_KEY]);

  useEffect(() => {
    if (current) return;
    const next = due[0];
    if (!next) return;
    if (!slot.acquire(`cmd-modif:${next.id}`)) return;
    setCurrent(next);
    try {
      playNotificationSound("alarm");
    } catch {}
  }, [due, current, slot]);

  if (!current) return null;

  const lines = (current.message ?? "").split("\n").filter(Boolean);
  const headline = lines[0] ?? "";
  const details = lines.slice(1);
  const when = fmtDate(current.created_at);

  const snooze = () => {
    const m = readReminderMap(SNOOZE_KEY);
    m[current.id] = Date.now() + SNOOZE_MS;
    writeReminderMap(SNOOZE_KEY, m);
    slot.release(`cmd-modif:${current.id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };

  const dismiss = async () => {
    const id = current.id;
    const closed = readReminderMap(DISMISS_KEY);
    closed[id] = Date.now();
    writeReminderMap(DISMISS_KEY, closed);
    setDismissed((prev) => new Set(prev).add(id));
    try {
      await doRead({ data: { id } });
    } catch {}
    qc.invalidateQueries({ queryKey: ["notifications"] });
    slot.release(`cmd-modif:${id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };

  return (
    <ReminderShell
      open
      onOpenChange={() => {}}
      onClose={() => void dismiss()}
      variant="amber"
      icon={<PencilLine className="h-5 w-5" />}
      titleFr="Informations de commande modifiées"
      titleAr="معلومات الكوموند تبدلات"
      descFr={headline}
      descAr="شي معلومات ديال الكوموند تبدلات، شوف التفاصيل."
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
        {when && (
          <div className="text-xs font-semibold text-muted-foreground">
            Modifiée {when}
          </div>
        )}
        {details.length > 0 && (
          <ul className="max-h-60 space-y-1 overflow-y-auto rounded-md border border-border bg-muted/40 p-2 text-sm">
            {details.map((d, i) => (
              <li key={i} className="break-words font-medium">
                {d}
              </li>
            ))}
          </ul>
        )}
      </div>
    </ReminderShell>
  );
}
