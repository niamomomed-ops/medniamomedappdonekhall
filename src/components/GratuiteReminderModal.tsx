import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Gift, ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ReminderShell } from "@/components/ReminderShell";
import { listCommandes } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";
import { playNotificationSound } from "@/lib/notification-sound";
import { useReminderSlot } from "@/lib/reminder-slot";
import { useSharedDismissals } from "@/lib/reminder-dismissals";

const POLL_MS = 60_000;
const DISMISS_KEY = "gratuite-reminder-dismissed-v1";
/** On ne rappelle que les commandes gratuites récentes (7 jours). */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type Row = {
  id: string;
  numero_commande: string | null;
  montant: number | string | null;
  created_at: string;
  deleted_at?: string | null;
  created_by_name?: string | null;
  clients?: { nom_complet?: string | null } | null;
};

export function GratuiteReminderModal() {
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

  const shared = useSharedDismissals("gratuite", DISMISS_KEY, enabled);
  const [current, setCurrent] = useState<Row | null>(null);
  const [tick, setTick] = useState(0);

  const due = useMemo<Row[]>(() => {
    if (!enabled || !shared.ready) return [];
    const now = Date.now();
    return (data ?? []).filter((c) => {
      if (!c?.id || c.deleted_at) return false;
      if (Number(c.montant ?? 0) !== 0) return false;
      const created = new Date(c.created_at).getTime();
      if (!Number.isFinite(created) || now - created > MAX_AGE_MS) return false;
      if (shared.isDismissed(c.id)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, enabled, tick, shared.ready, shared.isDismissed]);

  useEffect(() => {
    if (current) return;
    const next = due[0];
    if (!next) return;
    if (!slot.acquire(`gratuite:${next.id}`)) return;
    setCurrent(next);
    try {
      playNotificationSound("alarm");
    } catch {}
  }, [due, current, slot]);

  if (!current) return null;

  const close = () => {
    slot.release(`gratuite:${current.id}`);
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
      variant="amber"
      icon={<Gift className="h-5 w-5" />}
      titleFr="Commande gratuite créée"
      titleAr="تم إنشاء طلبية مجانية"
      descFr="Une commande a été enregistrée avec un montant de 0 DH. Merci de vérifier."
      descAr="تسجلات كوموند بمبلغ 0 درهم. عافاك تأكد."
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
        {current.created_by_name && (
          <div>
            <span className="font-medium">Agent : </span>
            {current.created_by_name}
          </div>
        )}
        <div>
          <span className="font-medium">Montant : </span>0,00 DH
        </div>
        <div>
          <span className="font-medium">Créée le : </span>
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
