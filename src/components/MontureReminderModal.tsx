import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Phone, MessageCircle, BellOff, Clock, Glasses, Copy, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { listCommandes, markMontureClientCalled } from "@/lib/commandes.functions";
import { useAuth } from "@/lib/auth";
import { playNotificationSound } from "@/lib/notification-sound";
import { useReminderSlot } from "@/lib/reminder-slot";
import {
  pickupTelHref,
  pickupWhatsappNumber,
} from "@/lib/whatsapp-pickup";
import { PickupWhatsappDialog } from "@/components/PickupWhatsappDialog";

const POLL_MS = 60_000;
const SNOOZE_MS = 5 * 60 * 1000;
const SNOOZE_KEY = "monture-reminder-snooze-v1";
const DISMISS_KEY = "monture-reminder-dismissed-v1";

type Row = {
  id: string;
  numero_commande: string | null;
  monture_source: string | null;
  monture_client_provided: boolean | null;
  monture_client_received_at: string | null;
  monture_demande_at: string | null;
  created_by: string | null;
  deleted_at: string | null;
  type: string | null;
  clients?: {
    nom_complet?: string | null;
    telephone?: string | null;
    whatsapp?: string | null;
  } | null;
};

function readMap(key: string): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}
function writeMap(key: string, m: Record<string, number>) {
  try {
    window.localStorage.setItem(key, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

export function MontureReminderModal() {
  const { user, role } = useAuth();
  const fetchCommandes = useServerFn(listCommandes);
  const doCalled = useServerFn(markMontureClientCalled);
  const qc = useQueryClient();
  const slot = useReminderSlot();

  const enabled = Boolean(user) && (role === "agent_vente");
  const { data } = useQuery<Row[]>({
    queryKey: ["commandes-list"],
    queryFn: () => fetchCommandes() as any,
    enabled,
    refetchInterval: enabled ? POLL_MS : false,
    staleTime: 30_000,
  });

  const [current, setCurrent] = useState<Row | null>(null);
  const [tick, setTick] = useState(0);
  const [waRow, setWaRow] = useState<Row | null>(null);
  const [waCopyRow, setWaCopyRow] = useState<Row | null>(null);

  const releaseSlot = () => {
    if (current) slot.release(`monture:${current.id}`);
  };

  const calledMut = useMutation({
    mutationFn: (id: string) => doCalled({ data: { id } }),
    onSuccess: () => {
      toast.success("Client marqué comme appelé");
      qc.invalidateQueries({ queryKey: ["commandes-list"] });
      releaseSlot();
      setCurrent(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Re-evaluate periodically so snoozes expire.
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [enabled]);

  const due = useMemo<Row[]>(() => {
    if (!enabled || !user) return [];
    const now = Date.now();
    const snooze = readMap(SNOOZE_KEY);
    const dismissed = readMap(DISMISS_KEY);
    return ((data as any[] | undefined) ?? [])
      .filter((c: Row) => {
        if (c.deleted_at) return false;
        if (c.monture_source !== "donnee") return false;
        if (c.monture_client_provided === true) return false;
        if (c.monture_client_received_at) return false;
        if (!c.monture_demande_at) return false;
        if (role === "agent_vente" && c.created_by !== user.id) return false;
        if (dismissed[c.id]) return false;
        if (snooze[c.id] && snooze[c.id] > now) return false;
        return true;
      })
      .slice(0, 20);
    // tick makes it re-run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, enabled, user, role, tick]);

  useEffect(() => {
    if (current) return;
    const next = due[0];
    if (!next) return;
    if (!slot.acquire(`monture:${next.id}`)) return;
    setCurrent(next);
    try {
      playNotificationSound("alarm");
    } catch {}
  }, [due, current, slot]);

  if (!current) {
    return waRow ? (
      <PickupWhatsappDialog
        open
        onOpenChange={(o) => !o && setWaRow(null)}
        clientName={waRow.clients?.nom_complet ?? null}
        telephone={waRow.clients?.telephone ?? null}
        whatsapp={waRow.clients?.whatsapp ?? null}
        type={waRow.type ?? null}
        kind="frame_request"
      />
    ) : null;
  }

  const tel = pickupTelHref(current.clients?.telephone ?? null);
  const waNumber = pickupWhatsappNumber(
    current.clients?.telephone ?? null,
    current.clients?.whatsapp ?? null,
  );

  const snooze = () => {
    const m = readMap(SNOOZE_KEY);
    m[current.id] = Date.now() + SNOOZE_MS;
    writeMap(SNOOZE_KEY, m);
    slot.release(`monture:${current.id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };
  const dismiss = () => {
    const m = readMap(DISMISS_KEY);
    m[current.id] = Date.now();
    writeMap(DISMISS_KEY, m);
    slot.release(`monture:${current.id}`);
    setCurrent(null);
    setTick((n) => n + 1);
  };

  return (
    <>
      <Dialog
        open
        onOpenChange={(o) => {
          // Fermer = ne plus afficher (équivaut à "Ne plus me rappeler").
          if (!o) dismiss();
        }}
      >

        <DialogContent
          className="sm:max-w-md border-2 border-amber-500/60"
          onClick={(e) => e.stopPropagation()}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
              <Glasses className="h-5 w-5" />
              Monture client à demander
            </DialogTitle>
            <div
              dir="rtl"
              lang="ar"
              className="text-right text-base font-bold text-amber-700 dark:text-amber-300"
            >
              إطار العميل مطلوب — عيّط ليه
            </div>
            <DialogDescription className="pt-1">
              L'agent de montage a demandé la monture du client. Merci de le
              contacter pour qu'il l'apporte.
            </DialogDescription>
            <div
              dir="rtl"
              lang="ar"
              className="text-right text-sm text-muted-foreground"
            >
              عامل التركيب طلب إطار العميل. عيّط ليه باش يجيبو.
            </div>
          </DialogHeader>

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
            {current.monture_demande_at && (
              <div>
                <span className="font-medium">Demandée le : </span>
                {new Date(current.monture_demande_at).toLocaleString("fr-FR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {tel ? (
              <Button asChild variant="default" className="gap-1.5">
                <a href={tel}>
                  <Phone className="h-4 w-4" /> Appeler
                </a>
              </Button>
            ) : null}
            {waNumber ? (
              <Button
                variant="outline"
                className="gap-1.5 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
                onClick={() => setWaRow(current)}
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </Button>
            ) : null}
            <Button
              variant="ghost"
              className="gap-1.5 text-muted-foreground"
              onClick={() => setWaCopyRow(current)}
            >
              <Copy className="h-4 w-4" /> Copier
            </Button>
            <Button
              variant="secondary"
              className="gap-1.5"
              disabled={calledMut.isPending}
              onClick={() => calledMut.mutate(current.id)}
            >
              <CheckCircle2 className="h-4 w-4" /> Marquer appelé
            </Button>
            {!tel && !waNumber && (
              <span className="text-xs italic text-muted-foreground">
                Aucun numéro de téléphone valide pour ce client.
              </span>
            )}
          </div>

          <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button variant="ghost" onClick={dismiss}>
              <BellOff className="mr-1.5 h-4 w-4" />
              Ne plus me rappeler
            </Button>
            <Button variant="outline" onClick={snooze}>
              <Clock className="mr-1.5 h-4 w-4" />
              Plus tard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {waRow && (
        <PickupWhatsappDialog
          open
          onOpenChange={(o) => !o && setWaRow(null)}
          clientName={waRow.clients?.nom_complet ?? null}
          telephone={waRow.clients?.telephone ?? null}
          whatsapp={waRow.clients?.whatsapp ?? null}
          type={waRow.type ?? null}
          kind="frame_request"
        />
      )}
      {waCopyRow && (
        <PickupWhatsappDialog
          open
          onOpenChange={(o) => !o && setWaCopyRow(null)}
          clientName={waCopyRow.clients?.nom_complet ?? null}
          telephone={waCopyRow.clients?.telephone ?? null}
          whatsapp={waCopyRow.clients?.whatsapp ?? null}
          type={waCopyRow.type ?? null}
          kind="frame_request"
          mode="copy"
        />
      )}
    </>
  );
}
