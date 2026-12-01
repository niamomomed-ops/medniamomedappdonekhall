import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Trash2, ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ReminderShell } from "@/components/ReminderShell";
import { listCommandes } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";
import { playNotificationSound } from "@/lib/notification-sound";
import { useReminderSlot } from "@/lib/reminder-slot";
import { useSharedDismissals } from "@/lib/reminder-dismissals";

const POLL_MS = 60_000;
const DISMISS_KEY = "deleted-reminder-dismissed-v1";
/** On ne rappelle que les suppressions récentes (7 jours). */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type Row = {
  id: string;
  numero_commande: string | null;
  montant: number | string | null;
  created_at: string;
  deleted_at?: string | null;
  deleted_by_name?: string | null;
  deletion_reason?: string | null;
  clients?: { nom_complet?: string | null } | null;
};

export function DeletedCommandeReminderModal() {
  const { user, role } = useAuth();
  const fetchCommandes = useServerFn(listCommandes);
  const slot = useReminderSlot();

  const enabled = Boolean(user) && role === "admin";
  const { data } = useQuery<Row[]>({
    queryKey: ["commandes-list"],
    queryFn: () => fetchCommandes() as any,
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    staleTime: 30_000,
  });

  const shared = useSharedDismissals("deleted", DISMISS_KEY, enabled);
  const [current, setCurrent] = useState<Row | null>(null);
  const [tick, setTick] = useState(0);

  const due = useMemo<Row[]>(() => {
    if (!enabled || !shared.ready) return [];
    const now = Date.now();
    return (data ?? []).filter((c) => {
      if (!c?.id || !c.deleted_at) return false;
      const deletedAt = new Date(c.deleted_at).getTime();
      if (!Number.isFinite(deletedAt) || now - deletedAt > MAX_AGE_MS)
        return false;
      if (shared.isDismissed(c.id)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, enabled, tick, shared.ready, shared.isDismissed]);

  useEffect(() => {
    if (current) return;
    const next = due[0];
    if (!next) return;
    if (!slot.acquire(`deleted:${next.id}`)) return;
    setCurrent(next);
    try {
      playNotificationSound("alarm");
    } catch {}
  }, [due, current, slot]);

  if (!current) return null;

  const close = () => {
    slot.release(`deleted:${current.id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };
  const dismiss = () => {
    void shared.dismiss(current.id);
    close();
  };

  return (
    <ReminderShell
      open
      onOpenChange={() => {}}
      onClose={dismiss}
      variant="red"
      icon={<Trash2 className="h-5 w-5" />}
      titleFr="Commande supprimée"
      titleAr="تم حذف طلبية"
      descFr="Une commande a été supprimée. Merci de vérifier."
      descAr="تما حذف كوموند. عافاك تأكد."
      onDismiss={dismiss}
      extraActions={
        <Button asChild variant="default" size="sm">
          <Link
            to="/dashboard/commandes/$id"
            params={{ id: current.id }}
            onClick={dismiss}
          >
            <ExternalLink className="mr-1.5 h-4 w-4" />
            Ouvrir la commande
          </Link>
        </Button>
      }
    >
      <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
        <div>
          <span className="font-medium">Commande : </span>
          {current.numero_commande ?? "—"}
        </div>
        {current.clients?.nom_complet && (
          <div>
            <span className="font-medium">Client : </span>
            {current.clients.nom_complet}
          </div>
        )}
        {current.deleted_by_name && (
          <div>
            <span className="font-medium">Supprimée par : </span>
            {current.deleted_by_name}
          </div>
        )}
        {current.deletion_reason && (
          <div>
            <span className="font-medium">Raison : </span>
            {current.deletion_reason}
          </div>
        )}
        <div>
          <span className="font-medium">Montant : </span>
          {Number(current.montant ?? 0).toFixed(2)} DH
        </div>
        <div>
          <span className="font-medium">Supprimée le : </span>
          {new Date(current.deleted_at as string).toLocaleString("fr-FR", {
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
