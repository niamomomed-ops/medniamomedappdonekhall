import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { PackageCheck, BellOff, Clock, MessageCircle, Copy } from "lucide-react";
import { CommanderFournisseurDialog } from "@/components/CommanderFournisseurDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { playNotificationSound } from "@/lib/notification-sound";
import {
  listDueFournisseurReminders,
  snoozeFournisseurReminder,
  dismissFournisseurReminder,
  type DueFournisseurReminder,
} from "@/lib/fournisseur-reminders.functions";
import { changeCommandeStatus } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";
import { useReminderSlot } from "@/lib/reminder-slot";
import { toast } from "sonner";

const POLL_MS = 60_000;

export function FournisseurReminderModal() {
  const { user, role } = useAuth();
  const t = useT();
  const qc = useQueryClient();
  const fetchList = useServerFn(listDueFournisseurReminders);
  const doSnooze = useServerFn(snoozeFournisseurReminder);
  const doDismiss = useServerFn(dismissFournisseurReminder);
  const doChange = useServerFn(changeCommandeStatus);
  const slot = useReminderSlot();

  const [current, setCurrent] = useState<DueFournisseurReminder | null>(null);
  const [lastPlayedFor, setLastPlayedFor] = useState<string | null>(null);
  const [fournisseurAction, setFournisseurAction] = useState<
    { id: string; mode: "whatsapp" | "copy" } | null
  >(null);
  const handledRef = useRef<Set<string>>(new Set());

  const enabled = Boolean(user) && (role === "agent_vente");
  const { data } = useQuery<DueFournisseurReminder[]>({
    queryKey: ["fournisseur-reminders", "due"],
    queryFn: () => fetchList(),
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    refetchOnWindowFocus: enabled,
    staleTime: 15_000,
  });

  useEffect(() => {
    // Nettoie les ids qui ne sont plus dans la liste (refetch terminé).
    const ids = new Set((data ?? []).map((r) => r.id));
    for (const id of Array.from(handledRef.current)) {
      if (!ids.has(id)) handledRef.current.delete(id);
    }
    if (current) return; // already showing one
    const first = (data ?? []).find((r) => !handledRef.current.has(r.id));
    if (!first) return;
    // Global single-slot lock: don't open if another reminder modal is showing.
    if (!slot.acquire(`fournisseur:${first.id}`)) return;
    setCurrent(first);
    if (lastPlayedFor !== first.id) {
      try {
        playNotificationSound("alarm");
      } catch {}
      setLastPlayedFor(first.id);
    }
  }, [data, current, lastPlayedFor]);

  const closeCurrent = () => {
    if (current) slot.release(`fournisseur:${current.id}`);
    setCurrent(null);
  };

  const markMut = useMutation({
    mutationFn: (commandeId: string) =>
      doChange({ data: { id: commandeId, new_status: "verre_commande" } }),
    onSuccess: () => {
      if (current) handledRef.current.add(current.id);
      qc.invalidateQueries({ queryKey: ["fournisseur-reminders"] });
      qc.invalidateQueries({ queryKey: ["commandes"] });
      qc.invalidateQueries({ queryKey: ["commande"] });
      closeCurrent();
    },
    onError: (e: any) => toast.error(String(e?.message ?? e)),
  });

  const snoozeMut = useMutation({
    mutationFn: (commandeId: string) => doSnooze({ data: { commande_id: commandeId } }),
    onSuccess: () => {
      if (current) handledRef.current.add(current.id);
      qc.invalidateQueries({ queryKey: ["fournisseur-reminders"] });
      closeCurrent();
    },
  });

  const dismissMut = useMutation({
    mutationFn: (commandeId: string) => doDismiss({ data: { commande_id: commandeId } }),
    onSuccess: () => {
      if (current) handledRef.current.add(current.id);
      qc.invalidateQueries({ queryKey: ["fournisseur-reminders"] });
      closeCurrent();
    },
  });

  const open = Boolean(current);
  const handleOpenChange = (o: boolean) => {
    // Fermer = ne plus me rappeler pour cette commande.
    if (!o && current) dismissMut.mutate(current.commande_id);
  };


  if (!current) return null;

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>{t("reminder.fournisseur.title")}</DialogTitle>
          <div
            dir="rtl"
            lang="ar"
            className="text-right text-base font-bold text-red-600"
          >
            واش طلبتوا الزاج ديال هاد الكوموند؟
          </div>
          <DialogDescription>{t("reminder.fournisseur.desc")}</DialogDescription>
        </DialogHeader>


        <div className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
          <div>
            <span className="font-medium">{t("reminder.fournisseur.commande")} : </span>
            {current.numero_commande ?? "—"}
          </div>
          {current.client_nom && (
            <div>
              <span className="font-medium">{t("reminder.fournisseur.client")} : </span>
              {current.client_nom}
            </div>
          )}
          {current.fournisseur_nom && (
            <div>
              <span className="font-medium">{t("reminder.fournisseur.fournisseur")} : </span>
              {current.fournisseur_nom}
            </div>
          )}
          {current.created_at && (
            <div>
              <span className="font-medium">Commande créée le : </span>
              {new Date(current.created_at).toLocaleString("fr-FR", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => dismissMut.mutate(current.commande_id)}
            disabled={dismissMut.isPending}
          >
            <BellOff className="mr-1.5 h-4 w-4" />
            {t("reminder.fournisseur.dismiss")}
          </Button>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => snoozeMut.mutate(current.commande_id)}
              disabled={snoozeMut.isPending}
            >
              <Clock className="mr-1.5 h-4 w-4" />
              {t("reminder.fournisseur.later")}
            </Button>
            <Button
              onClick={() => markMut.mutate(current.commande_id)}
              disabled={markMut.isPending}
              className="animate-blink-green-red border shadow-sm"
            >
              <PackageCheck className="mr-1.5 h-4 w-4" />
              {t("reminder.fournisseur.mark_ordered")}
            </Button>
          </div>
        </DialogFooter>

        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Button
            variant="outline"
            className="gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
            onClick={() =>
              setFournisseurAction({ id: current.commande_id, mode: "whatsapp" })
            }
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp fournisseur
          </Button>
          <Button
            variant="ghost"
            className="gap-1.5 text-muted-foreground"
            onClick={() =>
              setFournisseurAction({ id: current.commande_id, mode: "copy" })
            }
          >
            <Copy className="h-4 w-4" /> Copier
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <CommanderFournisseurDialog
      commandeId={fournisseurAction?.id ?? null}
      open={Boolean(fournisseurAction)}
      onOpenChange={(o) => !o && setFournisseurAction(null)}
      mode={fournisseurAction?.mode ?? "whatsapp"}
    />
    </>
  );
}
